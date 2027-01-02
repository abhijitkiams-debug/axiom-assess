import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { openRoundTests, type Decision } from "@/lib/drives";
import { openingsIn, type Sight } from "@/lib/sight";

/**
 * Who is in round 1 of a drive (ADR-009): its colleges' students with its role; for an opening, those HR moved in who haven't withdrawn.
 * The one place that says so, asked from either side; the two must always mean the same.
 */
export type Entry = { roleId: string; colleges: { collegeId: string }[]; opening: { id: string } | null };
export const inRound1Where = (d: Entry): Prisma.UserWhereInput => d.opening
  ? { applications: { some: { openingId: d.opening.id, withdrawnAt: null } } } // only moving in puts an account on an application
  : { collegeId: { in: d.colleges.map((c) => c.collegeId) }, jobRoles: { some: { roleId: d.roleId } } };
/** The same for a campus drive "Drive" d, of the person with this id. */
export const inCampusRound1 = (userId: Prisma.Sql) => Prisma.sql`EXISTS (SELECT 1 FROM "User" cu JOIN "DriveCollege" cc ON cc."collegeId" = cu."collegeId" AND cc."driveId" = d."id"
  JOIN "StudentJobRole" cj ON cj."userId" = cu."id" AND cj."roleId" = d."roleId" WHERE cu."id" = ${userId})`;
export const drivesOpenTo =(u: { id: string; collegeId: string | null }): Prisma.DriveWhereInput => ({
  OR: [
    { opening: { applications: { some: { userId: u.id, withdrawnAt: null } } } },
    ...(u.collegeId ? [{ opening: null, colleges: { some: { collegeId: u.collegeId } }, role: { students: { some: { userId: u.id } } } }] : []),
  ],
});
/** Their decisions stay when someone withdraws from an opening, but no longer open anything. */
export const notWithdrawn = (userId: string): Prisma.DriveWhereInput => ({ NOT: { opening: { applications: { some: { userId, withdrawnAt: { not: null } } } } } });

/** Attempt t of User u is on a test they were also given by name, by their college or in a campus drive. */
export const givenOtherwise = Prisma.sql`(
  EXISTS (SELECT 1 FROM "AssessmentCandidate" n WHERE n."userId" = u."id" AND n."assessmentId" = t."assessmentId")
  OR EXISTS (SELECT 1 FROM "AssessmentAssignment" g WHERE g."assessmentId" = t."assessmentId" AND g."collegeId" = u."collegeId"
    AND lower(g."department") IN ('', lower(trim(u."department"))) AND lower(g."batch") IN ('', lower(trim(u."batch"))))
  OR EXISTS (SELECT 1 FROM "DriveRound" r JOIN "Drive" d ON d."id" = r."driveId" JOIN "DriveCollege" c ON c."driveId" = d."id" AND c."collegeId" = u."collegeId"
    WHERE r."assessmentId" = t."assessmentId" AND ((r."order" = 1 AND EXISTS (SELECT 1 FROM "StudentJobRole" j WHERE j."userId" = u."id" AND j."roleId" = d."roleId"))
      OR EXISTS (SELECT 1 FROM "RoundDecision" x JOIN "DriveRound" b ON b."id" = x."roundId" WHERE x."userId" = u."id" AND b."driveId" = d."id"))))`;

/**
 * Which attempts somebody may see. Of a college's student: all but those made only because the student applied for a job here
 * (openings, DESIGN section 3). A test their college also gave them, or a campus drive did, stays. And those made for an opening they reach. HR sees everything.
 */
