/**
 * What of the papers waits, is owed or runs out (field-hiring FR-B4, FR-B5, DESIGN-PART-B section 7). Worked out each time, never stored.
 * Everyone who isn't out: in play for a mandate, or working here from one. While papers are off, there is nothing.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { companyZone } from "../people/access";
import type { Day } from "../people/fields";
import { paperSetup, POLICE } from "./paper-list";
import { fieldOn, within, type Reach } from "./reach";
import { LAST_OFFER } from "./stage";

/** Days after the offer was accepted in which a verification may follow. */
const LATER = 7;
const EXPIRES = 30, NEAR = 7;
const inUse = async () => (await fieldOn()) && (await paperSetup()).on;

export type Person = { id: string; name: string; mandateId: string; number: number };
const PERSON = Prisma.sql`a."id", a."name", m."id" AS "mandateId", m."number"`;
/** Over `m`, `p`, `a` and their last offer `f`. */
const PEOPLE = Prisma.sql`"Mandate" m JOIN "Opening" p ON p."id" = m."openingId" JOIN "Application" a ON a."openingId" = p."id" AND a."sameAsId" IS NULL ${LAST_OFFER}`;
/** The same for those in `few`, which goes first: looked at last, it was read again for every person, a minute for 50,000. */
const of = (few: Prisma.Sql) => Prisma.sql`${few} JOIN "Application" a ON a."id" = c."applicationId" AND a."sameAsId" IS NULL JOIN "Opening" p ON p."id" = a."openingId" JOIN "Mandate" m ON m."openingId" = p."id" ${LAST_OFFER}`;
const inPlay = (today: Day) => Prisma.sql`a."withdrawnAt" IS NULL AND a."stoppedAt" IS NULL AND COALESCE(f."state", '') NOT IN ('DECLINED', 'EXPIRED', 'WITHDRAWN', 'NO_SHOW')
  AND (f."state" IS DISTINCT FROM 'JOINED' OR f."lastDay" IS NULL OR f."lastDay" >= ${today}::date)`; // the time they joined for: hired again is another mandate's
const ALL = Prisma.sql`true`;
/** It is on the list, and not switched off there. */
const ASKED = (id: Prisma.Sql) => Prisma.sql`EXISTS (SELECT 1 FROM "Setting" k, jsonb_array_elements(k."value"->'list') q WHERE k."key" = 'field.papers' AND q->>'id' = ${id} AND q->>'when' <> 'OFF')`;

/** `left`: days until it has to be there; below 0, it is late. */
export type Owed = Person & { dueOn: Day; left: number };
/** Who accepted an offer and owes a verification. HR may have given more time. */
export async function verificationsDue(r: Reach, today: Day, where = ALL): Promise<Owed[]> {
  if (!(await inUse())) return [];
  return prisma.$queryRaw<Owed[]>`
    SELECT z."id", z."name", z."mandateId", z."number", z.due::text AS "dueOn", z.due - ${today}::date AS "left" FROM (
      SELECT ${PERSON}, GREATEST((f.answered AT TIME ZONE 'UTC' AT TIME ZONE ${await companyZone()})::date + ${LATER}::int, (SELECT max(e."until") FROM "FieldException" e WHERE e."applicationId" = a."id" AND e."yes" AND e."rule" = ${`PAPER:${POLICE}`})) AS due
      FROM ${PEOPLE} WHERE ${within(r)} AND ${where} AND m."verification" AND f."state" IN ('ACCEPTED', 'JOINED') AND ${inPlay(today)} AND ${ASKED(Prisma.sql`${POLICE}`)}
        AND NOT EXISTS (SELECT 1 FROM "Paper" t WHERE t."applicationId" = a."id" AND t."askId" = ${POLICE} AND t."state" <> 'AGAIN')) z ORDER BY z.due, z."id"`;
}

/** The one that counts: the accepted one until another is accepted. */
const COUNTS = Prisma.sql`(SELECT t."applicationId", t."askId", t."name" AS paper, t."expiresOn" FROM "Paper" t WHERE t."state" = 'ACCEPTED'
  OR (t."state" = 'WAITING' AND NOT EXISTS (SELECT 1 FROM "Paper" y WHERE y."applicationId" = t."applicationId" AND y."askId" = t."askId" AND y."state" = 'ACCEPTED'))) c`;

