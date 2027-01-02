import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { MIME } from "@/lib/offers/files";
import { notFound } from "@/lib/offers/http";
import { openFile } from "@/lib/offers/offers";
import { offerModule, readsFile } from "@/lib/offers/reach";
import { viewerFor } from "@/lib/people/access";
import { safeFileName } from "@/lib/resume";

/** A letter or document, for HR who may see the offer and for its own person, whatever they sign in with. openFile decides, and logs it first (BR-7). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  if (!u) return notFound();
  const f = await openFile(await viewerFor(u, undefined, offerModule(u)), params.id, (kind) => readsFile(u, kind));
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
