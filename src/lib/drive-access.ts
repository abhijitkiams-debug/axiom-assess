import { prisma } from "@/lib/db";
import { openRoundTests, type Decision } from "@/lib/drives";

/** hiring-drives AC-2.1: test ids a student may open through running drives (on top of the normal assignment rules). */
export async function driveTestsFor(u: { id: string; collegeId: string | null }): Promise<string[]> {
  const roleIds = (await prisma.studentJobRole.findMany({ where: { userId: u.id }, select: { roleId: true } })).map((r) => r.roleId);
  const drives = await prisma.drive.findMany({
    where: {
      status: "RUNNING",
      OR: [
        ...(u.collegeId && roleIds.length ? [{ roleId: { in: roleIds }, colleges: { some: { collegeId: u.collegeId } } }] : []),
        { rounds: { some: { decisions: { some: { userId: u.id } } } } },
      ],
    },
    select: { roleId: true, colleges: { select: { collegeId: true } }, rounds: { select: { id: true, order: true, kind: true, assessmentId: true, decisions: { where: { userId: u.id }, select: { decision: true } } } } },
  });
  const ids = new Set<string>();
  for (const d of drives) {
    const inRound1 = !!u.collegeId && roleIds.includes(d.roleId) && d.colleges.some((c) => c.collegeId === u.collegeId);
    const mine = new Map(d.rounds.filter((r) => r.decisions[0]).map((r) => [r.id, r.decisions[0].decision as Decision]));
    for (const id of openRoundTests(d.rounds, inRound1, mine)) ids.add(id);
  }
  return [...ids];
}

/** Round 2+ tests are drive-only: they may not carry college assignments (owner decision, spec §6a). */
export async function isLaterRoundTest(assessmentId: string): Promise<boolean> {
  return (await prisma.driveRound.count({ where: { assessmentId, order: { gt: 1 } } })) > 0;
}
