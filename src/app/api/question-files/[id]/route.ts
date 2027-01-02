import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { openHelpFile } from "@/lib/desks/questions";
import { MIME } from "@/lib/offers/files";
import { notFound } from "@/lib/offers/http";
import { viewerWith } from "@/lib/people/access";
import { safeFileName } from "@/lib/resume";

/** A file of a question, for whoever may read the line it came with. openHelpFile decides, and logs it first. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const f = u && (await openHelpFile(await viewerWith(u, "ASSETS", "SEE"), params.id));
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
