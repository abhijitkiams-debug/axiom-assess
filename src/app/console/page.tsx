import Link from "next/link";
import { prisma } from "@/lib/db";
import { collegeScope, requireRole } from "@/lib/auth";
import { CONSOLE_ROLES, isHiringAdmin, isTeamRole } from "@/lib/access";
import { teamAssessmentIds } from "@/lib/access-server";
import { notThroughOpening } from "@/lib/drive-access";
import { sweepExpired, windowState } from "@/lib/engine/attempt";
import { questionBreakdown } from "@/lib/subjects";
import { Badge, Card, Empty, PageHeader, Stat, fmtDate, integrityTone, statusTone } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Overview() {
  const u = await requireRole(...CONSOLE_ROLES);
  // Team roles get their team assessments only, never the platform stats below (collegeScope is unscoped for them).
  if (isTeamRole(u)) return <TeamOverview userId={u.id} firstName={u.name.split(" ")[0]} />;
  await sweepExpired();
  const college = collegeScope(u);
  const candWhere = { role: "CANDIDATE" as const, ...(college ? { collegeId: college } : {}) };
  const attemptWhere = { replacedAt: null, ...(await notThroughOpening(college)) }; // retest: current attempts only
  const assessmentWhere = college ? { OR: [{ collegeId: college }, { assignments: { some: { collegeId: college } } }] } : {};
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);

  const [candidates, live, doneWeek, iqAgg, flagged, assessments, recent, questions] = await Promise.all([
    prisma.user.count({ where: candWhere }),
    prisma.attempt.count({ where: { ...attemptWhere, status: "IN_PROGRESS" } }),
    prisma.attempt.count({ where: { ...attemptWhere, submittedAt: { gte: weekAgo } } }),
    prisma.attempt.aggregate({ where: { ...attemptWhere, status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] } }, _avg: { iq: true }, _count: true }),
    prisma.attempt.count({ where: { ...attemptWhere, integrityScore: { lt: 80 }, status: { in: ["SUBMITTED", "AUTO_SUBMITTED", "TERMINATED"] } } }),
    prisma.assessment.findMany({ where: { ...assessmentWhere, archived: false }, orderBy: { startsAt: "asc" }, include: { _count: { select: { attempts: { where: { replacedAt: null } } } } }, take: 8 }),
    prisma.attempt.findMany({ where: { ...attemptWhere, status: { not: "IN_PROGRESS" } }, orderBy: { submittedAt: "desc" }, take: 8, include: { candidate: { select: { name: true, college: { select: { code: true } } } }, assessment: { select: { title: true } } } }),
    isHiringAdmin(u) ? prisma.question.count({ where: { active: true, category: { not: null } } }) : Promise.resolve(0),
  ]);

  return (
    <>
      <PageHeader
        kicker={isHiringAdmin(u) ? "Overview" : "College overview"}
        title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 17 ? "afternoon" : "evening"}, ${u.name.split(" ")[0]}`}
        subtitle="Who is testing now, how they scored, and what needs review."
        actions={<Link href="/console/assessments/new" className="btn-primary">New assessment</Link>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Candidates" value={candidates.toLocaleString()} hint={isHiringAdmin(u) ? `${questions.toLocaleString()} active IQ questions in the bank` : "At your college"} />
        <Stat label="Testing now" value={live} tone="mint" hint={<Link className="text-brand-600 hover:underline" href="/console/monitor">Open live monitor →</Link>} />
        <Stat label="Finished, last 7 days" value={doneWeek} tone="ink" hint={`${iqAgg._count} scored attempts in all`} />
        <Stat label="Average IQ" value={iqAgg._avg.iq ? Math.round(iqAgg._avg.iq) : "—"} tone="amber" hint={<Link className="text-brand-600 hover:underline" href="/console/violations">Review {flagged} with integrity under 80 →</Link>} />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card title="Assessment schedule" action={<Link href="/console/assessments" className="text-xs font-semibold text-brand-600">View all</Link>} pad={false}>
          {assessments.length === 0 ? (
            <div className="p-5"><Empty title="No assessments yet" body="Assessments you create appear here with their dates." action={<Link href="/console/assessments/new" className="btn-primary btn-sm">Create assessment</Link>} /></div>
          ) : (
            <table className="table">
              <thead><tr><th>Assessment</th><th>Window</th><th>Status</th><th className="text-right">Attempts</th></tr></thead>
              <tbody>
                {assessments.map((a) => {
                  const w = windowState(a);
                  return (
                    <tr key={a.id}>
                      <td><Link href={`/console/assessments/${a.id}`} className="font-semibold text-ink-800 hover:text-brand-600">{a.title}</Link><div className="text-xs text-ink-400">{questionBreakdown(a.questionCount, a.subjectMix)} questions · {a.durationMinutes} min</div></td>
                      <td className="text-xs text-ink-500">{fmtDate(a.startsAt)}<br />→ {fmtDate(a.endsAt)}</td>
                      <td>{a.published ? <Badge tone={statusTone(w)}>{w}</Badge> : <Badge>draft</Badge>}</td>
                      <td className="text-right tabular-nums">{a._count.attempts}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="Latest submissions" pad={false}>
          {recent.length === 0 ? (
            <div className="p-5"><Empty title="No submissions yet" body="Attempts appear here as candidates submit them." /></div>
          ) : (
            <ul className="divide-y divide-ink-100">
              {recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <Link href={`/console/attempts/${r.id}`} className="block truncate text-sm font-semibold hover:text-brand-600">{r.candidate.name} <span className="font-normal text-ink-400">· {r.candidate.college?.code}</span></Link>
                    <div className="truncate text-xs text-ink-400">{r.assessment.title}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone={integrityTone(r.integrityScore)}>{r.integrityScore}</Badge>
                    <span className="w-10 text-right font-display text-lg font-semibold tabular-nums">{r.iq ?? "—"}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

async function TeamOverview({ userId, firstName }: { userId: string; firstName: string }) {
  const list = await prisma.assessment.findMany({
    where: { id: { in: await teamAssessmentIds(userId) }, archived: false },
    orderBy: { startsAt: "desc" },
    select: { id: true, title: true, startsAt: true, endsAt: true, _count: { select: { attempts: { where: { replacedAt: null } } } } },
  });
  return (
    <>
      <PageHeader kicker="Your assessments" title={`Hello, ${firstName}`} subtitle="Results for the assessments you’re on the team of. View only." />
      <Card title="Your assessments" pad={false}>
        {list.length === 0 ? (
          <div className="p-5"><Empty title="You’re not on an assessment team yet" body="When HR adds you to a team, that assessment’s results appear here." /></div>
        ) : (
          <table className="table">
            <thead><tr><th>Assessment</th><th>Window</th><th className="text-right">Attempts</th></tr></thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id}>
                  <td><Link href={`/console/assessments/${a.id}?tab=results`} className="font-semibold text-ink-800 hover:text-brand-600">{a.title}</Link></td>
                  <td className="text-xs text-ink-500">{fmtDate(a.startsAt)}<br />→ {fmtDate(a.endsAt)}</td>
                  <td className="text-right tabular-nums">{a._count.attempts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
