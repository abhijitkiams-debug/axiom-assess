import { NextResponse } from "next/server";
import { HIRING_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { notFound } from "@/lib/offers/http";
import { exportApplicants, filterFrom } from "@/lib/openings/applicants";
import { openingFor } from "@/lib/openings/openings";
import { companyToday } from "@/lib/people/access";

/** The applicants the list shows, as a spreadsheet. Logged by exportApplicants. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...HIRING_ROLES);
  if (!u || !(await openingFor(params.id))) return notFound();
  const today = await companyToday();
  const body = await exportApplicants({ id: u.id, today }, filterFrom(params.id, Object.fromEntries(new URL(req.url).searchParams)));
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="applicants-${today}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
