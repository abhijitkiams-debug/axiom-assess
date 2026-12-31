/** Who is in a round, for the hiring plan's queries: r the round, d its drive, p its job if it has one. */
import { Prisma } from "@prisma/client";
import { inCampusRound1 } from "../drive-access";

export const ROUNDS = Prisma.sql`"DriveRound" r JOIN "Drive" d ON d."id" = r."driveId" LEFT JOIN "Opening" p ON p."driveId" = d."id"`;
/** First visits in mandate `m` whose place wasn't opened again: each fills one (field-hiring BR-1). */
export const VISITED = Prisma.sql`(SELECT count(*)::int FROM "FirstVisit" fv WHERE fv."mandateId" = m."id" AND NOT EXISTS (SELECT 1 FROM "Replacement" rp WHERE rp."offerId" = fv."offerId"))`;
/** Job p still has a place. Once everyone has joined, nobody enters or moves on until HR adds one (FR-A6). In a mandate it is the first visit that counts. The same as placesFilled in openings.ts. */
export const ROOM = Prisma.sql`(COALESCE((SELECT ${VISITED} FROM "Mandate" m WHERE m."openingId" = p."id"), (SELECT count(*) FROM "Offer" j WHERE j."driveId" = p."driveId" AND j."state" = 'JOINED')) < p."places")`;
export const NO_ROOM = Prisma.sql`NOT (${ROOM})`;

const live = (who: Prisma.Sql) => Prisma.sql`SELECT 1 FROM "Application" y WHERE y."openingId" = p."id" AND y."userId" = ${who} AND y."withdrawnAt" IS NULL AND y."stoppedAt" IS NULL`;
/** Person `who` is in round r and waits there for a decision. */
export const standing = (who: Prisma.Sql) => Prisma.sql`d."status" = 'RUNNING'
  AND NOT EXISTS (SELECT 1 FROM "RoundDecision" x WHERE x."roundId" = r."id" AND x."userId" = ${who})
  AND NOT EXISTS (SELECT 1 FROM "DriveRound" q WHERE q."driveId" = r."driveId" AND q."order" < r."order"
    AND NOT EXISTS (SELECT 1 FROM "RoundDecision" x WHERE x."roundId" = q."id" AND x."userId" = ${who} AND x."decision" IN ('SHORTLISTED', 'PASS')))
  AND CASE WHEN p."id" IS NULL THEN r."order" > 1 OR ${inCampusRound1(who)} ELSE p."state" <> 'CLOSED' AND EXISTS (${live(who)}) END`;
/** Nobody has paused the plan, for the job or for them. */
export const going = (who: Prisma.Sql) => Prisma.sql`(d."movesPausedAt" IS NULL AND (p."id" IS NULL OR EXISTS (${live(who)} AND y."movesPausedAt" IS NULL)))`;
/** And the plan may act: there is a place, and it isn't paused. */
export const inRound = (who: Prisma.Sql) => Prisma.sql`${standing(who)} AND (p."id" IS NULL OR ${ROOM}) AND ${going(who)}`;
