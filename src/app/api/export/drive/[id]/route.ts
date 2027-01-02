import { NextResponse } from "next/server";
import { apiUser, audit } from "@/lib/auth";
import { tick } from "@/lib/modules";
import { ownCollege, sightOf } from "@/lib/sight";
import { isId } from "@/lib/access";
import { neutralise } from "@/lib/sheets";
import { DECISION_LABEL, filterBoardRows } from "@/lib/drives";
import { leaderboard, loadBoard } from "@/lib/drives-server";

const esc = (v: unknown) => {
  const s = neutralise(v === null || v === undefined ? "" : String(v));
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** hiring-drives Part 4: drive leaderboard as CSV (College Admins get their college only). */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser("SUPER_ADMIN", "HR", "COLLEGE_ADMIN", "STAFF"); // a company-made role finds the drives of its modules only
  if (!u || !tick(u, "DOWNLOADS") || !isId(params.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const scope = sightOf(u), own = ownCollege(scope);
  const b = await loadBoard(params.id, scope);
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const sp = new URL(req.url).searchParams;
  const opt = (k: string) => sp.get(k)?.trim().slice(0, 120) || undefined;
  const rows = filterBoardRows(leaderboard(b), { college: own ? undefined : opt("college"), dept: opt("dept"), batch: opt("batch") });
  const campus = !b.drive.opening;
  const head = ["Rank", "Name", ...(campus ? ["Roll no", "Login", "Organisation", "Department", "Batch"] : []), "Reached", ...b.rounds.flatMap((r) => (r.kind === "TEST" ? [`R${r.order} score`, `R${r.order} decision`] : [`R${r.order} decision`, ...(own ? [] : [`R${r.order} note`])])), "Avg percentile"];
  const lines = rows.map((r) => [
    r.rank, r.name, ...(campus ? [r.rollNumber, r.loginId, r.collegeName, r.department, r.batch] : []), r.selected ? "Selected" : `Round ${r.reached + 1}`,
    ...r.cells.flatMap((c, i) => {
      const d = c.decision ? DECISION_LABEL[c.decision] : c.admitted ? "Pending" : "";
      return b.rounds[i].kind === "TEST" ? [c.score != null ? Math.round(c.score) : "", d] : [d, ...(own ? [] : [c.note ?? ""])];
    }),
    r.avgPercentile ?? "",
  ].map(esc).join(","));
  await audit(u.id, "export", "drive", b.drive.id, { rows: rows.length });
  const name = b.drive.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60) || "drive";
  return new NextResponse([head.map(esc).join(","), ...lines].join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}-leaderboard.csv"`, "cache-control": "no-store" },
  });
}
