/**
 * The end of a mandate (field-hiring FR-A13, BR-1): a first visit fills a place, and whoever backs out can be replaced, which opens it again.
 * HR writes here, about people whose offers they may see, never about themself or someone they referred. Reading goes through reach.ts.
 */
import { Prisma } from "@prisma/client";
import { isHiringAdmin, isId } from "../access";
import { prisma } from "../db";
import { findOffer, offerWhere } from "../offers/access";
import { allFilled, holdOpening, openAgain, placesFilled } from "../openings/openings";
import { notYours } from "../openings/referrals";
import { companyZone, viewerFor, type Viewer } from "../people/access";
import { peopleWrite, Refused, type Tx } from "../people/changes";
import { isDay, showDay, type Day } from "../people/fields";
import { VISITED } from "../plan/inround";
import { reachOf, within, type Reach, type Reader } from "./reach";
import { LAST_OFFER } from "./stage";

/** Leaving on a day before this one is backing out; the day they joined is the first. */
const STAY = 30;
const NOT_FOUND = "Person not found. Reload the page.", REPLACED = "Their place was opened again, so this can't change.";

type Db = Pick<typeof prisma, "$queryRaw">;
type LastOffer = { mandateId: string; openingId: string; offerId: string; state: string; joinedOn: Day | null; lastDay: Day | null; visited: Day | null; caseNumber: string | null; replaced: boolean };
/** Their last offer in the mandate, for HR who may see it; null to anyone else. */
async function lastOffer(v: Viewer, applicationId: string, db: Db = prisma): Promise<LastOffer | null> {
  const [a] = isId(applicationId) ? await db.$queryRaw<LastOffer[]>`
    SELECT m."id" AS "mandateId", m."openingId", f."id" AS "offerId", f."state", f."joinedOn"::text AS "joinedOn", f."lastDay"::text AS "lastDay", f.visited::text AS visited, i."caseNumber", f.replaced IS NOT NULL AS replaced
    FROM "Application" a JOIN "Opening" p ON p."id" = a."openingId" JOIN "Mandate" m ON m."openingId" = p."id" ${LAST_OFFER} LEFT JOIN "FirstVisit" i ON i."offerId" = f."id" WHERE a."id" = ${applicationId} AND f."id" IS NOT NULL` : [];
  return a && (await findOffer(v, a.offerId)) ? a : null;
}
async function theirs(v: Viewer, applicationId: string, tx: Tx): Promise<LastOffer> {
  const a = await lastOffer(v, applicationId, tx);
  if (!a) throw new Refused(NOT_FOUND);
  await notYours(v.userId, { applications: [applicationId] }, tx);
  return a;
}
const log = (tx: Tx, v: Viewer, action: string, mandateId: string, meta: Prisma.InputJsonObject) =>
  tx.auditLog.create({ data: { actorId: v.userId, action: `mandate.${action}`, entity: "mandate", entityId: mandateId, meta } });

/** The first visit or call they made. Saved again, it is corrected. */
export const recordVisit = (v: Viewer, applicationId: string, x: { on: Day; caseNumber: string }): Promise<void> => peopleWrite(async (tx) => {
  const a = await theirs(v, applicationId, tx), caseNumber = x.caseNumber.trim();
  if (a.replaced) throw new Refused(REPLACED);
  if (a.state !== "JOINED" || !a.joinedOn) throw new Refused("They haven't joined yet. Mark them as joined first.");
  if (!isDay(x.on)) throw new Refused("Enter the day of the visit as a real date.");
  if (x.on > v.today) throw new Refused("The first visit can't be in the future.");
  if (x.on < a.joinedOn) throw new Refused(`They joined on ${showDay(a.joinedOn)}. The first visit can't be before that.`);
  if (a.lastDay && x.on > a.lastDay) throw new Refused(`Their last day is ${showDay(a.lastDay)}. The first visit can't be after that.`);
  if (!caseNumber || caseNumber.length > 60) throw new Refused("Enter the case number, in up to 60 characters.");
  const o = await holdOpening(tx, a.openingId);
  if (!a.visited && o.state === "CLOSED" && !allFilled(o)) throw new Refused("This mandate is cancelled, so it takes no first visit.");
  const data = { on: new Date(x.on), caseNumber, recordedById: v.userId, recordedAt: new Date() };
  await tx.firstVisit.upsert({ where: { offerId: a.offerId }, create: { offerId: a.offerId, mandateId: a.mandateId, ...data }, update: data });
  await log(tx, v, "visit", a.mandateId, { applicationId, from: a.visited, to: x.on });
});

/** Recorded by mistake. A mandate that was closed as filled, and no longer is, opens again: nobody cancelled it. */
export const removeVisit = (v: Viewer, applicationId: string): Promise<void> => peopleWrite(async (tx) => {
  const a = await theirs(v, applicationId, tx);
  if (a.replaced) throw new Refused(REPLACED);
  if (!a.visited) throw new Refused("No first visit is recorded. Reload the page.");
  const o = await holdOpening(tx, a.openingId);
  await tx.firstVisit.delete({ where: { offerId: a.offerId } });
  if (o.state === "CLOSED" && placesFilled(o) === o.places) await openAgain(tx, a.openingId, v.today);
  await log(tx, v, "visit", a.mandateId, { applicationId, from: a.visited, to: null });
});

