import { NextResponse } from "next/server";
import { z } from "zod";
import { CONSOLE_ROLES } from "@/lib/access";
import { mark, MarkInput } from "@/lib/attendance/marks";
import { apiUser } from "@/lib/auth";
import { viewerFor } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { rateLimit } from "@/lib/ratelimit";

const Body = z.object({ marks: z.array(MarkInput).min(1).max(50) });
const MOST = 32 * 1024; // bytes; 50 marks are about 10 KB
const said = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

/** The Attendance button (time-and-exit FR-C2, FR-C3): one mark, or those that waited on the phone. One answer each, so a no doesn't hold up the rest. */
export async function POST(req: Request) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const v = u && (await viewerFor(u));
  if (!v?.employeeId) return said({ error: "Not found" }, 404);
  if (!(await rateLimit(`attendance:${v.employeeId}`, 30, 60_000))) return said({ error: "Too many at once. Try again in a minute." }, 429);
  if (Number(req.headers.get("content-length") ?? MOST + 1) > MOST) return said({ error: "Too large" }, 413);
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return said({ error: "That couldn’t be read. Reload the page and try again." }, 400);
  const results: { key: string; ok: boolean; again?: boolean; error?: string }[] = [];
  for (const m of body.data.marks) {
    try {
      results.push({ key: m.key, ok: true, ...(await mark(v, m)) });
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      results.push({ key: m.key, ok: false, error: e.message });
    }
  }
  return said({ results });
}
