import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { CONSOLE_ROLES, isHiringAdmin, isTeamRole } from "@/lib/access";
import { teamAssessmentIds } from "@/lib/access-server";
import TestOverview from "@/components/TestOverview";
import { Card, Empty, PageHeader, fmtDate } from "@/components/ui";
import Dashboard, { StaffDashboard } from "./Dashboard";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const u = await requireRole(...CONSOLE_ROLES, "STAFF");
  if (u.role === "STAFF") return <StaffDashboard u={u} />;
  // Team roles get their team assessments only, never the platform stats below (collegeScope is unscoped for them).
  if (isTeamRole(u)) return <TeamOverview userId={u.id} firstName={u.name.split(" ")[0]} />;
  if (isHiringAdmin(u)) return <Dashboard u={u} s={searchParams} />;
  return (
    <>
      <PageHeader
        kicker="Organisation overview"
        title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 17 ? "afternoon" : "evening"}, ${u.name.split(" ")[0]}`}
        subtitle="Who is testing now, how they scored, and what needs review."
        actions={<Link href="/console/assessments/new" className="btn-primary">New assessment</Link>}
      />
      <TestOverview u={u} />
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