/** `left`: days it is still valid after today; below 0, it has expired. `near`: within a week, or past. */
export type Expiring = Person & { askId: string; paper: string; expiresOn: Day; left: number; near: boolean };
export async function expiring(r: Reach, today: Day, where = ALL): Promise<Expiring[]> {
  if (!(await inUse())) return [];
  const rows = await prisma.$queryRaw<Omit<Expiring, "near">[]>`
    SELECT ${PERSON}, c."askId", regexp_replace(c.paper, '\\.[a-z]+$', '') AS paper, c."expiresOn"::text AS "expiresOn", c."expiresOn" - ${today}::date AS "left"
    FROM ${of(COUNTS)} WHERE ${within(r)} AND ${where} AND ${inPlay(today)} AND c."expiresOn" <= ${today}::date + ${EXPIRES}::int AND ${ASKED(Prisma.sql`c."askId"`)} ORDER BY c."expiresOn", a."id", c."askId"`;
  return rows.map((x) => ({ ...x, near: x.left <= NEAR }));
}

/** Which of these people may get no new cases: their verification has expired (FR-B5). */
export async function noNewCases(applicationIds: string[], today: Day): Promise<Set<string>> {
  const rows = await expiring({ mandates: "all" }, today, Prisma.sql`c."applicationId" = ANY(${applicationIds}) AND c."askId" = ${POLICE} AND c."expiresOn" < ${today}::date`);
  return new Set(rows.map((x) => x.id));
}

/** `papers`: how many HR hasn't looked at. `samePan`: the PAN they gave last is somebody else's, and no other has come since. */
export type ToCheck = Person & { papers: number; samePan: boolean; since: Day };
export async function toCheck(r: Reach, today: Day, where = ALL): Promise<ToCheck[]> {
  if (!(await inUse())) return [];
  const zone = await companyZone();
  return prisma.$queryRaw<ToCheck[]>`
    WITH w AS MATERIALIZED (SELECT t."applicationId", count(*)::int AS n, min(t."addedAt") AS at FROM "Paper" t WHERE t."state" = 'WAITING' GROUP BY 1),
      s AS MATERIALIZED (SELECT i."applicationId", max(l."createdAt") AS at FROM "FieldIdentity" i JOIN "AuditLog" l ON l."entityId" = i."applicationId" AND l."action" = 'field.pan.same'
        AND NOT EXISTS (SELECT 1 FROM "AuditLog" g WHERE g."entityId" = l."entityId" AND g."createdAt" > l."createdAt" AND (g."action" = 'field.papers.yes' OR (g."action" = 'field.paper.number' AND (g."meta"->>'pan')::boolean))) GROUP BY 1)
    SELECT ${PERSON}, COALESCE(c.n, 0) AS papers, c.same IS NOT NULL AS "samePan", (LEAST(c.at, c.same) AT TIME ZONE 'UTC' AT TIME ZONE ${zone})::date::text AS since
    FROM ${of(Prisma.sql`(SELECT "applicationId", w.n, w.at, s.at AS same FROM w FULL JOIN s USING ("applicationId")) c`)}
    WHERE ${within(r)} AND ${where} AND ${inPlay(today)} ORDER BY since, a."id"`;
}

/** Who took their yes back while an offer waits for its approver or for them, also when they accepted it since. HR decides (section 2, row 6). */
export async function takenBack(today: Day, where = ALL): Promise<(Person & { since: Day })[]> {
  if (!(await inUse())) return [];
  return prisma.$queryRaw`
    SELECT ${PERSON}, (c.at AT TIME ZONE 'UTC' AT TIME ZONE ${await companyZone()})::date::text AS since
    FROM ${of(Prisma.sql`(SELECT l."entityId" AS "applicationId", max(l."createdAt") AS at FROM "AuditLog" l WHERE l."action" = 'field.papers.back' GROUP BY 1) c`)}
    WHERE ${where} AND ${inPlay(today)} AND f."state" IN ('WAITING', 'SENT', 'ACCEPTED', 'JOINED') AND NOT EXISTS (SELECT 1 FROM "FieldIdentity" i WHERE i."applicationId" = a."id") ORDER BY c.at, a."id"`;
}
