import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { startOrResume } from "@/lib/engine/attempt";
import { MAX_SNAPSHOT, SNAPSHOT_RE } from "@/lib/attempt-api";
import { rateLimit } from "@/lib/ratelimit";

const Body = z.object({
  assessmentId: z.string().min(1).max(40),
  identityPhoto: z.string().max(MAX_SNAPSHOT).regex(SNAPSHOT_RE).nullable().optional(),
  systemCheck: z.record(z.union([z.boolean(), z.string(), z.number()])).optional(),
});

export async function POST(req: Request) {
  const u = await apiUser("CANDIDATE");
  if (!u) return NextResponse.json({ error: "You've been signed out. Sign in again to start." }, { status: 401 });
  if (!await rateLimit(`start:${u.id}`, 10, 60_000)) return NextResponse.json({ error: "Too many tries. Wait a minute, then try again." }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Something went wrong. Reload the page and try again." }, { status: 400 });
  const res = await startOrResume(u.id, parsed.data.assessmentId, {
    identityPhoto: parsed.data.identityPhoto ?? null,
    systemCheck: parsed.data.systemCheck,
    ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    ua: req.headers.get("user-agent"),
  });
  if ("error" in res) return NextResponse.json({ error: res.error }, { status: 409 });
  return NextResponse.json({ attemptId: res.attempt.id, resumed: res.resumed });
}
