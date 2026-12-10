import { NextResponse } from "next/server";
import { apiUser, audit } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { type ResumeKind } from "@/lib/resume";
import { readResumeUpload } from "@/lib/resume-upload";
import { extractTextIsolated } from "@/lib/resume-extract";
import { aiEnabled, suggestProfile } from "@/lib/ai";
import type { Profile } from "@/lib/profile";

const UNAVAILABLE = "Suggestions aren't available right now. Fill in your profile below.";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "cache-control": "no-store" } });

/** DESIGN §4: store the candidate's one resume, then (AI on) return suggested profile fields for them to review. */
export async function POST(req: Request) {
  const u = await apiUser("CANDIDATE");
  if (!u) return fail("Not found", 404);
  if (!await rateLimit(`resume:${u.id}`, 5, 10 * 60_000)) return fail("Too many uploads. Try again in a few minutes.", 429);
  const up = await readResumeUpload(req);
  if ("error" in up) return fail(up.error, up.status);
  const { bytes, data } = up;
  const kind = data.kind;

  // Last write wins: the old bytes are replaced in the same statement.
  const r = await prisma.resumeFile.upsert({ where: { userId: u.id }, create: { userId: u.id, ...data }, update: data, select: { name: true, kind: true, size: true, uploadedAt: true } });
  const { suggestions, note } = await suggest(bytes, kind).catch(() => ({ suggestions: undefined, note: UNAVAILABLE })); // e.g. settings read failed
  await audit(u.id, "resume.upload", "resume", u.id, { kind, size: r.size, suggested: !!suggestions });
  return NextResponse.json({ resume: r, suggestions, note }, { headers: { "cache-control": "no-store" } });
}

/** DESIGN §4 steps 4–5: never fails the upload; the resume text is never logged or audited. */
async function suggest(bytes: Uint8Array, kind: ResumeKind): Promise<{ suggestions?: Profile; note?: string }> {
  if (!(await aiEnabled())) return { note: "AI suggestions are off; fill in your profile below." };
  const text = await extractTextIsolated(bytes, kind).catch(() => "");
  if (text.length < 200) return { note: "We couldn't read text from this file (scanned or protected?). Fill in your profile below." };
  const r = await suggestProfile(text);
  return "suggestions" in r ? r : { note: UNAVAILABLE };
}
