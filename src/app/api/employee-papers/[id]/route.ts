import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { notFound } from "@/lib/offers/http";
import { openStaffPaper } from "@/lib/people/papers";
import { picture } from "@/lib/people/photo-response";
import { safeFileName } from "@/lib/resume";

/** An employee's paper, for them and for HR who may open it. openStaffPaper decides, and logs it first (employee-profile BR-2). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"), f = u && (await openStaffPaper(u, params.id));
  if (!f) return notFound();
  if (f.type === "jpg") return picture(f.bytes);
  return new NextResponse(f.bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${safeFileName(f.name)}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'",
    },
  });
}
