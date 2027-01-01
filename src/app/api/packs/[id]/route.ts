import { NextResponse } from "next/server";
import { HIRING_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { sendPart } from "@/lib/field/packs";
import { notFound } from "@/lib/offers/http";
import { Refused } from "@/lib/people/changes";

/** One part of an audit pack, for whoever made it (field-hiring FR-B6). sendPart decides, and logs it before the first byte. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...HIRING_ROLES), part = Number(new URL(req.url).searchParams.get("part") ?? 1);
  if (!u) return notFound();
  try {
    const sent = await sendPart(u, params.id, part);
    if (!sent) return notFound();
    return new NextResponse(sent, { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="audit-pack-part-${part}.zip"`, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  } catch (e) {
    // Read by a person: the link opens this in their browser.
    if (e instanceof Refused) return new NextResponse(e.message, { status: 409, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    throw e;
  }
}
