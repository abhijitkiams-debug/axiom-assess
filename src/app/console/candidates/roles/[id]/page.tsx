import Link from "next/link";
import { notFound } from "next/navigation";
import { HIRING_ROLES, isId } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rangeOf } from "@/lib/engine/subjects";
import { interviewers } from "@/lib/interviews-server";
import { planOf } from "@/lib/plan/plans";
import { HiringPlan } from "@/components/HiringPlan";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

/** hiring-plan FR-A1: how a role is hired, round by round. */
export default async function RolePlan({ params }: { params: { id: string } }) {
  await requireRole(...HIRING_ROLES);
  const role = isId(params.id) ? await prisma.jobRole.findUnique({ where: { id: params.id }, select: { id: true, name: true } }) : null;
  if (!role) notFound();
  const [plan, tests, staff] = await Promise.all([
    planOf(role.id),
    prisma.assessment.findMany({ where: { archived: false }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, published: true, kind: true, subjectMix: true } }),
    interviewers(),
  ]);
  const [here, able] = [new Set(tests.map((t) => t.id)), new Set(staff.map((s) => s.id))];
  return (
    <>
      <PageHeader
        title={`Hiring plan: ${role.name}`}
        subtitle="Every new job for this role starts with these rounds. Changing them doesn’t change jobs that are already there."
        actions={<Link href="/console/candidates/roles" className="btn-ghost">Job roles</Link>}
      />
      <HiringPlan
        roleId={role.id}
        // A test that was archived and people who left are not on offer, so they drop out here.
        rounds={plan.map((r) => ({ title: r.title, kind: r.kind, assessmentId: r.assessmentId && here.has(r.assessmentId) ? r.assessmentId : null, criteria: r.criteria, mark: r.mark, minutes: r.minutes, interviewerIds: r.interviewerIds.filter((i) => able.has(i)), proof: !!r.proof, days: r.days, moves: r.moves ? "PLAN" : null }))}
        tests={tests.map((t) => ({ id: t.id, title: t.title, published: t.published, range: rangeOf(t) }))}
        staff={staff.map((s) => ({ id: s.id, name: s.name, hours: s.hours }))}
      />
    </>
  );
}
