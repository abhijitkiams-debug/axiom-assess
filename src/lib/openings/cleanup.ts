/**
 * What goes by itself (openings BR-7, BR-8, DESIGN section 7). Run hourly for each company; safe to run twice.
 * Whoever has a live offer, joined or is an employee keeps everything. Each person is checked and deleted in one step, holding the opening and their account.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { givenOtherwise } from "../drive-access";
import { dropPapers, paperSetup } from "../field/paper-list";
import type { Tx } from "../people/changes";
import { toDay, type Day } from "../people/fields";
import { dropDrafts, UNTOUCHED } from "../plan/drafts";
import { closeOpening, holdOpening } from "./openings";

/** The day a job closes by itself if nothing happens before. */
export function closesOn(o: { activeAt: Date }): Day {
  const day = new Date(o.activeAt);
  day.setUTCFullYear(day.getUTCFullYear() + 1);
  return toDay(day);
}

const OVER = Prisma.sql`('DECLINED', 'EXPIRED', 'WITHDRAWN', 'NO_SHOW')`;
/** Their day has come and nothing keeps them. While an offer that came to nothing is still kept, only what is left to strip counts. */
const due = (today: Day) => Prisma.sql`a."deleteOn" <= ${today}::date
  AND NOT EXISTS (SELECT 1 FROM "Employee" e WHERE a."userId" IN (e."userId", e."candidateId"))
  AND NOT EXISTS (SELECT 1 FROM "Offer" o WHERE o."candidateId" = a."userId" AND o."state" NOT IN ${OVER})
  AND (NOT EXISTS (SELECT 1 FROM "Offer" o WHERE o."candidateId" = a."userId")
    OR a."link" IS NOT NULL OR a."note" IS NOT NULL OR num_nonnulls(a."years", a."company", a."jobTitle", a."city", a."noticeDays", a."kind", a."profile", a."answers", a."expectedPay") > 0 OR (a."phone" IS NOT NULL AND a."email" IS NOT NULL)
    OR EXISTS (SELECT 1 FROM "ApplicationFile" f WHERE f."applicationId" = a."id"))`;

export async function purgeOpenings(today: Day): Promise<void> {
  const open = await prisma.opening.findMany({ where: { state: { in: ["OPEN", "PAUSED"] } }, select: { id: true, activeAt: true } });
  for (const { id } of open.filter((o) => closesOn(o) <= today)) await alone(id, async (tx) => {
    const o = await holdOpening(tx, id);
    if ((o.state !== "OPEN" && o.state !== "PAUSED") || closesOn(o) > today) return; // something happened since
    // The plan's own drafts, which nobody has looked at for a year, would keep those people's details for good.
    await dropDrafts(tx, null, o.driveId, (await tx.offer.findMany({ where: { driveId: o.driveId, ...UNTOUCHED }, select: { candidateId: true } })).map((x) => x.candidateId));
    await closeOpening(tx, id, today);
    await tx.auditLog.create({ data: { action: "opening.state", entity: "opening", entityId: id, meta: { from: o.state, to: "CLOSED", idle: true } } });
  });
  const rows = await prisma.$queryRaw<{ id: string; openingId: string }[]>`SELECT a."id", a."openingId" FROM "Application" a WHERE ${due(today)} ORDER BY a."deleteOn", a."id"`;
  for (const a of rows) await alone(a.id, (tx) => purgeOne(tx, a.id, a.openingId, today));
}

/**
 * Papers go before the person does (field-hiring BR-5, DESIGN-PART-B section 9): not hired, on the day fixed for the mandate; worked here, so many months
 * after the last day of whatever record they have. Also while papers are switched off.
 */
const papersDue = (today: Day, months: number | null) => Prisma.sql`(a."deleteOn" <= ${today}::date AND NOT EXISTS (SELECT 1 FROM "Offer" o WHERE o."candidateId" = a."userId" AND o."driveId" = p."driveId" AND o."state" NOT IN ${OVER}))
  OR (EXISTS (SELECT 1 FROM "Offer" o WHERE o."candidateId" = a."userId" AND o."driveId" = p."driveId" AND o."state" = 'JOINED')
    AND NOT EXISTS (SELECT 1 FROM "EmploymentPeriod" q JOIN "Employee" e ON e."id" = q."employeeId"
      WHERE (a."userId" IN (e."userId", e."candidateId") OR e."id" IN (SELECT o."employeeId" FROM "Offer" o WHERE o."candidateId" = a."userId" AND o."driveId" = p."driveId"))
        AND (q."lastDay" IS NULL OR ${months}::int IS NULL OR (q."lastDay" + make_interval(months => ${months}::int))::date > ${today}::date)))`;
