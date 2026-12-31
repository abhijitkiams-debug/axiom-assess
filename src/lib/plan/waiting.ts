/**
 * Who waits for HR in the rounds, each once, and why (hiring-plan FR-A5, FR-B10): the people the plan leaves alone. Whoever hasn't been moved into round 1
 * is on the dashboard's line of applicants to answer.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import type { RoundKind } from "../drives";
import type { BookingStatus, Recommendation } from "../interviews";
import type { Day } from "../people/fields";
import { withoutOffer } from "./drafts";
import { going, NO_ROOM, ROOM, ROUNDS, standing } from "./inround";
import { interviewSays, verdict } from "./rules";
import { byReferrer, heldBack, PROVEN, SAT, satOf, type SatRow } from "./run";

export const WHY = {
  below: "below the mark", warning: "a warning to look at", ended: "the test ended without a result", changed: "a result changed",
  test: "a finished test to decide", interview: "an interview to decide", picture: "the interview’s picture is missing",
  SILENT: "no answer about an interview time", CHANGES: "no interview time suited them", GONE: "the interviewer isn’t available any more", MISSED: "didn’t come to the interview", cancelled: "the interview was cancelled", link: "the interview has no link yet", offer: "no draft offer could be made", draft: "a draft offer to finish",
} as const;
type Person = { id: string; name: string; job: string; round: string; place: string | null; since: Date; href: string };
/** `allowed`: they are past nothing yet; the caller, who has the working days of the place, says whether more than these have gone by. */
export type Waiting = Person & ({ why: keyof typeof WHY } | { allowed: number });
export type Filled = { id: string; title: string; place: string | null; since: Date };

type InRound = Partial<SatRow> & { roundId: string; userId: string; driveId: string; openingId: string | null; applicationId: string | null; name: string; job: string; round: string; place: string | null; kind: RoundKind; mark: number | null; days: number | null; plan: boolean; onPlan: boolean; authorId: string | null; entered: Date | null; satAt: Date | null; scoredAt: Date | null; recommendation: Recommendation | null; ratings: Record<string, number> | null; proven: boolean;
  booking: BookingStatus | null; gone: "AGAIN" | "SILENT" | "CHANGES" | "GONE" | "MISSED" | null; askedAt: Date | null; linkless: boolean };