export const LEFT_HOW = { WITHDRAWN: "Offer withdrawn after a yes", NO_SHOW: "Did not join", JOINED: "Left" } as const;
export type Gone = {
  id: string; name: string; mandateId: string; number: number; lender: string; city: string; assignee: string | null; broughtBy: string | null; how: keyof typeof LEFT_HOW; leftOn: Day;
  /** The day of their job they left on, for those who joined. */ day: number | null; visitedOn: Day | null; replacedOn: Day | null;
  /** What HR wrote, for HR who may see their offer. */ why: string | null; mayReplace: boolean;
};
/** `seen`: whether the reader may see their offer. `room`: their place can be opened again, as `replace` asks under its lock. */
async function gone(r: Reach, v: Viewer | null, today: Day, where: Prisma.Sql, db: Db = prisma) {
  const zone = await companyZone(), on = (at: Prisma.Sql) => Prisma.sql`(${at} AT TIME ZONE 'UTC' AT TIME ZONE ${zone})::date::text`;
  return db.$queryRaw<(Omit<Gone, "mayReplace"> & { seen: boolean; room: boolean })[]>`
    SELECT * FROM (SELECT a."id", a."name", m."id" AS "mandateId", m."number", l."name" AS lender, c."name" AS city, u."name" AS assignee, COALESCE(g."name", b."name") AS "broughtBy", f."state" AS how,
      CASE WHEN f."state" = 'JOINED' THEN f."lastDay"::text ELSE ${on(Prisma.sql`f.ended`)} END AS "leftOn", CASE WHEN f."state" = 'JOINED' THEN f."lastDay" - f."joinedOn" + 1 END AS day,
      f.visited::text AS "visitedOn", ${on(Prisma.sql`f.replaced`)} AS "replacedOn", CASE WHEN f."state" = 'JOINED' THEN w."reason" ELSE f."endReason" END AS why, ${v ? offerWhere(v) : Prisma.sql`false`} AS seen,
      (p."state" <> 'CLOSED' OR ${VISITED} >= p."places") AND ${VISITED} - (f.visited IS NOT NULL)::int < p."places" AS room
    FROM "Mandate" m JOIN "Opening" p ON p."id" = m."openingId" JOIN "Application" a ON a."openingId" = p."id" AND a."sameAsId" IS NULL ${LAST_OFFER}
      JOIN "Offer" o ON o."id" = f."id" JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live"
      JOIN "FieldItem" l ON l."id" = m."lenderId" JOIN "FieldItem" c ON c."id" = m."cityId" LEFT JOIN "User" u ON u."id" = m."assigneeId" LEFT JOIN "EmploymentPeriod" w ON w."id" = f."periodId"
      LEFT JOIN "FieldDetail" d ON d."applicationId" = a."id" LEFT JOIN "User" b ON b."id" = d."broughtById" LEFT JOIN "FieldItem" g ON g."id" = d."agencyId"
    WHERE ${within(r)} AND ${where} AND EXISTS (SELECT 1 FROM "OfferVersion" y WHERE y."offerId" = o."id" AND y."answer" IN ('ACCEPTED', 'PAPER')) -- a later version doesn't undo a yes
      AND (f."state" IN ('WITHDRAWN', 'NO_SHOW') OR (f."state" = 'JOINED' AND f."lastDay" < ${today}::date AND (f.visited IS NULL OR f."lastDay" - f."joinedOn" + 1 < ${STAY})))) x
    ORDER BY x."replacedOn" IS NOT NULL, x."leftOn" DESC, x."id"`;
}
/** Everyone who said yes and left before 30 days, or before their first visit, in the reader's mandates; those not replaced yet first. */
export async function backedOut(u: Reader, today: Day, where: Prisma.Sql = Prisma.sql`true`): Promise<Gone[]> {
  const r = await reachOf(u);
  if (!r) return [];
  const v = isHiringAdmin(u) ? await viewerFor({ ...u, email: null }, today) : null;
  return (await gone(r, v, today, where)).map(({ seen, room, why, ...g }) => ({ ...g, why: seen ? why : null, mayReplace: seen && room && !g.replacedOn }));
}
const oneGone = async (v: Viewer, applicationId: string, db: Db = prisma) => (await gone({ mandates: "all" }, v, v.today, Prisma.sql`a."id" = ${applicationId}`, db)).at(0);

/** Opens their place again. It counts as replaced, never as a new request. */
export const replace = (v: Viewer, applicationId: string): Promise<void> => peopleWrite(async (tx) => {
  const a = await theirs(v, applicationId, tx);
  if (a.replaced) throw new Refused("Their place was opened again already. Reload the page.");
  if (!(await oneGone(v, applicationId, tx))) throw new Refused("They haven't backed out: they are still here, or stayed 30 days.");
  const o = await holdOpening(tx, a.openingId);
  if (o.state === "CLOSED" && !allFilled(o)) throw new Refused("This mandate is cancelled, so its places can't be opened again.");
  if (placesFilled(o) - (a.visited ? 1 : 0) >= o.places) throw new Refused("Every place is filled by someone else, so there is none to open again.");
  await tx.replacement.create({ data: { mandateId: a.mandateId, offerId: a.offerId, byId: v.userId } });
  if (o.state === "CLOSED") await openAgain(tx, a.openingId, v.today);
  await log(tx, v, "replace", a.mandateId, { applicationId, offerId: a.offerId });
});

/** What HR sees and may do about one person's end; null where there is no offer yet, or it isn't theirs to see. */
export async function endOf(v: Viewer, applicationId: string) {
  const a = await lastOffer(v, applicationId);
  return a && { ...a, mayReplace: !a.replaced && ((await oneGone(v, applicationId))?.room ?? false) };
}
