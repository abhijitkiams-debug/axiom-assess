import Link from "next/link";
import { prisma } from "@/lib/db";
import { collegeScope, requireRole } from "@/lib/auth";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Results() {
  const u = await requireRole("SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  const scope = collegeScope(u);
  const list = await prisma.assessment.findMany({
    where: { ...(scope ? { OR: [{ collegeId: scope }, { assignments: { some: { collegeId: scope } } }] } : {}) },
    orderBy: { endsAt: "desc" },
    select: { id: true, title: true, resultsPublished: true, archived: true, endsAt: true },
  });
  const stats = await prisma.attempt.groupBy({
    by: ["assessmentId"],
    where: { replacedAt: null, status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] }, assessmentId: { in: list.map((l) => l.id) }, ...(scope ? { candidate: { collegeId: scope } } : {}) },
    _count: true,
    _avg: { iq: true, integrityScore: true },
    _max: { iq: true },
  });
  const byId = new Map(stats.map((s) => [s.assessmentId, s]));
  return (
    <>
      <PageHeader kicker="Outcomes" title="Results & rankings" subtitle="Scored attempts per assessment. Open an assessment to see its full ranking, filter by department and export CSV." />
      {list.length === 0 ? <Empty title="No assessments yet" /> : (
        <Card pad={false}>
          <table className="table">
            <thead><tr><th>Assessment</th><th className="text-right">Scored</th><th className="text-right">Mean IQ</th><th className="text-right">Top IQ</th><th className="text-right">Mean integrity</th><th>Visibility</th><th /></tr></thead>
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
                    <td className="text-right"><Link href={`/console/assessments/${a.id}?tab=results`} className="btn-outline btn-sm">Rankings</Link></td>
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
