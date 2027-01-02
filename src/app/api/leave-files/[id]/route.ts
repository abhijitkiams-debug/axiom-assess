import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { openLeaveFile } from "@/lib/leave/files";
import { MIME } from "@/lib/offers/files";
import { notFound } from "@/lib/offers/http";
import { viewerWith } from "@/lib/people/access";
import { safeFileName } from "@/lib/resume";

/** A leave document, for its person and HR who may see them. openLeaveFile decides, and logs it first (BR-9). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const f = u && (await openLeaveFile(await viewerWith(u, "TIME", "SEE"), params.id));
  if (!f) return notFound();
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