/** `where` narrows by the job's place, on table p. */
export async function waitingInRounds(today: Day, where: Prisma.Sql): Promise<{ people: Waiting[]; filled: Filled[] }> {
  const ON_PLAN = Prisma.sql`EXISTS (SELECT 1 FROM "DriveRound" z WHERE z."driveId" = r."driveId" AND (z."moves" = 'PLAN' OR z."days" IS NOT NULL))`;
  const who = Prisma.sql`w."userId"`;
  const [rows, offers, drafted, filled] = await Promise.all([
    prisma.$queryRaw<InRound[]>`
      WITH w AS (
        SELECT r."id" AS "roundId", y."userId", y."id" AS "applicationId", y."movedAt" AS entered FROM "DriveRound" r JOIN "Opening" p ON p."driveId" = r."driveId"
          JOIN "Application" y ON y."openingId" = p."id" AND y."userId" IS NOT NULL AND y."movedAt" IS NOT NULL AND y."stoppedAt" IS NULL AND y."withdrawnAt" IS NULL AND y."sameAsId" IS NULL WHERE ${ON_PLAN}
        UNION SELECT r."id", x."userId", NULL, NULL FROM "DriveRound" r JOIN "DriveRound" q ON q."driveId" = r."driveId" AND q."order" < r."order" JOIN "RoundDecision" x ON x."roundId" = q."id"
          WHERE ${ON_PLAN} AND NOT EXISTS (SELECT 1 FROM "Opening" p WHERE p."driveId" = r."driveId")
        UNION SELECT r."id", t."candidateId", NULL, NULL FROM "DriveRound" r JOIN "Attempt" t ON t."assessmentId" = r."assessmentId" WHERE ${ON_PLAN} AND NOT EXISTS (SELECT 1 FROM "Opening" p WHERE p."driveId" = r."driveId")
        UNION SELECT r."id", b."studentId", NULL, NULL FROM "DriveRound" r JOIN "InterviewBooking" b ON b."roundId" = r."id" WHERE ${ON_PLAN} AND NOT EXISTS (SELECT 1 FROM "Opening" p WHERE p."driveId" = r."driveId")
      )
      SELECT r."id" AS "roundId", ${who}, r."driveId", p."id" AS "openingId", w."applicationId", u."name", d."title" AS job, r."title" AS round, p."locationId" AS place, r."kind"::text AS kind, r."mark", r."days", r."moves" IS NOT NULL AS plan, EXISTS (SELECT 1 FROM "DriveRound" z WHERE z."driveId" = r."driveId" AND z."moves" = 'PLAN') AS "onPlan", c."authorId",
        GREATEST(COALESCE((SELECT max(x."decidedAt") FROM "RoundDecision" x JOIN "DriveRound" q ON q."id" = x."roundId" WHERE q."driveId" = r."driveId" AND q."order" < r."order" AND x."userId" = ${who}), w.entered),
          (SELECT max(o."replacedAt") FROM "Attempt" o WHERE o."assessmentId" = r."assessmentId" AND o."candidateId" = ${who})) AS entered,
        ${SAT}, COALESCE(t."submittedAt", t."startedAt") AS "satAt", c."submittedAt" AS "scoredAt", c."recommendation"::text AS recommendation, c."ratings", ${PROVEN} AS proven, b."status"::text AS booking, b."why" AS gone, b."askedAt", b."eventId" IS NULL AND b."meetUrl" IS NULL AS linkless
      FROM w JOIN (${ROUNDS}) ON r."id" = w."roundId" JOIN "User" u ON u."id" = ${who}
        LEFT JOIN "Assessment" a ON r."kind" = 'TEST' AND a."id" = r."assessmentId" LEFT JOIN "Attempt" t ON t."assessmentId" = a."id" AND t."candidateId" = ${who} AND t."replacedAt" IS NULL
        LEFT JOIN "InterviewBooking" b ON r."kind" = 'INTERVIEW' AND b."roundId" = r."id" AND b."studentId" = ${who} LEFT JOIN "Scorecard" c ON c."bookingId" = b."id" AND b."status" <> 'CANCELLED'
      WHERE ${standing(who)} AND (p."id" IS NULL OR ${ROOM}) AND ${where}
        -- Paused or not: these were told that HR arranges their interview, or have no link to one they agreed to.
        AND (${going(who)} OR (b."status" = 'CANCELLED' AND b."why" IS DISTINCT FROM 'AGAIN') OR (b."status" = 'BOOKED' AND b."askedAt" IS NOT NULL AND b."eventId" IS NULL AND b."meetUrl" IS NULL))`,
    withoutOffer(today),
    // Drafted or waiting for approval: there is still time to look again. `fresh`: the plan's own draft, which HR has yet to fill in.
    prisma.$queryRaw<{ driveId: string; userId: string; fresh: boolean }[]>`SELECT o."driveId", o."candidateId" AS "userId", o."state" = 'DRAFT' AND o."revision" = 1 AND EXISTS (SELECT 1 FROM "OfferVersion" v WHERE v."offerId" = o."id" AND cardinality(v."editorIds") = 0) AS fresh FROM "Offer" o JOIN "Opening" p ON p."driveId" = o."driveId" WHERE o."state" IN ('DRAFT', 'WAITING')`,
    prisma.$queryRaw<Filled[]>`SELECT p."id", d."title", p."locationId" AS place, (SELECT max(o."endedAt") FROM "Offer" o WHERE o."driveId" = d."id" AND o."state" = 'JOINED') AS since
      FROM "Opening" p JOIN "Drive" d ON d."id" = p."driveId" WHERE p."state" IN ('OPEN', 'PAUSED') AND ${NO_ROOM} AND EXISTS (SELECT 1 FROM "DriveRound" r WHERE r."driveId" = d."id" AND r."moves" = 'PLAN') AND ${where}`,
  ]);
  const changed = await heldBack(prisma, [...rows, ...offers, ...drafted]), held = (x: { driveId: string; userId: string }) => changed.has(`${x.driveId} ${x.userId}`);
  // A Hire by whoever referred them moves nobody on, so it waits for HR like any other.
  const theirs = await byReferrer(prisma, rows.filter((r) => r.plan && moving(r))), full = new Set(filled.map((o) => o.id));
  for (const r of rows) if (theirs.has(`${r.authorId} ${r.userId}`)) r.plan = false;
  const people = rows.flatMap((r): Waiting[] => {
    const at = (since: Date) => ({ id: `${r.roundId} ${r.userId}`, name: r.name, job: r.job, round: r.round, place: r.place, since, href: r.openingId ? `/console/openings/${r.openingId}/${r.applicationId}` : `/console/drives/${r.driveId}/rounds/${r.roundId}` });
    const why = held(r) ? "changed" as const : r.onPlan ? reason(r) : null;
    if (why) return [{ ...at((why === "changed" ? r.entered : null) ?? r.scoredAt ?? r.satAt ?? r.askedAt ?? r.entered ?? new Date()), why }];
    // Whoever the plan is about to move isn't late. In round 1 of a campus drive nobody can say when they entered.
    return r.days !== null && r.entered && !(r.plan && moving(r)) ? [{ ...at(r.entered), allowed: r.days }] : [];
  });
  const selected = [...offers.filter((o) => held(o) || (!o.may && !full.has(o.openingId))), ...drafted.filter((o) => held(o) || o.fresh)].map((o) => ({ ...o, why: held(o) ? "changed" as const : "may" in o ? "offer" as const : "draft" as const }));
  return { people: [...people, ...(await named(selected, where))], filled };
}

