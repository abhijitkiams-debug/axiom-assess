/**
 * The agent's switches, who answers for it, and the words candidates agree to (agent-chases FR-E1, FR-E3, D7, D8). Off to begin with, and off it does
 * nothing. Being named opens nothing by itself: only someone who manages everyone's records answers for the agent, and only for as long as they do.
 */
import { Prisma } from "@prisma/client";
import { unnamed } from "../company";
import { companyId, prisma } from "../db";
import { fieldOn } from "../field/reach";
import { Refused, type Tx } from "../people/changes";
import { toDay, type Day } from "../people/fields";
import type { SessionUser } from "../session";
import { getBaseUrl } from "../settings";
import { AWAY } from "./who";
import { isKind, KINDS, MAY_WRITE, type Kind } from "./words";

type Db = Tx | typeof prisma;
type Actor = { id: string };
type User = Pick<SessionUser, "id" | "role">;
/** `words`: the day the lawyer's yes to them was noted. */
export type AgentSetup = { on: boolean; since: Day | null; kinds: Kind[]; accountable: string | null; standIn: string | null; words: Day | null };
const KEY = "agent", NOT_FOUND = "That page was not found.";
/** Messages on one person's list at most (spec section 9). */
export const AGENT_LIST = 20;

/** One write at a time for a company's agent: the run, Stop, and what senders say. Its own lock, so nobody who saves an employee waits for the run. */
export const agentWrite = <T>(fn: (tx: Tx) => Promise<T>, timeout = 20_000): Promise<T> => prisma.$transaction(async (tx) => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agent:' || app_company()))`;
  return fn(tx);
}, { timeout, maxWait: 10_000 });

export const agentSetup = async (db: Db = prisma): Promise<AgentSetup> =>
  ({ on: false, since: null, kinds: [], accountable: null, standIn: null, words: null, ...((await db.setting.findFirst({ where: { key: KEY } }))?.value as Partial<AgentSetup> | undefined) });

async function save(tx: Tx, actor: Actor, what: string, to: Partial<AgentSetup>, meta: Prisma.InputJsonObject = to) {
  const value = { ...(await agentSetup(tx)), ...to };
  await tx.setting.upsert({ where: { companyId_key: { companyId: companyId(), key: KEY } }, update: { value }, create: { key: KEY, value } });
  await tx.auditLog.create({ data: { actorId: actor.id, action: `agent.${what}`, entity: "agent", meta } });
}

/* Who answers for it */

const MANAGES_ALL: Prisma.UserWhereInput = { active: true, OR: [{ role: "SUPER_ADMIN" }, { role: "HR", employeeAccess: { everyone: true } }] };
/** Who can be named. */
export const answerers = (db: Db = prisma) => db.user.findMany({ where: MANAGES_ALL, orderBy: { name: "asc" }, select: { id: true, name: true } });

/** Company Admin alone; the caller checks it. */
export const nameAnswerers = (actor: Actor, accountable: string, standIn: string): Promise<void> => agentWrite(async (tx) => {
  if (accountable && accountable === standIn) throw new Refused("Choose two different people.");
  if ((await tx.user.count({ where: { AND: [MANAGES_ALL, { id: { in: [accountable, standIn] } }] } })) !== 2) throw new Refused("Choose two people, each someone who manages everyone’s records.");
  await save(tx, actor, "people", { accountable, standIn });
});

/** Who answers today: the accountable person, or the stand-in while they can't or are on leave. Null: neither can. */
export async function answeredBy(today: Day, db: Db = prisma): Promise<string | null> {
  const { accountable, standIn } = await agentSetup(db), named = [accountable, standIn].filter((id) => id !== null);
  const can = (await db.user.findMany({ where: { AND: [MANAGES_ALL, { id: { in: named } }] }, select: { id: true } })).map((u) => u.id);
  const not = (await db.$queryRaw<{ id: string }[]>`SELECT t."userId" AS id FROM employees_as_of(${today}::date) t WHERE t."userId" = ANY(${can}) AND (t."status" = 'left' OR ${AWAY(today)})`).map((p) => p.id);
  return named.find((id) => can.includes(id) && !not.includes(id)) ?? null;
}

