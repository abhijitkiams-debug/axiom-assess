import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { openEmployeeFile } from "@/lib/exit/letters";
import { MIME } from "@/lib/offers/files";
import { notFound } from "@/lib/offers/http";
import { viewerWith } from "@/lib/people/access";
import { safeFileName } from "@/lib/resume";

/** A letter, for HR who manage its person, and for the person once it is released. openEmployeeFile decides, and logs it first. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const f = u && (await openEmployeeFile(await viewerWith(u, "LETTERS", "SEE"), params.id));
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
