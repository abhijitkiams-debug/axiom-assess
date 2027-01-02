import "server-only";
import { interviews, isHiringAdmin, isId, isTeamRole } from "../access";
import { prisma } from "../db";
import { jobsOf, type JobApplied } from "../people/hiring";
import type { ResumeKind } from "../resume";
import { openBytes } from "../secrets";
import type { SessionUser } from "../session";
import { reachesOpening } from "./reach";

/** Booked to interview them for this job, or on the team of a test they took for it. A test they could take, or another job's, says nothing about this one. */
const inThisJob = async (u: SessionUser, studentId: string, openingId: string) =>
  (isTeamRole(u) || u.role === "STAFF") && ((interviews(u) && (await prisma.interviewBooking.count({ where: { interviewerId: u.id, studentId, status: { in: ["BOOKED", "DONE"] }, round: { drive: { opening: { id: openingId } } } } })) > 0)
    || (await prisma.attempt.count({ where: { candidateId: studentId, assessment: { members: { some: { userId: u.id } }, driveRounds: { some: { drive: { opening: { id: openingId } } } } } } })) > 0);

/** The jobs on a candidate's page, for HR and whoever takes part in them. A College Admin never learns of any. */
export async function jobsFor(u: SessionUser, candidateId: string): Promise<JobApplied[]> {
  if (!isHiringAdmin(u) && !isTeamRole(u) && u.role !== "STAFF") return [];
  const jobs = await jobsOf(candidateId);
  if (isHiringAdmin(u)) return jobs;
  const mine = await Promise.all(jobs.map(async (j) => (await reachesOpening(u, j.openingId)) || inThisJob(u, candidateId, j.openingId)));
  return jobs.filter((_, i) => mine[i]);
}

/**
 * An applicant's resume, for HR, and once they are in the rounds for whoever takes part in this job (BR-10); null for anyone else.
 * Logged first: no entry, no file (AC-A8, BR-9).
 */
export async function openResume(u: SessionUser, applicationId: string): Promise<{ bytes: Uint8Array; type: ResumeKind; name: string } | null> {
  const a = isId(applicationId) ? await prisma.application.findUnique({ where: { id: applicationId }, select: { id: true, userId: true, openingId: true, file: true } }) : null;
  if (!a?.file || !(isHiringAdmin(u) || (await reachesOpening(u, a.openingId)) || (a.userId && (await inThisJob(u, a.userId, a.openingId))))) return null;
  const bytes = openBytes(a.file.data, `application-file:${a.id}`);
  await prisma.auditLog.create({ data: { actorId: u.id, action: "application.open", entity: "application", entityId: a.id, meta: { of: a.userId } } });
  return { bytes, type: a.file.type as ResumeKind, name: a.file.name };
}
