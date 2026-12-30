import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { notFound } from "@/lib/offers/http";
import { viewerFor } from "@/lib/people/access";
import { photoFor } from "@/lib/people/photo";

/** A person's photo, for whoever may see that person. photoFor decides. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const bytes = u && (await photoFor(await viewerFor(u), params.id));
  if (!bytes) return notFound();
  return new NextResponse(bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      "content-type": "image/jpeg",
      "content-disposition": "inline",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'",
    },
  });
}
