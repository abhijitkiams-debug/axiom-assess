import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiAccess } from "@/lib/auth";
import { maySetUp } from "@/lib/desks/desks";
import { questionsBook } from "@/lib/desks/questions";
import { tick } from "@/lib/modules";
import { viewerFor } from "@/lib/people/access";

/** Ordinary questions of every desk as a spreadsheet, without their words, for whoever looks after everyone. Logged by questionsBook. */
export async function GET() {
  const u = await apiAccess("ASSETS", "SEE", ...CONSOLE_ROLES), v = u && tick(u, "DOWNLOADS") ? await viewerFor(u, undefined, "ASSETS") : null;
  if (!v || !maySetUp(v)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(await questionsBook(v)), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="questions-${v.today}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
