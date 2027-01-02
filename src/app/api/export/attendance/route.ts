import { NextResponse } from "next/server";
import { HIRING_ROLES, isId } from "@/lib/access";
import { isMonth, sheetBook } from "@/lib/attendance/sheet";
import { apiAccess } from "@/lib/auth";
import { tick } from "@/lib/modules";
import { viewerFor } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";

/** A closed month for payroll (time-and-exit FR-C12). sheetBook checks who may close it, and logs the download. */
export async function GET(req: Request) {
  const u = await apiAccess("TIME", "SEE", ...HIRING_ROLES);
  const v = u && tick(u, "DOWNLOADS") ? await viewerFor(u, undefined, "TIME") : null;
  const q = new URL(req.url).searchParams, entity = q.get("entity") ?? "", month = q.get("month");
  if (!v?.scope || !isId(entity) || !isMonth(month)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const book = await sheetBook(v, entity, month).catch((e) => { if (e instanceof Refused) return e; throw e; });
  if (book instanceof Refused) return NextResponse.json({ error: book.message }, { status: 400 });
  return new NextResponse(new Uint8Array(book), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="attendance-${month}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
