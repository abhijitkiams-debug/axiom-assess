import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { notFound } from "@/lib/offers/http";
import { openResume } from "@/lib/openings/resume";
import { RESUME_MIME, safeFileName } from "@/lib/resume";

/** An applicant's resume. openResume decides who may, and logs it first (openings BR-9). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "STAFF");
  const f = u && (await openResume(u, params.id));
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
