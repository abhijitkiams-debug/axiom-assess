import { NextResponse } from "next/server";
import { HIRING_ROLES } from "@/lib/access";
import { apiAccess } from "@/lib/auth";
import { openProspectFile } from "@/lib/candidates/prospects";
import { notFound } from "@/lib/offers/http";
import { RESUME_MIME, safeFileName } from "@/lib/resume";

/** The resume of someone with no job yet. openProspectFile asks for every opening, and logs it first (experienced-candidates BR-5). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiAccess("OPENINGS", "SEE", ...HIRING_ROLES);
  const f = u && (await openProspectFile(u, params.id));
  if (!f) return notFound();
  return new NextResponse(f.bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      "content-type": RESUME_MIME[f.type],
      "content-disposition": `attachment; filename="${safeFileName(f.name)}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'",
    },
  });
}
