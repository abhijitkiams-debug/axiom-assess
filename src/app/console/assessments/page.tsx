import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { CONSOLE_ROLES, isTeamRole, manages } from "@/lib/access";
import { teamAssessmentIds } from "@/lib/access-server";
import { attemptsIn } from "@/lib/drive-access";
import { sightOf, testsIn } from "@/lib/sight";
import { windowState } from "@/lib/engine/attempt";
import { questionBreakdown } from "@/lib/subjects";
import { Badge, Card, Empty, PageHeader, fmtDate, statusTone } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Assessments({ searchParams }: { searchParams: { archived?: string } }) {
  const u = await requireAccess("TESTS", "SEE", ...CONSOLE_ROLES);
  const team = isTeamRole(u);
  const archived = searchParams.archived === "1";
  const makes = u.role === "COLLEGE_ADMIN" || manages(u, "TESTS");
  // Team roles: their team assessments only; sightOf doesn't hold them back.
  const scope = sightOf(u);
  const list = await prisma.assessment.findMany({
    where: team ? { archived, id: { in: await teamAssessmentIds(u.id) } } : { archived, ...testsIn(scope) },
    orderBy: { startsAt: "desc" },
    include: { college: { select: { code: true } }, _count: { select: { attempts: { where: { replacedAt: null, ...(scope?.me && (await attemptsIn(scope))) } }, assignments: true } } },
  });
  return (
    <>
      <PageHeader
        kicker="Assessments"
        title="Assessments"
        subtitle="Create, schedule and assign assessments. Each candidate gets a different paper of equal difficulty."
        actions={
          <>
            <Link href={archived ? "/console/assessments" : "/console/assessments?archived=1"} className="btn-outline">{archived ? "Show active" : "Show archived"}</Link>
            {makes && <Link href="/console/assessments/new" className="btn-primary">New assessment</Link>}
          </>
        }
      />
      {list.length === 0 ? (
        team ? <Empty title="No assessments here" body="When HR adds you to an assessment team, it appears here." /> : <Empty title="No assessments here" body="Assessments you create appear here. Archived ones stay under Show archived." action={makes ? <Link className="btn-primary" href="/console/assessments/new">New assessment</Link> : undefined} />
      ) : (
        <Card pad={false}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Title</th><th>Owner</th><th>Format</th><th>Window (IST)</th><th>Status</th><th>Results</th><th className="text-right">Attempts</th></tr></thead>
              <tbody>
                {list.map((a) => {
                  const w = windowState(a);
                  return (
                    <tr key={a.id} className="hover:bg-ink-50/50">
                      <td><Link href={`/console/assessments/${a.id}`} className="font-semibold hover:text-brand-600">{a.title}</Link><div className="text-xs text-ink-400">{a._count.assignments} assignment(s)</div></td>
                      <td>{a.college ? <Badge>{a.college.code}</Badge> : <Badge tone="dark">Platform</Badge>}</td>
                      <td className="text-xs text-ink-500">{questionBreakdown(a.questionCount, a.subjectMix)} Q · {a.durationMinutes} min</td>
                      <td className="text-xs text-ink-500">{fmtDate(a.startsAt)}<br />→ {fmtDate(a.endsAt)}</td>
                      <td>{a.published ? <Badge tone={statusTone(w)}>{w}</Badge> : <Badge>draft</Badge>}</td>
                      <td>{a.resultsPublished ? <Badge tone="green">published</Badge> : <Badge tone="amber">withheld</Badge>}</td>
                      <td className="text-right tabular-nums">{a._count.attempts}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
