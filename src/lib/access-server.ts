import "server-only";
import { prisma } from "./db";
import { candidateView, isTeamRole, manages, type CandidateView } from "./access";
import { may } from "./modules";
import type { SessionUser } from "./session";
import { drivesIn, OF_TEST, peopleIn, sightOf, whole, wholeDrive } from "./sight";

/** Whether this person is among those they reach. Asked after the page or action let them in. */
export async function reachesPerson(u: SessionUser, userId: string): Promise<boolean> {
  const s = sightOf(u);
  return !s || (await prisma.user.count({ where: { AND: [{ id: userId }, peopleIn(s)] } })) > 0;
}

/** A test is changed for everyone who has it, so only by whoever reaches all of them (sight.ts). */
export async function mayChangeTest(u: SessionUser, assessmentId: string): Promise<boolean> {
  const s = sightOf(u);
  if (!s) return manages(u, "TESTS");
  if (s.me && !may(u, "TESTS", "MANAGE")) return false;
  const t = await prisma.assessment.findUnique({ where: { id: assessmentId }, select: OF_TEST });
  return !!t && whole(s, t);
}

/** Somebody's interviews in a round: theirs to see or arrange where they reach both the drive and the person. */
export async function reachesRound(u: SessionUser, roundId: string, studentId: string): Promise<boolean> {
  const s = sightOf(u);
  return !s || ((await prisma.driveRound.count({ where: { id: roundId, drive: drivesIn(s) } })) > 0 && (await reachesPerson(u, studentId)));
}

/** HR and Company Admin run every drive; a company-made role those of its modules it reaches. `all`: what is changed is everyone's in the drive, so they reach the whole of it. */
export async function mayRunDrive(u: SessionUser, driveId: string, all = true): Promise<boolean> {
  const s = sightOf(u);
  if (!s) return manages(u, "CAMPUS");
  const d = await prisma.drive.findFirst({ where: { AND: [{ id: driveId }, drivesIn(s)] }, select: { colleges: { select: { collegeId: true } }, opening: { select: { id: true } } } });
  return !!d && manages(u, d.opening ? "OPENINGS" : "CAMPUS") && (!all || wholeDrive(s, d));
}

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
  // A company-made role: whom it reaches, and whom they interview themselves.
  if (u.role === "STAFF") return may(u, "CANDIDATES", "SEE") && ((await reachesPerson(u, c.id)) || (may(u, "INTERVIEWS", "SEE") && (await prisma.interviewBooking.count({ where: { interviewerId: u.id, studentId: c.id, status: { in: ["BOOKED", "DONE"] } } })) > 0)) ? "full" : null;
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
