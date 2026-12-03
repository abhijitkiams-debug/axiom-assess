import "server-only";
import { prisma } from "./db";
import { candidateView, isTeamRole, type CandidateView } from "./access";
import type { SessionUser } from "./session";

/** Assessments the user is on the team of (Interviewer / Viewer access). */
export async function teamAssessmentIds(userId: string): Promise<string[]> {
  const rows = await prisma.assessmentMember.findMany({ where: { userId }, select: { assessmentId: true } });
  return rows.map((r) => r.assessmentId);
}

export async function isTeamMember(userId: string, assessmentId: string): Promise<boolean> {
  return (await prisma.assessmentMember.count({ where: { userId, assessmentId } })) > 0;
}

/** Builds CandidateFacts and applies candidateView. Team facts are loaded (one query) only for team roles. */
export async function loadCandidateView(u: SessionUser, candidateId: string): Promise<CandidateView> {
  const c = await prisma.user.findUnique({ where: { id: candidateId }, select: { id: true, role: true, collegeId: true, department: true, batch: true } });
  if (!c || c.role !== "CANDIDATE") return null;
  const teams = isTeamRole(u)
    ? await prisma.assessmentMember.findMany({
        where: { userId: u.id },
        select: { assessment: { select: { assignments: { select: { collegeId: true, department: true, batch: true } }, _count: { select: { attempts: { where: { candidateId } } } } } } },
      })
    : [];
  return candidateView(u, {
    candidateId: c.id,
    collegeId: c.collegeId,
    department: c.department,
    batch: c.batch,
    teamAssessments: teams.map((t) => ({ assignments: t.assessment.assignments, hasAttempt: t.assessment._count.attempts > 0 })),
  });
}
