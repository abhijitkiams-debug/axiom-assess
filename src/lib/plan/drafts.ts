/**
 * From the last round to a draft offer (hiring-plan, DESIGN section 3). The plan writes down what is known. HR adds the rest, and someone else approves.
 * Until HR has touched it, such a draft ties nobody's hands: it goes when the person is moved back, turned down or withdraws.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { papersMissing } from "../field/paper-list";
import { LIVE } from "../offers/terms";
import { holdOpening } from "../openings/openings";
import type { Actor, Tx } from "../people/changes";
import type { EmploymentType } from "../people/fields";

/** Selected in a job on the plan, with no offer from it yet. `may`: nothing is in the way of a draft. */
export type Selected = { userId: string; openingId: string; driveId: string; may: boolean };
const selected = (today: string, which: Prisma.Sql) => Prisma.sql`SELECT y."userId", p."id" AS "openingId", d."id" AS "driveId",
    u."active" AND e."id" IS NOT NULL AND l."id" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "Offer" o WHERE o."candidateId" = u."id" AND o."state" = ANY(${LIVE}))
    AND NOT EXISTS (SELECT 1 FROM "Employee" w JOIN "EmploymentPeriod" m ON m."employeeId" = w."id" AND (m."lastDay" IS NULL OR m."lastDay" >= ${today}::date)
      WHERE w."userId" = u."id" OR w."candidateId" = u."id" OR EXISTS (SELECT 1 FROM "Offer" o WHERE o."employeeId" = w."id" AND o."candidateId" = u."id"))
    AND (SELECT count(*) FROM "Offer" o WHERE o."driveId" = d."id" AND NOT EXISTS (SELECT 1 FROM "Replacement" g WHERE g."offerId" = o."id") AND (o."state" = 'JOINED' OR (o."state" = ANY(${LIVE}) AND NOT (o."state" = 'SENT' AND o."answerBy" < ${today}::date)))) < p."places" AS may
  FROM "Opening" p JOIN "Drive" d ON d."id" = p."driveId" JOIN "Application" y ON y."openingId" = p."id" JOIN "User" u ON u."id" = y."userId"
    LEFT JOIN "OrgItem" e ON e."id" = p."entityId" AND e."retiredOn" IS NULL LEFT JOIN "OrgItem" l ON l."id" = p."locationId" AND l."retiredOn" IS NULL
  WHERE ${which} AND p."state" <> 'CLOSED' AND d."movesPausedAt" IS NULL AND EXISTS (SELECT 1 FROM "DriveRound" r WHERE r."driveId" = d."id" AND r."moves" = 'PLAN')
    AND y."withdrawnAt" IS NULL AND y."stoppedAt" IS NULL AND y."movesPausedAt" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "DriveRound" r WHERE r."driveId" = d."id" AND NOT EXISTS (SELECT 1 FROM "RoundDecision" x WHERE x."roundId" = r."id" AND x."userId" = u."id" AND x."decision" IN ('SHORTLISTED', 'PASS')))
    AND NOT EXISTS (SELECT 1 FROM "Offer" o WHERE o."driveId" = d."id" AND o."candidateId" = u."id")
    AND NOT EXISTS (SELECT 1 FROM "Mandate" m, "Application" a WHERE m."openingId" = p."id" AND a."id" = y."id" AND ${papersMissing(Prisma.sql`${today}::date`)})
  ORDER BY y."createdAt", y."id"`;
export const withoutOffer = (today: string) => prisma.$queryRaw<Selected[]>(selected(today, Prisma.sql`TRUE`));

/** Asks again with the opening held, so that there are never more drafts than places. */
export async function draftOffer(tx: Tx, actor: Actor, { userId, openingId, driveId }: Selected): Promise<boolean> {
  const o = await holdOpening(tx, openingId);
  const [still] = await tx.$queryRaw<Selected[]>(selected(actor.today, Prisma.sql`p."id" = ${openingId} AND y."userId" = ${userId}`));
  if (!still?.may) return false;
  const id = randomUUID();
  // HR's press for an offer doesn't hold the opening, so theirs may be there by now: then it stands.
  if (!(await tx.offer.createMany({ data: { id, candidateId: userId, driveId }, skipDuplicates: true })).count) return false;
  const { name } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
  const departmentId = o.departmentId && (await tx.orgItem.findFirst({ where: { id: o.departmentId, retiredOn: null }, select: { id: true } }))?.id;
  await tx.offerVersion.create({ data: { offerId: id, number: 1, name, title: o.drive.title, entityId: o.entityId!, locationId: o.locationId!, departmentId, employmentType: (o.employmentType ?? "PERMANENT") as EmploymentType, editorIds: [] }, select: { id: true } });
  await tx.auditLog.create({ data: { actorId: actor.id, action: "offer.create", entity: "offer", entityId: id, meta: { version: 1, of: userId } } });
  return true;
}

/** A draft of the plan's that HR hasn't saved. Every save of theirs moves the revision. */
export const UNTOUCHED = { state: "DRAFT", revision: 1, versions: { some: { editorIds: { isEmpty: true } } } } satisfies Prisma.OfferWhereInput;

/** Removes untouched drafts from this job. Returns who still has an offer under way or joined on one, so whose result stays. */
export async function dropDrafts(tx: Tx, actorId: string | null, driveId: string, userIds: string[]): Promise<Set<string>> {
  // In one statement, so a save at the same moment is seen: whoever comes second finds the other's revision, or no draft.
  // Ended before it is deleted, because the database keeps any offer under way (offer_keep_live).
  const gone = await tx.$queryRaw<{ id: string; candidateId: string }[]>`UPDATE "Offer" o SET "state" = 'WITHDRAWN', "endedAt" = now(), "revision" = 2 WHERE o."driveId" = ${driveId} AND o."candidateId" = ANY(${userIds}) AND o."state" = 'DRAFT' AND o."revision" = 1
    AND EXISTS (SELECT 1 FROM "OfferVersion" v WHERE v."offerId" = o."id" AND cardinality(v."editorIds") = 0) RETURNING o."id", o."candidateId"`;
  await tx.offer.deleteMany({ where: { id: { in: gone.map((o) => o.id) } } });
  await tx.auditLog.createMany({ data: gone.map((o) => ({ actorId, action: "offer.remove", entity: "offer", entityId: o.id, meta: { of: o.candidateId } })) });
  return new Set((await tx.offer.findMany({ where: { driveId, candidateId: { in: userIds }, state: { in: [...LIVE, "JOINED"] } }, select: { candidateId: true } })).map((o) => o.candidateId));
}
