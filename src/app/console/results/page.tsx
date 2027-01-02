import Link from "next/link";
import { prisma } from "@/lib/db";
import { isHiringAdmin } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { firstParam, parseGroupFilter } from "@/lib/groups";
import { parseTestIds } from "@/lib/combined";
import { combinedRanking } from "@/lib/combined-server";
import { attemptsIn } from "@/lib/drive-access";
import { sightOf, testsIn } from "@/lib/sight";

const SHOW = 500; // combined-ranking: the page shows the top 500; the CSV has everyone

export const dynamic = "force-dynamic";

type SP = { tests?: string | string[]; college?: string | string[]; dept?: string | string[]; batch?: string | string[]; role?: string | string[] };

export default async function Results({ searchParams }: { searchParams: SP }) {
  const u = await requireAccess("TESTS", "SEE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  const scope = sightOf(u);
  const list = await prisma.assessment.findMany({
    where: testsIn(scope),
    orderBy: { endsAt: "desc" },
    select: { id: true, title: true, resultsPublished: true, archived: true, endsAt: true },
  });
  const stats = await prisma.attempt.groupBy({
    by: ["assessmentId"],
    where: { replacedAt: null, status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] }, assessmentId: { in: list.map((l) => l.id) }, ...(await attemptsIn(scope)) },
    _count: true,
    _avg: { iq: true, integrityScore: true },
    _max: { iq: true },
  });
  const byId = new Map(stats.map((s) => [s.assessmentId, s]));
  return (
    <>
      <PageHeader kicker="Outcomes" title="Results" subtitle="Scored attempts per assessment. Open one to see its full ranking, filter by branch and download a CSV." />
      {isHiringAdmin(u) && list.length > 1 && <Combined tests={list} sp={searchParams} />}
      {list.length === 0 ? <Empty title="No assessments yet" body="Each assessment appears here with its scores once you create it." /> : (
        <Card pad={false}>
          <table className="table">
            <thead><tr><th>Assessment</th><th className="text-right">Scored</th><th className="text-right">Average IQ</th><th className="text-right">Top IQ</th><th className="text-right">Average integrity</th><th>Visibility</th><th /></tr></thead>
            <tbody>
              {list.map((a) => {
                const s = byId.get(a.id);
                return (
                  <tr key={a.id}>
                    <td className="font-semibold">{a.title}{a.archived && <Badge className="ml-2">archived</Badge>}</td>
                    <td className="text-right tabular-nums">{s?._count ?? 0}</td>
                    <td className="text-right tabular-nums">{s?._avg.iq ? Math.round(s._avg.iq) : "—"}</td>
                    <td className="text-right tabular-nums">{s?._max.iq ?? "—"}</td>
                    <td className="text-right tabular-nums">{s?._avg.integrityScore ? Math.round(s._avg.integrityScore) : "—"}</td>
                    <td>{a.resultsPublished ? <Badge tone="green">published</Badge> : <Badge tone="amber">withheld</Badge>}</td>
                    <td className="text-right"><Link href={`/console/assessments/${a.id}?tab=results`} className="btn-outline btn-sm">View ranking</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

/** combined-ranking: several tests in one list, ranked by each student's percentile in their own test (Super Admin, HR). */
async function Combined({ tests, sp }: { tests: { id: string; title: string }[]; sp: SP }) {
  const picked = parseTestIds(sp.tests).filter((id) => tests.some((t) => t.id === id));
  const raw = { college: firstParam(sp.college), dept: firstParam(sp.dept), batch: firstParam(sp.batch), role: firstParam(sp.role) };
  const data = picked.length >= 2 ? await combinedRanking(picked, parseGroupFilter(raw)) : null;
  const roles = data ? await prisma.jobRole.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];
  const qs = new URLSearchParams(Object.entries({ tests: picked.join(","), ...raw }).filter((e): e is [string, string] => !!e[1])).toString();
  return (
    <Card title="Combined ranking" className="mb-6">
      <p className="mb-3 text-sm text-ink-500">Pick two or more tests to rank everyone who took them in one list, by percentile within their own test. A candidate in two tests counts once, with their better result.</p>
      <form className="space-y-3">
        <fieldset className="grid max-h-48 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
          <legend className="sr-only">Tests</legend>
          {tests.map((t) => <label key={t.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="tests" value={t.id} defaultChecked={picked.includes(t.id)} /> {t.title}</label>)}
        </fieldset>
        <button className="btn-dark btn-sm">Rank together</button>
        {picked.length === 1 && <p className="text-sm text-amber-700">Pick at least two tests.</p>}
      </form>
      {data && (
        <div className="mt-5 space-y-3">
          <form className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="tests" value={picked.join(",")} />
            <div><label className="label" htmlFor="cr-college">Organisation</label><select id="cr-college" name="college" defaultValue={raw.college ?? ""} className="input"><option value="">All</option>{data.options.colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="label" htmlFor="cr-dept">Branch</label><select id="cr-dept" name="dept" defaultValue={raw.dept ?? ""} className="input"><option value="">All</option>{data.options.branches.map((d) => <option key={d}>{d}</option>)}</select></div>
            <div><label className="label" htmlFor="cr-batch">Batch</label><select id="cr-batch" name="batch" defaultValue={raw.batch ?? ""} className="input"><option value="">All</option>{data.options.batches.map((d) => <option key={d}>{d}</option>)}</select></div>
            {roles.length > 0 && <div><label className="label" htmlFor="cr-role">Role</label><select id="cr-role" name="role" defaultValue={raw.role ?? ""} className="input"><option value="">All</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>}
            <button className="btn-dark btn-sm">Filter</button>
            <a href={`/api/export/combined?${qs}`} className="btn-outline btn-sm">Download CSV</a>
          </form>
          <p className="text-sm text-ink-600">{data.rows.length.toLocaleString()} student(s) across {data.tests.length} tests{data.rows.length > SHOW ? `; showing the top ${SHOW}, the CSV has everyone` : ""}.{data.noResults.length > 0 && ` No results yet: ${data.noResults.join(", ")}.`}</p>
          {data.rows.length === 0 ? <Empty title="No one matches" body="No finished attempts in these tests match this filter. Widen the filter to see more." /> : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th className="text-right">Rank</th><th>Name</th><th>Organisation</th><th>Roll</th><th>Branch · Batch</th><th>Roles</th><th>Test</th><th className="text-right">Score</th><th className="text-right">Percentile</th><th className="text-right">Test takers</th></tr></thead>
                <tbody>
                  {data.rows.slice(0, SHOW).map((r) => (
                    <tr key={r.userId}>
                      <td className="text-right tabular-nums">{r.rank}</td>
                      <td><Link href={`/console/candidates/${r.userId}`} className="font-semibold hover:underline">{r.name}</Link></td>
                      <td>{r.college?.code ?? "—"}</td>
                      <td className="font-mono text-xs">{r.rollNumber ?? "—"}</td>
                      <td className="text-xs">{r.department || "—"} · {r.batch || "—"}</td>
                      <td className="text-xs">{r.roles.join(", ") || "—"}</td>
                      <td className="text-xs">{r.testTitle}</td>
                      <td className="text-right tabular-nums">{r.score === null ? "—" : Math.round(r.score * 10) / 10}</td>
                      <td className="text-right tabular-nums">{r.percentile}</td>
                      <td className="text-right tabular-nums">{r.takers}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
