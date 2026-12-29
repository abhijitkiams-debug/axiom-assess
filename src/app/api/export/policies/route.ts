import { NextResponse } from "next/server";
import { HIRING_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { viewerFor } from "@/lib/people/access";
import { policiesBook, policyList } from "@/lib/policies/policies";

/** Who has accepted which policy, or one of them, as a spreadsheet of the people this viewer looks after. Logged by policiesBook. */
export async function GET(req: Request) {
  const u = await apiUser(...HIRING_ROLES);
  const v = u && (await viewerFor(u));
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