const sat = (r: InRound) => (r.status ? satOf(r as SatRow) : null);
const moving = (r: InRound) => (r.kind === "TEST" ? r.mark !== null && verdict(sat(r), r.mark) === "move" : r.proven && interviewSays(r.recommendation && { recommendation: r.recommendation, ratings: r.ratings ?? {} }) === "move");
function reason(r: InRound): keyof typeof WHY | null {
  if (r.kind === "INTERVIEW") {
    if (r.booking === "CANCELLED") return r.gone === "AGAIN" ? null : r.gone ?? "cancelled"; // AGAIN: the plan is looking, or nobody is free, which has its own line
    if (r.booking === "BOOKED" && r.askedAt && r.linkless) return "link";
    if (!r.recommendation || (r.plan && moving(r))) return null;
    return r.plan && interviewSays({ recommendation: r.recommendation, ratings: r.ratings ?? {} }) === "move" ? "picture" : "interview";
  }
  if (!r.status || r.status === "IN_PROGRESS") return null;
  const v = verdict(sat(r), r.mark ?? 0); // without a mark every score reaches it, and HR decides
  return v === "move" ? (r.plan ? null : "test") : v === "unfinished" ? "ended" : v;
}

/** Those who passed every round, with their name and the day they did. */
async function named(who: { driveId: string; userId: string; why: keyof typeof WHY }[], where: Prisma.Sql): Promise<Waiting[]> {
  if (!who.length) return [];
  const rows = await prisma.$queryRaw<{ id: string; openingId: string; driveId: string; userId: string; name: string; job: string; place: string | null; since: Date }[]>`
    SELECT y."id", p."id" AS "openingId", p."driveId", y."userId", u."name", d."title" AS job, p."locationId" AS place, (SELECT max(x."decidedAt") FROM "RoundDecision" x JOIN "DriveRound" q ON q."id" = x."roundId" WHERE q."driveId" = d."id" AND x."userId" = u."id") AS since
    FROM "Application" y JOIN "Opening" p ON p."id" = y."openingId" JOIN "Drive" d ON d."id" = p."driveId" JOIN "User" u ON u."id" = y."userId"
    WHERE y."userId" = ANY(${who.map((x) => x.userId)}) AND p."driveId" = ANY(${[...new Set(who.map((x) => x.driveId))]}) AND y."sameAsId" IS NULL AND y."withdrawnAt" IS NULL AND y."stoppedAt" IS NULL AND ${where}`;
  const why = new Map(who.map((x) => [`${x.driveId} ${x.userId}`, x.why]));
  return rows.flatMap((r) => { const w = why.get(`${r.driveId} ${r.userId}`); return w ? [{ id: `offer ${r.id}`, name: r.name, job: r.job, round: "Selected", place: r.place, since: r.since, href: `/console/openings/${r.openingId}/${r.id}`, why: w }] : []; });
}
