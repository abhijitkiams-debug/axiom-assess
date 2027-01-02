import { NextResponse } from "next/server";
import { HIRING_ROLES } from "@/lib/access";
import { apiAccess } from "@/lib/auth";
import { exitsBook } from "@/lib/exit/numbers";
import { tick } from "@/lib/modules";
import { viewerFor } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { isDay } from "@/lib/people/fields";

/** Who joined and left, and every exit, as a spreadsheet of the people this viewer may see. Logged by exitsBook. */
export async function GET(req: Request) {
  const u = await apiAccess("EXITS", "SEE", ...HIRING_ROLES);
  const v = u && tick(u, "DOWNLOADS") ? await viewerFor(u, undefined, "EXITS") : null;
  if (!v?.scope) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const q = new URL(req.url).searchParams, from = q.get("from") ?? "", to = q.get("to") ?? "";
  if (!isDay(from) || !isDay(to)) return NextResponse.json({ error: "Choose real dates." }, { status: 400 });
  const book = await exitsBook(v, { from, to }).catch((e) => { if (e instanceof Refused) return e; throw e; });
  if (book instanceof Refused) return NextResponse.json({ error: book.message }, { status: 400 });
  return new NextResponse(new Uint8Array(book), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="exits-${from}-${to}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
