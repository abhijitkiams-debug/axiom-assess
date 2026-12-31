/**
 * Where someone in a mandate stands, since when, and whether that is too long (field-hiring section 5). Never stored: it is the first thing still
 * missing. The list, the funnel, a person's page and the dashboard all ask here, so they can't disagree.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { companyZone } from "../people/access";
import type { Day } from "../people/fields";
import type { DayKind } from "../time/calendar";
import { placeDays } from "../time/place";
import { within, type Reach } from "./reach";

/** Those of this release. DONE: they accepted, the last there is until first visits are recorded. */
export const STAGES = ["SOURCING", "ROUND", "OFFER", "DONE", "OUT"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_NAME: Record<Stage, string> = { SOURCING: "Sourcing", ROUND: "In the rounds", OFFER: "Offer", DONE: "Accepted", OUT: "Out" };
export const stageName = (stage: Stage, round: string | null) => (stage === "ROUND" && round) || STAGE_NAME[stage];
/** Where somebody has to do something, with the working days it may take until Company Admin says otherwise. */
export const STAGE_DAYS = { SOURCING: 3, ROUND: 2, OFFER: 2 } as const;
export type Waits = keyof typeof STAGE_DAYS;
export type StageDays = Record<Waits, number>;
export const WAITS = Object.keys(STAGE_DAYS) as Waits[];
export const STAGE_KEY = "field.days";

export async function stageDays(db: Pick<typeof prisma, "setting"> = prisma): Promise<StageDays> {
  const saved = (await db.setting.findFirst({ where: { key: STAGE_KEY } }))?.value as Partial<StageDays> | undefined;
  return Object.fromEntries(WAITS.map((w) => [w, saved?.[w] ?? STAGE_DAYS[w]])) as StageDays;
}

/** One row for each person in a mandate: `m`, `p` and `a` may be named in `where`. `days`: what their round allows, where it has its own. */
export const staged = (zone: string, where: Prisma.Sql = Prisma.sql`true`): Prisma.Sql => Prisma.sql`
  SELECT a."id", a."name", m."id" AS "mandateId", a."openingId", s.stage, CASE WHEN s.stage = 'ROUND' THEN r."id" END AS "roundId", CASE WHEN s.stage = 'ROUND' THEN r."days" END AS days,
    (s.at AT TIME ZONE 'UTC' AT TIME ZONE ${zone})::date::text AS since
  FROM "Mandate" m JOIN "Opening" p ON p."id" = m."openingId" JOIN "Application" a ON a."openingId" = p."id" AND a."sameAsId" IS NULL
    LEFT JOIN LATERAL (SELECT f."state", COALESCE(f."endedAt", v."answeredAt", f."createdAt") AS ended, COALESCE(v."answeredAt", f."createdAt") AS answered
      FROM "Offer" f LEFT JOIN "OfferVersion" v ON v."offerId" = f."id" AND v."number" = f."live" WHERE a."userId" IS NOT NULL AND f."candidateId" = a."userId" AND f."driveId" = p."driveId" ORDER BY f."createdAt" DESC, f."id" LIMIT 1) f ON true
    LEFT JOIN LATERAL (SELECT q."id", q."days" FROM "DriveRound" q WHERE a."movedAt" IS NOT NULL AND q."driveId" = p."driveId"
      AND NOT EXISTS (SELECT 1 FROM "RoundDecision" x WHERE x."roundId" = q."id" AND x."userId" = a."userId" AND x."decision" IN ('SHORTLISTED', 'PASS')) ORDER BY q."order" LIMIT 1) r ON true
    LEFT JOIN LATERAL (SELECT max(x."decidedAt") AS at FROM "RoundDecision" x JOIN "DriveRound" q ON q."id" = x."roundId"
      WHERE a."movedAt" IS NOT NULL AND x."userId" = a."userId" AND q."driveId" = p."driveId" AND x."decision" IN ('SHORTLISTED', 'PASS')) d ON true
    CROSS JOIN LATERAL (SELECT * FROM (VALUES
      (a."withdrawnAt" IS NOT NULL, 'OUT', a."withdrawnAt"),
      (a."stoppedAt" IS NOT NULL, 'OUT', a."stoppedAt"),
      (a."movedAt" IS NULL, 'SOURCING', a."createdAt"),
      (f."state" IN ('DECLINED', 'EXPIRED', 'WITHDRAWN', 'NO_SHOW'), 'OUT', f.ended),
      (f."state" IN ('ACCEPTED', 'JOINED'), 'DONE', f.answered),
      (r."id" IS NOT NULL, 'ROUND', COALESCE(d.at, a."movedAt")),
      (true, 'OFFER', COALESCE(d.at, a."movedAt"))) t(fits, stage, at) WHERE t.fits LIMIT 1) s
  WHERE ${where}`;

/** From that day until the day it was lifted, which counts again. */
export type Hold = { from: Day; to: Day | null };

/** Working days past what the stage allows; 0 is not late. `until`: the last day of an exception for more time. Pure. */
export function lateIn({ stage, since, days, holds, limit, until, today }: { stage: Stage; since: Day; days: DayKind[]; holds: Hold[]; limit: number; until: Day | null; today: Day }): number {
  if (stage === "DONE" || stage === "OUT" || (until && today <= until)) return 0;
  const counts = (d: DayKind) => d.work > 0 && d.day > since && d.day <= today && !holds.some((h) => h.from <= d.day && (h.to === null || d.day < h.to));
  return Math.max(0, days.filter(counts).length - limit);
}

export type LatePerson = { id: string; name: string; mandateId: string; number: number; stage: Waits; round: string | null; since: Day; lateBy: number; assignee: string | null };

/** Everyone past the time of their stage, in the reader's open mandates. `where` may narrow by m, p or a. */
export async function latePeople(r: Reach, today: Day, where: Prisma.Sql = Prisma.sql`true`): Promise<LatePerson[]> {
  const [zone, limits] = await Promise.all([companyZone(), stageDays()]);
  const rows = await prisma.$queryRaw<(Omit<LatePerson, "lateBy"> & { days: number | null; place: string | null; holds: Hold[]; until: Day | null })[]>`
    SELECT s."id", s."name", s."mandateId", m."number", s.stage, q."title" AS round, s.since, s.days, p."locationId" AS place, m."holds", u."name" AS assignee,
      (SELECT max(e."until")::text FROM "FieldException" e WHERE e."applicationId" = s."id" AND e."yes" AND e."rule" = 'TIME:' || s.stage) AS until
    FROM (${staged(zone, Prisma.sql`p."state" = 'OPEN' AND a."stoppedAt" IS NULL AND a."withdrawnAt" IS NULL AND ${within(r)} AND ${where}`)}) s
      JOIN "Mandate" m ON m."id" = s."mandateId" JOIN "Opening" p ON p."id" = m."openingId" LEFT JOIN "User" u ON u."id" = m."assigneeId" LEFT JOIN "DriveRound" q ON q."id" = s."roundId"
    WHERE s.stage IN ('SOURCING', 'ROUND', 'OFFER')`;
  const first = new Map<string | null, Day>(), calendars = new Map<string | null, DayKind[]>();
  for (const x of rows) if (x.since < (first.get(x.place) ?? "9")) first.set(x.place, x.since);
  await Promise.all([...first].map(async ([place, from]) => { calendars.set(place, await placeDays(place, from, today)); }));
  const known = new Map<string, number>(); // thousands of people share a few days
  return rows.flatMap(({ days, place, holds, until, ...x }) => {
    const limit = days ?? limits[x.stage], key = `${x.mandateId} ${x.stage} ${x.since} ${limit} ${until}`;
    const lateBy = known.get(key) ?? lateIn({ stage: x.stage, since: x.since, days: calendars.get(place)!, holds, limit, until, today });
    known.set(key, lateBy);
    return lateBy ? [{ ...x, lateBy }] : [];
  }).sort((a, b) => b.lateBy - a.lateBy || a.since.localeCompare(b.since) || a.id.localeCompare(b.id));
}