export async function purgePapers(today: Day): Promise<void> {
  const { months } = await paperSetup(), rows = (db: Tx | typeof prisma, id?: string) => db.$queryRaw<{ id: string; openingId: string }[]>`
    SELECT a."id", a."openingId" FROM "FieldIdentity" i JOIN "Application" a ON a."id" = i."applicationId" JOIN "Opening" p ON p."id" = a."openingId" WHERE (${papersDue(today, months)}) AND ${id ? Prisma.sql`a."id" = ${id}` : Prisma.sql`true`}`;
  for (const a of await rows(prisma)) await alone(a.id, async (tx) => {
    await holdOpening(tx, a.openingId);
    if ((await rows(tx, a.id)).length) await dropPapers(tx, a.id);
  });
}

/** One that fails is tried again in an hour, and doesn't stop the rest. */
const alone = (id: string, work: (tx: Tx) => Promise<void>) => prisma.$transaction(work).catch((e) => console.error(`[retention] opening clean-up failed for ${id}`, e));

async function purgeOne(tx: Tx, id: string, openingId: string, today: Day) {
  const { driveId } = await holdOpening(tx, openingId);
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = (SELECT "userId" FROM "Application" WHERE "id" = ${id}) FOR UPDATE`; // an offer made now waits, and then finds nobody
  const [a] = await tx.$queryRaw<{ userId: string | null; accountMade: boolean; movedAt: Date | null }[]>`SELECT a."userId", a."accountMade", a."movedAt" FROM "Application" a WHERE a."id" = ${id} AND ${due(today)}`;
  if (!a) return;
  const { userId } = a;
  const log = (meta: Prisma.InputJsonObject) => tx.auditLog.create({ data: { action: "application.purge", entity: "application", entityId: id, meta: { openingId, ...meta } } });

  if (userId && (await tx.offer.count({ where: { candidateId: userId } }))) {
    // The offer is kept for its own time, and it needs the account. This row stays to say the account goes with it.
    await tx.applicationFile.deleteMany({ where: { applicationId: id } });
    await tx.interviewProof.deleteMany({ where: { booking: { studentId: userId, round: { driveId } } } });
    await tx.$executeRaw`UPDATE "Application" SET "link" = NULL, "note" = NULL, "years" = NULL, "company" = NULL, "jobTitle" = NULL, "city" = NULL, "noticeDays" = NULL, "kind" = NULL, "profile" = NULL, "answers" = NULL, "expectedPay" = NULL, "phone" = CASE WHEN "email" IS NULL THEN "phone" END WHERE "id" = ${id}`;
    await log({ offerKept: true });
    return;
  }
  await tx.application.delete({ where: { id }, select: { id: true } });
  const account = !!userId && a.accountMade && (await deleteAccount(tx, userId, driveId));
  await log({ account });
  if (!userId || account) return;

  // The account stays, so what it did for this job goes; otherwise a student's college would now see it.
  await tx.$executeRaw`
    DELETE FROM "Attempt" t USING "User" u WHERE u."id" = ${userId} AND t."candidateId" = u."id" AND t."startedAt" >= ${a.movedAt}
      AND t."assessmentId" IN (SELECT r."assessmentId" FROM "DriveRound" r WHERE r."driveId" = ${driveId})
      AND NOT EXISTS (SELECT 1 FROM "Application" x JOIN "Opening" p ON p."id" = x."openingId" JOIN "DriveRound" r ON r."driveId" = p."driveId" WHERE x."userId" = u."id" AND r."assessmentId" = t."assessmentId")
      AND NOT ${givenOtherwise}`;
  await tx.interviewBooking.deleteMany({ where: { studentId: userId, round: { driveId } } });
  await tx.roundDecision.deleteMany({ where: { userId, round: { driveId } } });
  if (a.accountMade) {
    const next = await tx.application.findFirst({ where: { userId }, select: { id: true }, orderBy: { createdAt: "asc" } });
    if (next) await tx.application.update({ where: { id: next.id }, data: { accountMade: true }, select: { id: true } }); // it goes with that one instead
  }
}

/** With its tests, decisions and interviews; only if nothing but this job ever used it. */
async function deleteAccount(tx: Tx, id: string, driveId: string): Promise<boolean> {
  const { count } = await tx.user.deleteMany({
    where: {
      id, role: "CANDIDATE", collegeId: null, employee: null, hiredAs: { none: {} }, offers: { none: {} }, applications: { none: {} }, namedOn: { none: {} },
      attempts: { none: { assessment: { driveRounds: { none: { driveId } } } } }, roundDecisions: { none: { round: { driveId: { not: driveId } } } },
    },
  });
  if (count) await tx.emailLog.deleteMany({ where: { userId: id } });
  return count > 0;
}
