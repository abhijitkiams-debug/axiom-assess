import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { openPaper } from "@/lib/field/papers";
import { notFound } from "@/lib/offers/http";
import { picture } from "@/lib/people/photo-response";
import { safeFileName } from "@/lib/resume";

const MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

/** A paper, for its own person and for HR who may see the offers there. openPaper decides, and logs it first (field-hiring BR-6). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"), f = u && (await openPaper(u, params.id));
  if (!f) return notFound();
  if (f.type === "jpg") return picture(f.bytes);
  return new NextResponse(f.bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      "content-type": MIME[f.type],
      "content-disposition": `attachment; filename="${safeFileName(f.name)}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'",
    },
  });
}
