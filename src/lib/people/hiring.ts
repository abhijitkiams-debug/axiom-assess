/** What we knew when they were hired (hrms-foundation FR-B12). For HR and Company Admin only: never on a manager's or the person's own pages. */
import { prisma } from "../db";
import { avgRating, type Recommendation } from "../interviews";
import { claim, log, peopleWrite, Refused, type Actor } from "./changes";

export type Hiring = {
  id: string; name: string; loginId: string | null;
  attempts: { id: string; title: string; iq: number | null; score: number | null; on: Date }[];
  jobs: JobApplied[];
  interviews: { id: string; round: string; drive: string; recommendation: Recommendation; rating: number | null; on: Date }[];
};

/** The jobs someone was moved into the rounds of, newest first (openings FR-A18). For HR, and whoever may see the candidate in full. */
export type JobApplied = { id: string; openingId: string; title: string; source: string; on: Date; file: boolean };
export async function jobsOf(candidateId: string): Promise<JobApplied[]> {
  const rows = await prisma.application.findMany({
    where: { userId: candidateId }, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { id: true, openingId: true, source: true, createdAt: true, file: { select: { applicationId: true } }, opening: { select: { drive: { select: { title: true } } } } },
  });
  return rows.map((a) => ({ id: a.id, openingId: a.openingId, title: a.opening.drive.title, source: a.source, on: a.createdAt, file: !!a.file }));
}

export async function hiringOf(candidateId: string): Promise<Hiring | null> {
  const c = await prisma.user.findUnique({
    where: { id: candidateId },
    select: {
      id: true, name: true, loginId: true,
      attempts: { where: { status: { not: "IN_PROGRESS" }, replacedAt: null }, orderBy: { startedAt: "desc" }, select: { id: true, iq: true, combinedScore: true, submittedAt: true, startedAt: true, assessment: { select: { title: true } } } },
    },
  });
  if (!c) return null;
  const booked = await prisma.interviewBooking.findMany({
    where: { studentId: candidateId, scorecard: { isNot: null } }, orderBy: { startsAt: "desc" },
    select: { id: true, startsAt: true, round: { select: { title: true, drive: { select: { title: true } } } }, scorecard: { select: { recommendation: true, ratings: true } } },
  });
  return {
    id: c.id, name: c.name, loginId: c.loginId, jobs: await jobsOf(candidateId),
    attempts: c.attempts.map((a) => ({ id: a.id, title: a.assessment.title, iq: a.iq, score: a.combinedScore, on: a.submittedAt ?? a.startedAt })),
    interviews: booked.map((b) => ({ id: b.id, round: b.round.title, drive: b.round.drive.title, recommendation: b.scorecard!.recommendation, rating: avgRating(b.scorecard!.ratings), on: b.startsAt })),
  };
}

/** Points the record at the candidate with this login ID or email; null takes the link away. */
export function setCandidate(actor: Actor, id: string, version: number, who: string | null): Promise<void> {
  return peopleWrite(async (tx) => {
    await claim(tx, id, version);
    const was = await tx.employee.findUniqueOrThrow({ where: { id }, select: { candidateId: true, userId: true } });
    if (was.candidateId && was.candidateId === was.userId) throw new Refused("This is the account they sign in with. Stop their sign-in first.");
    const equals = who?.trim().replace(/[\\%_]/g, "\\$&");
    const c = equals ? await tx.user.findFirst({ where: { role: "CANDIDATE", OR: [{ loginId: { equals, mode: "insensitive" } }, { email: { equals, mode: "insensitive" } }] }, select: { id: true } }) : null;
    if (who !== null && !c) throw new Refused("No candidate has that login ID or email.");
    if (c && (await tx.employee.findFirst({ where: { candidateId: c.id, id: { not: id } }, select: { id: true } }))) throw new Refused("That candidate is already linked to another employee.");
    await tx.employee.update({ where: { id }, data: { candidateId: c?.id ?? null }, select: { id: true } });
    await log(tx, actor, "candidate", id, { from: was.candidateId, to: c?.id ?? null });
  });
}
