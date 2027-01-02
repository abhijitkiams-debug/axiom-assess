import { NextResponse } from "next/server";
import { apiAccess, audit, getSession } from "@/lib/auth";
import { HIRING_ROLES, isId } from "@/lib/access";
import { rateLimit } from "@/lib/ratelimit";
import { readResumeUpload } from "@/lib/resume-upload";
import { loadCandidateView, reachesPerson } from "@/lib/access-server";
import { prisma } from "@/lib/db";
import { RESUME_MIME, safeFileName, withExtension, type ResumeKind } from "@/lib/resume";

const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404, headers: { "cache-control": "no-store" } });

/** DESIGN §4.6: the owner and anyone with the "full" candidate view download; everyone else gets a 404. */
export async function GET(_req: Request, { params }: { params: { userId: string } }) {
  const u = await getSession();
  if (!u || u.mustChangePassword) return notFound(); // same rule as apiUser
  const view = await loadCandidateView(u, params.userId);
  if (view !== "self" && view !== "full") return notFound();
  const r = await prisma.resumeFile.findUnique({ where: { userId: params.userId }, select: { data: true, kind: true, name: true } });
  if (!r || !Object.hasOwn(RESUME_MIME, r.kind)) return notFound();
  await audit(u.id, "resume.download", "resume", params.userId, { ownerId: params.userId });
  const kind = r.kind as ResumeKind;
  // Prisma types Bytes as Uint8Array<ArrayBufferLike>; at runtime it is a Buffer over a plain ArrayBuffer, so no copy is needed.
  return new NextResponse(r.data as Uint8Array<ArrayBuffer>, {
    headers: {
      "content-type": RESUME_MIME[kind],
      "content-disposition": `attachment; filename="${withExtension(safeFileName(r.name), kind)}"`, // re-sanitised: stored names are never trusted in a header
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'",
    },
  });
}

/** hiring-drives Part 1: Super Admin and HR upload a student's resume (replaces any existing one). No AI suggestions. */
export async function POST(req: Request, { params }: { params: { userId: string } }) {
  const u = await apiAccess("CANDIDATES", "MANAGE", ...HIRING_ROLES);
  if (!u || !isId(params.userId) || !(await reachesPerson(u, params.userId))) return notFound();
  const c = await prisma.user.findUnique({ where: { id: params.userId }, select: { role: true } });
  if (!c || c.role !== "CANDIDATE") return notFound();
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "cache-control": "no-store" } });
  if (!await rateLimit(`resume-hr:${u.id}`, 20, 10 * 60_000)) return fail("Too many uploads. Try again in a few minutes.", 429);
  const up = await readResumeUpload(req);
  if ("error" in up) return fail(up.error, up.status);
  const r = await prisma.resumeFile.upsert({ where: { userId: params.userId }, create: { userId: params.userId, ...up.data }, update: up.data, select: { name: true, size: true } });
  await audit(u.id, "resume.upload.hr", "resume", params.userId, { kind: up.data.kind, size: r.size });
  return NextResponse.json({ resume: r }, { headers: { "cache-control": "no-store" } });
}
