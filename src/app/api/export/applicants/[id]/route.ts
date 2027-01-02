import { NextResponse } from "next/server";
import { HIRING_ROLES } from "@/lib/access";
import { apiAccess } from "@/lib/auth";
import { readsPay } from "@/lib/candidates/told";
import { tick } from "@/lib/modules";
import { reachesOpening } from "@/lib/openings/reach";
import { notFound } from "@/lib/offers/http";
import { exportApplicants, filterFrom } from "@/lib/openings/applicants";
import { openingFor } from "@/lib/openings/openings";
import { companyToday } from "@/lib/people/access";

/** The applicants the list shows, as a spreadsheet. Logged by exportApplicants. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const u = await apiAccess("OPENINGS", "SEE", ...HIRING_ROLES);
  if (!u || !tick(u, "DOWNLOADS") || !(await openingFor(params.id)) || !(await reachesOpening(u, params.id))) return notFound();
  const today = await companyToday();
  const body = await exportApplicants({ id: u.id, today }, filterFrom(params.id, Object.fromEntries(new URL(req.url).searchParams)), readsPay(u));
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="applicants-${today}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
