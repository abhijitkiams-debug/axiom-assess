/** The rules of a mandate that HR may except someone from, and whether one is excepted today (FR-A11, AC-5). Nothing is switched off: each rule asks here. */
import { Prisma, type FieldDetail } from "@prisma/client";
import { prisma } from "../db";
import type { Tx } from "../people/changes";
import { toDay, type Day } from "../people/fields";
import { listed, missing, type Details } from "./details";
import { required } from "./lists";

type Db = Tx | typeof prisma;

/** What of someone is excepted on this day, their last day included: "TIME:<stage>", "FIELD:<detail>" or "PICTURE:<round>". */
export async function excepted(applicationId: string, today: Day, db: Db = prisma): Promise<Set<string>> {
  const rows = await db.fieldException.findMany({ where: { applicationId, yes: true, until: { gte: new Date(today) } }, select: { rule: true } });
  return new Set(rows.map((r) => r.rule));
}

/** Someone's details as they are saved. */
export const detailsOf = ({ name, phone, email, detail: d }: { name: string; phone: string | null; email: string | null; detail: FieldDetail | null }): Details => ({
  name, phone, email, stateId: d?.stateId ?? null, city: d?.city ?? null, birthDate: d?.birthDate ? toDay(d.birthDate) : null, education: d?.education ?? null, dra: d?.dra ?? null, draNumber: d?.draNumber ?? null,
  monthsAll: d?.monthsAll ?? null, monthsCollections: d?.monthsCollections ?? null, lastOrg: d?.lastOrg ?? null, lastOrgType: d?.lastOrgType ?? null, experience: d?.experience ?? null, hasSalary: !!d?.salary,
});
/** What someone still needs before round 1, whoever moves them in (FR-A6). Empty when nothing. */
export async function lacking(tx: Tx, applicationId: string, today: Day): Promise<string> {
  const a = await tx.application.findUniqueOrThrow({ where: { id: applicationId }, include: { detail: true } });
  return listed(missing(detailsOf(a), await required(tx), await excepted(applicationId, today, tx)));
}

/** Of these people, who can't pass this round of a mandate yet: it asks for a picture, and there is none since their interview began (FR-A8). */
export async function withoutPicture(tx: Tx, openingId: string, roundId: string, userIds: string[], today: Day): Promise<string[]> {
  const rows = await tx.$queryRaw<{ name: string }[]>`
    SELECT a."name" FROM "Application" a JOIN "DriveRound" r ON r."id" = ${roundId} AND r."proof" WHERE a."openingId" = ${openingId} AND a."userId" IN (${Prisma.join(userIds.length ? userIds : [""])}) AND a."withdrawnAt" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "InterviewBooking" b JOIN "InterviewProof" f ON f."bookingId" = b."id" WHERE b."roundId" = r."id" AND b."studentId" = a."userId" AND b."status" <> 'CANCELLED' AND f."createdAt" >= b."startsAt")
      AND NOT EXISTS (SELECT 1 FROM "RoundDecision" d WHERE d."roundId" = r."id" AND d."userId" = a."userId" AND d."decision" = 'PASS')
      AND NOT EXISTS (SELECT 1 FROM "FieldException" e WHERE e."applicationId" = a."id" AND e."yes" AND e."rule" = 'PICTURE:' || r."id" AND e."until" >= ${today}::date) ORDER BY a."name"`;
  return rows.map((r) => r.name);
}
