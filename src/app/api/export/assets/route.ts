import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { assetsBook } from "@/lib/desks/assets";
import { desksOf, maySetUp } from "@/lib/desks/desks";
import { tick } from "@/lib/modules";
import { viewerFor, viewerWith } from "@/lib/people/access";

/** Items and who had them, as a spreadsheet: every desk's, or with `mine` those of the desks the viewer is on. Logged by assetsBook. */
export async function GET(req: Request) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const v = u && (await (tick(u, "DOWNLOADS") ? viewerWith(u, "ASSETS", "SEE") : viewerFor(u))), mine = new URL(req.url).searchParams.has("mine");
  if (!v || !((!mine && maySetUp(v)) || (await desksOf(v)).length)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(await assetsBook(mine ? { ...v, scope: null } : v)), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="assets-${v.today}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
