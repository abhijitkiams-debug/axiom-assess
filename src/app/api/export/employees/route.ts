import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { viewerFor } from "@/lib/people/access";
import { exportPeople } from "@/lib/people/export";

/** Every employee, with structure and history, in a form the importer reads back (hrms-foundation FR-B24). Logged by exportPeople. */
export async function GET() {
  const u = await apiUser("SUPER_ADMIN");
  const viewer = u && (await viewerFor(u));
  if (!viewer) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { body } = await exportPeople(viewer, { id: viewer.userId, today: viewer.today });
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="employees-${viewer.today}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
