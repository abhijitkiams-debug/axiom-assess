import "server-only";
import { NextResponse } from "next/server";
import { HIRING_ROLES } from "../access";
import { apiAccess } from "../auth";
import { tick, type Module, type Tick } from "../modules";
import { viewerFor, type Viewer } from "../people/access";
import { Refused, Stale, type Actor } from "../people/changes";
import { rateLimit } from "../ratelimit";
import { readForm } from "./files";

const HEADERS = { "cache-control": "no-store" };
export const said = (error: string, status: number) => NextResponse.json({ error }, { status, headers: HEADERS });
export const notFound = () => said("Not found", 404);

/** An upload by HR, or by a company-made role that manages the module and is ticked for `also`. To anyone else the address doesn't exist, and nothing they sent is read. */
export async function offerUpload(req: Request, [module, also]: [Module, Tick?], work: (v: Viewer, actor: Actor, f: FormData) => Promise<string>, limit?: Limit): Promise<NextResponse> {
  const u = await apiAccess(module, "MANAGE", ...HIRING_ROLES);
  const v = u && (!also || tick(u, also)) ? await viewerFor(u, undefined, module) : null;
  return v?.scope ? upload(req, v, (f) => work(v, { id: v.userId, today: v.today }, f), limit) : notFound();
}
/** Uploads in ten minutes, counted by name. `files`: how many one form may hold, one unless said. */
type Limit = { name: string; most: number; files?: number };

/** Reads the form and answers in JSON. Whether this person may upload at all is decided before. */
export async function upload(req: Request, v: Viewer, work: (f: FormData) => Promise<string>, limit: Limit = { name: "offer-upload", most: 40 }): Promise<NextResponse> {
  if (!(await rateLimit(`${limit.name}:${v.userId}`, limit.most, 10 * 60_000))) return said("Too many uploads. Try again in a few minutes.", 429);
  const f = await readForm(req, limit.files);
  if (!(f instanceof FormData)) return said(f.error, f.status);
  try {
    return NextResponse.json({ id: await work(f) }, { headers: HEADERS });
  } catch (e) {
    if (e instanceof Refused) return said(e.message, e instanceof Stale ? 409 : 400);
    throw e;
  }
}
