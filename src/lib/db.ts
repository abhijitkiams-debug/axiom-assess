/**
 * The database connection knows which company it reads as (specs/features/hrms-foundation/DESIGN.md, ADR-007). Postgres then
 * hides every other company's records. `prisma` finds the company from runAs(), else from the signed session cookie, else throws.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac, timingSafeEqual } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { cookies } from "next/headers";
import { OUR_COMPANY, SESSION_COOKIE, sessionSecret } from "./session";

// Connections are bounded per process: ours 10, three shared, five other companies at 2. Processes × 23 must stay under
// Postgres' max_connections (DESIGN section 2, concurrent-load FR-3). A connection_limit in DATABASE_URL is replaced.
const SHARED_POOL = 3; // every sign-in, test start and proctoring event counts against a request limit here
const OTHER_COMPANIES = 5;
const OTHER_POOL = 2;
const IDLE_MS = 60_000;

type Open = { client: PrismaClient; usedAt: number };
type State = { scope: AsyncLocalStorage<string>; open: Map<string, Open>; sys?: PrismaClient; timer?: NodeJS.Timeout };
// One per process: Next can load this module more than once, and each copy would open its own connections.
const g = globalThis as unknown as { axiomDb?: State };
const state: State = (g.axiomDb ??= { scope: new AsyncLocalStorage(), open: new Map() });

/** Every place for another company is in use; the caller may try again. */
export class BusyError extends Error {}

function connect(company: string | null, pool: number) {
  const u = new URL(process.env.DATABASE_URL!);
  // jit: our queries are small, and Postgres spent half a second compiling one that takes 5 ms.
  u.searchParams.set("options", `-c jit=off${company ? ` -c app.company=${company}` : ""}`);
  u.searchParams.set("connection_limit", String(pool));
  return new PrismaClient({ datasourceUrl: u.toString() });
}

/** Company ids go into the connection's options, so nothing but plain ids may pass. */
const validId = (id: unknown): id is string => typeof id === "string" && /^[a-z0-9_-]{1,40}$/i.test(id);

function clientFor(company: string): PrismaClient {
  const have = state.open.get(company);
  if (have) { have.usedAt = Date.now(); return have.client; }
  if (company !== OUR_COMPANY) {
    if ([...state.open.keys()].filter((k) => k !== OUR_COMPANY).length >= OTHER_COMPANIES) {
      console.error("[db] every place for another company is in use");
      throw new BusyError("Busy right now. Try again in a minute.");
    }
    state.timer ??= setInterval(() => void closeIdle(), IDLE_MS / 2).unref();
  }
  const client = connect(company, company === OUR_COMPANY ? Number(process.env.DB_POOL_SIZE) || 10 : OTHER_POOL);
  state.open.set(company, { client, usedAt: Date.now() });
  return client;
}

/**
 * Closes other companies' connections unused for a minute; `all` closes everything (scripts and tests).
 * shortcut: "unused" means no new call started, so one query longer than a minute could be cut off. Goes away with one shared pool.
 */
export async function closeIdle(now = Date.now(), all = false) {
  const idle = [...state.open].filter(([id, o]) => all || (id !== OUR_COMPANY && now - o.usedAt > IDLE_MS));
  for (const [id] of idle) state.open.delete(id);
  await Promise.all(idle.map(([, o]) => o.client.$disconnect()));
  if (all && state.sys) { const s = state.sys; state.sys = undefined; await s.$disconnect(); }
}

/** The company in a session cookie, or null unless the cookie is genuine and current. Checked here again, not trusted from the caller. */
export function sessionCompany(token: string | undefined): string | null {
  const [head, body, sig, extra] = token?.split(".") ?? [];
  if (!head || !body || !sig || extra !== undefined) return null;
  const want = createHmac("sha256", sessionSecret()).update(`${head}.${body}`).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { sub?: unknown; exp?: unknown; companyId?: unknown };
    if (typeof p.sub !== "string" || typeof p.exp !== "number" || p.exp * 1000 <= Date.now()) return null;
    const id = p.companyId ?? OUR_COMPANY; // sessions from before release 3 carry none; the rule goes in release 4
    return validId(id) ? id : null;
  } catch {
    return null;
  }
}

/** The company this code is working for. Throws when there is none; it never means "all". */
export function companyId(): string {
  const id = state.scope.getStore() ?? sessionCompany(cookies().get(SESSION_COOKIE)?.value); // cookies() throws outside a request
  if (!id) throw new Error("No company known for this database call");
  return id;
}

/** Runs `fn` as a company, for work that has no session: sign-in, public pages, background jobs, scripts. */
export function runAs<T>(company: string, fn: () => T): T {
  if (!validId(company)) throw new Error("Not a company id");
  return state.scope.run(company, fn);
}

/** Forwards to a client chosen at the moment of use. Methods keep their own `this`. */
const forward = (pick: () => PrismaClient) => new Proxy({} as PrismaClient, {
  get(_, key) {
    const client = pick();
    const v = Reflect.get(client, key) as unknown;
    return typeof v === "function" ? v.bind(client) : v;
  },
});

export const prisma = forward(() => clientFor(companyId()));

/** No company: sees only request limits, the company list and the two public-code lookups. Allowed in the files current-company.test.ts lists. */
export const sys = forward(() => (state.sys ??= connect(null, SHARED_POOL)));