/** "sends": one of the two, who also sends what nobody sent. "sees": Company Admin, who switches and stops. */
export async function mayAgent(u: User, db: Db = prisma): Promise<"no" | "sees" | "sends"> {
  const s = await agentSetup(db);
  if ((u.id === s.accountable || u.id === s.standIn) && (await db.user.count({ where: { AND: [MANAGES_ALL, { id: u.id }] } }))) return "sends";
  return u.role === "SUPER_ADMIN" ? "sees" : "no";
}
const gate = async (u: User, db: Db) => { if ((await mayAgent(u, db)) === "no") throw new Refused(NOT_FOUND); };

/* On and off */

/** The kinds it chases now. Those that wait for the lawyer's yes, or for field hiring, rest while that is missing. */
export async function kindsOn(db: Db = prisma): Promise<Kind[]> {
  const s = await agentSetup(db);
  if (!s.on) return [];
  const field = await fieldOn(db);
  return (Object.keys(KINDS) as Kind[]).filter((k) => s.kinds.includes(k) && (!KINDS[k].candidates || s.words) && (!KINDS[k].field || field));
}

const end = (tx: Tx, today: Day, kind?: Kind) => tx.agentAsk.updateMany({ where: { endedOn: null, kind }, data: { endedOn: new Date(today), end: "OFF" } });

export const startAgent = (u: User, today: Day): Promise<void> => agentWrite(async (tx) => {
  await gate(u, tx);
  const s = await agentSetup(tx);
  if (s.on) return;
  if (!s.accountable || !s.standIn) throw new Refused("Name who answers for the agent, and a stand-in, in Settings first.");
  if (unnamed(await tx.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true, slug: true } }))) throw new Refused("Save your company’s name in Settings first. It stands in every message.");
  // Saved by nobody, it points at whatever computer the message is read on.
  if (["localhost", "127.0.0.1", "[::1]"].includes(new URL(await getBaseUrl()).hostname)) throw new Refused("Save the platform URL in Settings first. Every message links to it.");
  await save(tx, u, "switch", { on: true, since: today }, { on: true });
});

/** Everything ends here: no new messages, and every list is empty (FR-E3). Started again, it begins at the first message. */
export const stopAgent = (u: User, today: Day): Promise<void> => agentWrite(async (tx) => {
  await gate(u, tx);
  if (!(await agentSetup(tx)).on) return;
  await end(tx, today);
  await tx.agentMessage.updateMany({ where: { state: "WAITING" }, data: { state: "STOPPED", byId: u.id, at: new Date() } });
  await tx.$executeRaw`UPDATE "Setting" SET "value" = "value" || '{"behind": {}}' WHERE "companyId" = ${companyId()} AND "key" = 'agent.ran'`; // nobody waits for room either
  await save(tx, u, "switch", { on: false, since: null }, { on: false });
});

export const switchKind = (u: User, kind: Kind, on: boolean, today: Day): Promise<void> => agentWrite(async (tx) => {
  await gate(u, tx);
  if (!isKind(kind)) throw new Refused(NOT_FOUND);
  const s = await agentSetup(tx);
  if (s.kinds.includes(kind) === on) return;
  if (on && KINDS[kind].candidates && !s.words) throw new Refused("Candidates are written to only once your lawyer agreed to the words. Note that in Settings first.");
  if (on && KINDS[kind].field && !(await fieldOn(tx))) throw new Refused("Switch on field hiring first.");
  if (!on) await end(tx, today, kind);
  await save(tx, u, "kind", { kinds: on ? [...s.kinds, kind] : s.kinds.filter((k) => k !== kind) }, { kind, on });
});

/* What candidates agree to */

export const candidateWords = (company: string) => `${company} ${MAY_WRITE}`;
/** Company Admin alone; the caller checks it. Whoever agreed before keeps the words they agreed to. */
export const agreeWords = (actor: Actor, yes: boolean, today: Day): Promise<void> => agentWrite((tx) => save(tx, actor, "words", { words: yes ? today : null }));
/** The sentence to add where a candidate agrees; null until the lawyer's yes is noted. */
export async function addedWords(db: Db = prisma): Promise<string | null> {
  if (!(await agentSetup(db)).words) return null;
  return candidateWords((await db.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true } })).name);
}
