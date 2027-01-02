import { NextResponse } from "next/server";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { tick } from "@/lib/modules";
import { notFound, said } from "@/lib/offers/http";
import { viewerFor, viewerWith } from "@/lib/people/access";
import { chartBook } from "@/lib/people/chart";
import { isDay } from "@/lib/people/fields";
import { rateLimit } from "@/lib/ratelimit";

/** The organisation chart as a sheet, for whoever sees the chart. `on` is for HR; anyone else gets today. Logged by chartBook. */
export async function GET(req: Request) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const v = u && (await (tick(u, "DOWNLOADS") ? viewerWith(u, "EMPLOYEES", "SEE") : viewerFor(u)));
  if (!v || (!v.scope && !v.employed)) return notFound();
  const on = new URL(req.url).searchParams.get("on") ?? v.today;
  if (!isDay(on)) return said("Choose a real date.", 400);
  if (!(await rateLimit(`chart-export:${v.userId}`, 10, 60_000))) return said("Too many downloads at once. Try again in a minute.", 429);
  return new NextResponse(new Uint8Array(await chartBook(v, on)), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="organisation-${v.scope ? on : v.today}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
