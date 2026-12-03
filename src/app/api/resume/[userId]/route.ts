import { NextResponse } from "next/server";
import { audit, getSession } from "@/lib/auth";
import { loadCandidateView } from "@/lib/access-server";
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