export async function attemptsIn(s: Sight): Promise<Prisma.AttemptWhereInput> {
  if (!s || (!s.organisations && !s.openings)) return {};
  const hidden = s.organisations?.length === 0 ? [] : await prisma.$queryRaw<{ id: string }[]>`
    SELECT t."id" FROM "Attempt" t JOIN "User" u ON u."id" = t."candidateId"
    WHERE ${s.organisations ? Prisma.sql`u."collegeId" = ANY(${s.organisations})` : Prisma.sql`u."collegeId" IS NOT NULL`}
      AND EXISTS (SELECT 1 FROM "Application" a JOIN "Opening" p ON p."id" = a."openingId" JOIN "DriveRound" r ON r."driveId" = p."driveId" WHERE a."userId" = u."id" AND r."assessmentId" = t."assessmentId" AND a."movedAt" <= t."startedAt")
      AND NOT ${givenOtherwise}`;
  const ofPeople = { candidate: { collegeId: s.organisations ? { in: s.organisations } : { not: null } }, id: { notIn: hidden.map((h) => h.id) } };
  if (s.openings?.length === 0) return ofPeople;
  // All their openings in one condition, as one for each is slow. Without those whose test belongs to another opening than the one they applied for.
  const opening = openingsIn(s), theirs = s.openings ? Prisma.sql`p."id" = ANY(${s.openings})` : Prisma.sql`NOT EXISTS (SELECT 1 FROM "Mandate" m WHERE m."openingId" = p."id")`;
  const elsewhere = await prisma.$queryRaw<{ id: string }[]>`
    WITH given AS (SELECT p."id", r."assessmentId" FROM "Opening" p JOIN "DriveRound" r ON r."driveId" = p."driveId" WHERE r."assessmentId" IS NOT NULL AND ${theirs})
    SELECT t."id" FROM "Attempt" t WHERE t."assessmentId" IN (SELECT "assessmentId" FROM given)
      AND EXISTS (SELECT 1 FROM "Application" a JOIN "Opening" p ON p."id" = a."openingId" WHERE a."userId" = t."candidateId" AND ${theirs})
      AND NOT EXISTS (SELECT 1 FROM "Application" a JOIN given g ON g."id" = a."openingId" WHERE a."userId" = t."candidateId" AND g."assessmentId" = t."assessmentId")`;
  return { OR: [
    ofPeople,
    { candidate: { applications: { some: { opening } } }, assessment: { driveRounds: { some: { drive: { opening } } } }, id: { notIn: elsewhere.map((e) => e.id) } },
  ] };
}

/** An attempt they may act on (monitor, proctoring review); null when it is out of their sight. */
export const attemptInSight = async (s: Sight, id: string) => prisma.attempt.findFirst({ where: { AND: [{ id }, await attemptsIn(s)] } });

/** hiring-drives AC-2.1: test ids a student may open through running drives (on top of the normal assignment rules). */
export async function driveTestsFor(u: { id: string; collegeId: string | null }): Promise<string[]> {
  const select = { id: true, rounds: { select: { id: true, order: true, kind: true, assessmentId: true, decisions: { where: { userId: u.id }, select: { decision: true } } } } } satisfies Prisma.DriveSelect;
  const [open, decided] = await Promise.all([
    prisma.drive.findMany({ where: { status: "RUNNING", ...drivesOpenTo(u) }, select }),
    prisma.drive.findMany({ where: { status: "RUNNING", rounds: { some: { decisions: { some: { userId: u.id } } } }, ...notWithdrawn(u.id) }, select }),
  ]);
  const inRound1 = new Set(open.map((d) => d.id));
  const ids = new Set<string>();
  for (const d of [...open, ...decided]) {
    const mine = new Map(d.rounds.filter((r) => r.decisions[0]).map((r) => [r.id, r.decisions[0].decision as Decision]));
    for (const id of openRoundTests(d.rounds, inRound1.has(d.id), mine)) ids.add(id);
  }
  return [...ids];
}

/** Round 2+ tests are drive-only: they may not carry college assignments (owner decision, spec §6a). */
export async function isLaterRoundTest(assessmentId: string): Promise<boolean> {
  return (await prisma.driveRound.count({ where: { assessmentId, order: { gt: 1 } } })) > 0;
}

/** retest FR-002: students who reach this test through a running drive (round 1 by college + role, round n by a SHORTLISTED/PASS in round n-1). */
export async function driveStudentWhere(assessmentId: string) {
  const rounds = await prisma.driveRound.findMany({
    where: { assessmentId, drive: { status: "RUNNING" } },
    select: { order: true, drive: { select: ENTRY } },
  });
  return rounds.map(inRoundWhere);
}

export const ENTRY = { roleId: true, colleges: { select: { collegeId: true } }, opening: { select: { id: true } }, rounds: { select: { id: true, order: true } } } as const;
/** Who is in this round: round 1 by the rule above; round n by moving on from round n-1. */
export function inRoundWhere(r: { order: number; drive: Entry & { rounds: { id: string; order: number }[] } }): Prisma.UserWhereInput {
  if (r.order === 1) return inRound1Where(r.drive);
  const prev = r.drive.rounds.find((x) => x.order === r.order - 1);
  return {
    roundDecisions: { some: { roundId: prev?.id ?? "__none__", decision: { in: ["SHORTLISTED", "PASS"] } } },
    ...(r.drive.opening && inRound1Where(r.drive)),
  };
}
