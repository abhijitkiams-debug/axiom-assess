import { NextResponse } from "next/server";
import { HIRING_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { MIME } from "@/lib/offers/files";
import { notFound } from "@/lib/offers/http";
import { openFile } from "@/lib/offers/offers";
import { viewerFor } from "@/lib/people/access";
import { safeFileName } from "@/lib/resume";

/** A letter or signed copy, for HR who may see the offer and for its own person. openFile decides, and logs it first (BR-7). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...HIRING_ROLES, "CANDIDATE");
  if (!u) return notFound();
  const f = await openFile(u.role === "CANDIDATE" ? { candidateId: u.id } : { viewer: await viewerFor(u) }, params.id);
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
