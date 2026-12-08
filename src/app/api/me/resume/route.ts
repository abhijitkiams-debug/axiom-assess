import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { apiUser, audit } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { MAX_RESUME_BYTES, safeFileName, sniffResume, withExtension, type ResumeKind } from "@/lib/resume";
import { extractTextIsolated } from "@/lib/resume-extract";
import { aiEnabled, suggestProfile } from "@/lib/ai";
import type { Profile } from "@/lib/profile";

const MULTIPART_OVERHEAD = 64 * 1024;
const TOO_BIG = "The file is too large. The limit is 5 MB.";
const UNAVAILABLE = "Suggestions aren't available right now. Fill in your profile below.";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "cache-control": "no-store" } });

/** DESIGN §4: store the candidate's one resume, then (AI on) return suggested profile fields for them to review. */
export async function POST(req: Request) {
  const u = await apiUser("CANDIDATE");
  if (!u) return fail("Not found", 404);
  if (!await rateLimit(`resume:${u.id}`, 5, 10 * 60_000)) return fail("Too many uploads. Try again in a few minutes.", 429);
  // Required, so the body is bounded before it is read (Node stops reading at Content-Length); browsers always send it for FormData.
  const len = Number(req.headers.get("content-length"));
  if (!Number.isFinite(len) || len <= 0) return fail("Upload could not be read. Try again.", 411);
  if (len > MAX_RESUME_BYTES + MULTIPART_OVERHEAD) return fail(TOO_BIG, 400);

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string" || file.size < 1) return fail("Upload a PDF or Word (.docx) file.", 400);
  if (file.size > MAX_RESUME_BYTES) return fail(TOO_BIG, 400);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = await sniffResume(bytes);
  if (!kind) return fail("Upload a PDF or Word (.docx) file.", 400);

  const data = { data: Buffer.from(bytes), kind, name: withExtension(safeFileName(file.name), kind), size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), uploadedAt: new Date() };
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
