import { NextResponse } from "next/server";
import { apiUser, audit } from "@/lib/auth";
import { neutralise } from "@/lib/sheets";
import { parseGroupFilter } from "@/lib/groups";
import { parseTestIds } from "@/lib/combined";
import { combinedRanking } from "@/lib/combined-server";

const esc = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = neutralise(s); // spreadsheet formula injection
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** combined-ranking CSV: Super Admin and HR only; same tests and filters as the page. */
export async function GET(req: Request) {
  const u = await apiUser("SUPER_ADMIN", "HR");
  if (!u) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const sp = new URL(req.url).searchParams;
  const ids = parseTestIds(sp.get("tests") ?? undefined);
  if (ids.length < 2) return NextResponse.json({ error: "Pick at least two tests." }, { status: 400 });
  const { rows, tests } = await combinedRanking(ids, parseGroupFilter({ college: sp.get("college"), batch: sp.get("batch"), dept: sp.get("dept"), role: sp.get("role") }));
  const header = ["Rank", "Name", "Login ID", "Email", "Roll number", "Organisation", "Branch", "Batch", "Roles", "Test", "Score", "Percentile in own test", "Test takers"];
  const lines = rows.map((r) => [r.rank, r.name, r.loginId ?? "", r.email ?? "", r.rollNumber ?? "", r.college?.code ?? "", r.department ?? "", r.batch ?? "", r.roles.join("; "), r.testTitle, r.score === null ? "" : Math.round(r.score * 10) / 10, r.percentile, r.takers].map(esc).join(","));
  await audit(u.id, "export", "combined-ranking", undefined, { rows: rows.length, tests: tests.map((t) => t.id) });
  return new NextResponse([header.map(esc).join(","), ...lines].join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="combined-ranking.csv"', "cache-control": "no-store" },
  });
}
