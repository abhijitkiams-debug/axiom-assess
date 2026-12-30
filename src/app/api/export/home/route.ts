import { NextResponse } from "next/server";
import { HIRING_ROLES, isId } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { homeBook } from "@/lib/home/book";
import { placesFrom } from "@/lib/home/lines";
import { viewerFor } from "@/lib/people/access";

/** The dashboard as a sheet, with what this reader sees on it. Logged by homeBook. */
export async function GET(req: Request) {
  const u = await apiUser(...HIRING_ROLES);
  if (!u) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const s = Object.fromEntries(new URL(req.url).searchParams), v = await viewerFor(u), one = (x: unknown) => (isId(x) ? x : undefined);
  const book = await homeBook(v, { ...placesFrom(s), job: one(s.job), source: one(s.source), createdBy: one(s.createdBy) });
  return new NextResponse(new Uint8Array(book), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="dashboard-${v.today}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
