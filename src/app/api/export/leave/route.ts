import { NextResponse } from "next/server";
import { HIRING_ROLES } from "@/lib/access";
import { apiAccess } from "@/lib/auth";
import { DOWNLOADS, leaveBook } from "@/lib/leave/views";
import { tick } from "@/lib/modules";
import { viewerFor } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { isDay } from "@/lib/people/fields";

/** Leave as a spreadsheet, of the people this viewer may see (time-and-exit FR-A16). Logged by leaveBook. */
export async function GET(req: Request) {
  const u = await apiAccess("TIME", "SEE", ...HIRING_ROLES);
  const v = u && tick(u, "DOWNLOADS") ? await viewerFor(u, undefined, "TIME") : null;
  if (!v?.scope) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const q = new URL(req.url).searchParams, what = DOWNLOADS.find((d) => d === q.get("what")), from = q.get("from") ?? "", to = q.get("to") ?? "";
  if (!what || !isDay(from) || !isDay(to)) return NextResponse.json({ error: "Choose what to download and real dates." }, { status: 400 });
  const book = await leaveBook(v, what, { from, to }).catch((e) => { if (e instanceof Refused) return e; throw e; });
  if (book instanceof Refused) return NextResponse.json({ error: book.message }, { status: 400 });
  return new NextResponse(new Uint8Array(book), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="leave-${what}-${to}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
