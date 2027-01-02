import { NextResponse } from "next/server";
import { HIRING_ROLES } from "@/lib/access";
import { apiAccess } from "@/lib/auth";
import { tick } from "@/lib/modules";
import { viewerFor } from "@/lib/people/access";
import { policiesBook, policyList } from "@/lib/policies/policies";

/** Who has accepted which policy, or one of them, as a spreadsheet of the people this viewer looks after. Logged by policiesBook. */
export async function GET(req: Request) {
  const u = await apiAccess("LETTERS", "SEE", ...HIRING_ROLES);
  const v = u && tick(u, "DOWNLOADS") ? await viewerFor(u, undefined, "LETTERS") : null;
  const id = new URL(req.url).searchParams.get("policy") ?? undefined;
  if (!v?.scope || (id !== undefined && !(await policyList(v, id)).length)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(await policiesBook(v, id)), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="policies-${v.today}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
