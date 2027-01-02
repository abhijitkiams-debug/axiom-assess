import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { MIME } from "@/lib/offers/files";
import { notFound } from "@/lib/offers/http";
import { viewerWith } from "@/lib/people/access";
import { openPaper, openPolicyFile } from "@/lib/policies/policies";
import { safeFileName } from "@/lib/resume";

/** A policy's PDF by its version, or a signed paper copy by its acceptance. Each decides who may, and logs it first. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const v = u && (await viewerWith(u, "LETTERS", "SEE"));
  const f = v && ((await openPolicyFile(v, params.id)) ?? (await openPaper(v, params.id)));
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
