/**
 * The hiring plan at work (ADR-012, hiring-plan DESIGN sections 3 and 5): every 30 seconds it looks for people whose next step is certain and takes
 * it, through the function HR's press uses. It moves people on. There is nothing here that turns anyone down, rates, approves or sends, and there must not be.
 */
import { Prisma } from "@prisma/client";
import { activeCompanies } from "../company";
import { prisma, runAs } from "../db";
import { inCampusRound1 } from "../drive-access";
import type { Decision, RoundKind } from "../drives";
import { sweepExpired } from "../engine/attempt";
import { scoreOf } from "../engine/subjects";
import type { Recommendation } from "../interviews";
import { decideInOpening, moveOne } from "../openings/deciding";
import { holdOpening } from "../openings/openings";
import { yours } from "../openings/referrals";
import { companyToday } from "../people/access";
import type { Actor, Tx } from "../people/changes";
import { isUniqueViolation } from "../students";
import { draftOffer, withoutOffer } from "./drafts";
import { held, interviewSays, PLAN, verdict, type Sat } from "./rules";

const AT_ONCE = 200;
type One = { roundId: string; userId: string };
type Next = One & { driveId: string; openingId: string | null; kind: RoundKind; rule: Prisma.InputJsonObject };
export type SatRow = { status: string; iq: number | null; normPercentile: number | null; combinedScore: number | null; subjectScores: unknown; warnings: Sat["warnings"]; purged: boolean; testKind: string; subjectMix: unknown; iqWeight: number };

/** What a Sat is read from: attempt t on test a. */
export const SAT = Prisma.sql`t."status"::text AS status, t."iq", t."normPercentile", t."combinedScore", t."subjectScores", t."proctorPurgedAt" IS NOT NULL AS purged, a."kind"::text AS "testKind", a."subjectMix", a."iqWeight",
  ARRAY(SELECT e."reviewStatus"::text FROM "ProctorEvent" e WHERE e."attemptId" = t."id" AND e."severity" IN ('MEDIUM', 'HIGH')) AS warnings`;
export const satOf = (r: SatRow): Sat => ({ status: r.status, score: scoreOf(r, { kind: r.testKind, subjectMix: r.subjectMix, iqWeight: r.iqWeight }), warnings: r.warnings, purged: r.purged });

/** Job p still has a place. Once everyone has joined, nobody enters or moves on until HR adds one (FR-A6). */
const ROOM = Prisma.sql`(SELECT count(*) FROM "Offer" j WHERE j."driveId" = p."driveId" AND j."state" = 'JOINED') < p."places"`;
export const NO_ROOM = Prisma.sql`NOT (${ROOM})`;
/** Interview b has the picture its round r asks for, taken since it began (interview-proof.ts). */
export const PROVEN = Prisma.sql`(r."proof" IS NOT TRUE OR EXISTS (SELECT 1 FROM "InterviewProof" f WHERE f."bookingId" = b."id" AND f."createdAt" >= b."startsAt"))`;
const waits = (who: Prisma.Sql) => Prisma.sql`r."moves" = 'PLAN' AND ${inRound(who)}`;
/** Person `who` is in round r, waiting there for a decision, and nobody has paused the plan for them. */
export const inRound = (who: Prisma.Sql) => Prisma.sql`d."status" = 'RUNNING' AND d."movesPausedAt" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "RoundDecision" x WHERE x."roundId" = r."id" AND x."userId" = ${who})
  AND NOT EXISTS (SELECT 1 FROM "DriveRound" q WHERE q."driveId" = r."driveId" AND q."order" < r."order"
    AND NOT EXISTS (SELECT 1 FROM "RoundDecision" x WHERE x."roundId" = q."id" AND x."userId" = ${who} AND x."decision" IN ('SHORTLISTED', 'PASS')))
  AND CASE WHEN p."id" IS NULL THEN r."order" > 1 OR ${inCampusRound1(who)}
    ELSE p."state" <> 'CLOSED' AND ${ROOM} AND EXISTS (SELECT 1 FROM "Application" y WHERE y."openingId" = p."id" AND y."userId" = ${who} AND y."withdrawnAt" IS NULL AND y."stoppedAt" IS NULL AND y."movesPausedAt" IS NULL) END`;
export const ROUNDS = Prisma.sql`"DriveRound" r JOIN "Drive" d ON d."id" = r."driveId" LEFT JOIN "Opening" p ON p."driveId" = d."id"`;
const ROUND = Prisma.sql`r."id" AS "roundId", r."driveId", p."id" AS "openingId", r."kind"::text AS kind, r."mark"`;

/** Whom the plan is sure about now; with `only`, whether it still is about that one. */
async function sure(db: Tx | typeof prisma, only?: One): Promise<Next[]> {
  const one = (who: Prisma.Sql) => (only ? Prisma.sql`AND r."id" = ${only.roundId} AND ${who} = ${only.userId}` : Prisma.empty);
  const [t, s] = [Prisma.sql`t."candidateId"`, Prisma.sql`b."studentId"`];
  type Round = { roundId: string; userId: string; driveId: string; openingId: string | null; kind: RoundKind; mark: number | null };
  const tests = await db.$queryRaw<(Round & SatRow)[]>`SELECT ${ROUND}, ${t} AS "userId", ${SAT} FROM ${ROUNDS}
    JOIN "Assessment" a ON a."id" = r."assessmentId" JOIN "Attempt" t ON t."assessmentId" = a."id" AND t."replacedAt" IS NULL AND t."status" IN ('SUBMITTED', 'AUTO_SUBMITTED')
    WHERE r."kind" = 'TEST' AND r."mark" IS NOT NULL ${one(t)} AND ${waits(t)} ORDER BY t."submittedAt", t."id"`;
  const talks = await db.$queryRaw<(Round & { recommendation: Recommendation; ratings: Record<string, number>; authorId: string | null })[]>`SELECT ${ROUND}, ${s} AS "userId", c."recommendation"::text AS recommendation, c."ratings", c."authorId" FROM ${ROUNDS}
    JOIN "InterviewBooking" b ON b."roundId" = r."id" AND b."status" <> 'CANCELLED' JOIN "Scorecard" c ON c."bookingId" = b."id"
    WHERE r."kind" = 'INTERVIEW' AND ${PROVEN} ${one(s)} AND ${waits(s)} ORDER BY c."submittedAt", b."id"`;
  const hired = talks.filter((r) => interviewSays(r) === "move"), theirs = await byReferrer(db, hired);
  const base = ({ roundId, userId, driveId, openingId, kind }: Round) => ({ roundId, userId, driveId, openingId, kind });
  const next: Next[] = [
    ...tests.flatMap((r) => { const sat = satOf(r); return verdict(sat, r.mark!) === "move" ? [{ ...base(r), rule: { score: sat.score, mark: r.mark } }] : []; }),
    ...hired.filter((r) => !theirs.has(`${r.authorId} ${r.userId}`)).map((r) => ({ ...base(r), rule: { interview: r.recommendation, lowest: Math.min(...Object.values(r.ratings)) } })),
  ];
  const stay = await heldBack(db, next);
  return next.filter((n) => !stay.has(`${n.driveId} ${n.userId}`)).slice(0, AT_ONCE); // last, so those held back never keep others waiting
}

/** Of these scorecards, those about someone their author referred, as "authorId userId". An interviewer may send one, but it alone moves nobody on: HR decides (BR-2). */
export async function byReferrer(db: Tx | typeof prisma, cards: { authorId: string | null; userId: string }[]): Promise<Set<string>> {
  const by = new Map<string, string[]>(), found = new Set<string>();
  for (const { authorId, userId } of cards) if (authorId) by.set(authorId, [...(by.get(authorId) ?? []), userId]);
  for (const [authorId, users] of by) for (const { id } of await yours(authorId, { users }, db)) found.add(`${authorId} ${id}`);
  return found;
}

/** Those whom the plan moved on an earlier test it wouldn't move them on now (FR-A5), as "driveId userId". */
export async function heldBack(db: Tx | typeof prisma, people: { driveId: string; userId: string }[]): Promise<Set<string>> {
  if (!people.length) return new Set();
  const rows = await db.$queryRaw<(SatRow & { driveId: string; userId: string; mark: number })[]>`SELECT r."driveId", x."userId", r."mark", ${SAT}
    FROM "RoundDecision" x JOIN "DriveRound" r ON r."id" = x."roundId" AND r."kind" = 'TEST' AND r."mark" IS NOT NULL
    JOIN "Assessment" a ON a."id" = r."assessmentId" LEFT JOIN "Attempt" t ON t."assessmentId" = a."id" AND t."candidateId" = x."userId" AND t."replacedAt" IS NULL
    WHERE x."decidedById" = ${PLAN} AND x."userId" = ANY(${people.map((p) => p.userId)}) AND r."driveId" = ANY(${[...new Set(people.map((p) => p.driveId))]})`;
  return new Set(rows.filter((r) => held(r.status === null ? null : satOf(r), r.mark)).map((r) => `${r.driveId} ${r.userId}`));
}

/** Asks again with the opening or drive held, so of the plan and HR, or two servers, the second sees what the first did. */
async function moveOn(tx: Tx, actor: Actor, n: Next): Promise<boolean> {
  const o = n.openingId ? await holdOpening(tx, n.openingId) : null;
  if (!o) await tx.$queryRaw`SELECT 1 FROM "Drive" WHERE "id" = ${n.driveId} FOR UPDATE`;
  const [still] = await sure(tx, n);
  if (!still) return false;
  const { roundId, userId, rule } = still;
  const decision: Decision = still.kind === "TEST" ? "SHORTLISTED" : "PASS";
  if (o) return (await decideInOpening(tx, actor, o, { roundId, userIds: [userId], decision, rule })).length > 0;
  // HR's press in a campus drive holds nothing, so theirs may be there by now: then it stands.
  if (!(await tx.roundDecision.createMany({ data: { roundId, userId, decision, decidedById: actor.id, rule }, skipDuplicates: true })).count) return false;
  await tx.auditLog.create({ data: { actorId: actor.id, action: "round.decide", entity: "drive", entityId: n.driveId, meta: { roundId, decision, count: 1, userId, rule } } });
  return true;
}

/**
 * From applying to round 1 (DESIGN section 3): people who gave the required details themselves and can choose their own password. HR sees to anyone whose
 * email is known already or came twice, whom HR added, or who holds a link HR made. `on`: only where the plan runs; without it, whom it would take.
 */
const entering = (on: boolean, which: Prisma.Sql) => Prisma.sql`SELECT y."id", y."openingId" FROM "Application" y
  JOIN "Opening" p ON p."id" = y."openingId" JOIN "Drive" d ON d."id" = p."driveId"
  JOIN "DriveRound" r ON r."driveId" = d."id" AND NOT EXISTS (SELECT 1 FROM "DriveRound" q WHERE q."driveId" = d."id" AND q."order" < r."order")
  WHERE ${which} ${on ? Prisma.sql`AND r."moves" = 'PLAN' AND d."movesPausedAt" IS NULL` : Prisma.empty} AND p."state" IN ('OPEN', 'PAUSED') AND ${ROOM}
    AND y."movedAt" IS NULL AND y."stoppedAt" IS NULL AND y."withdrawnAt" IS NULL AND y."sameAsId" IS NULL AND y."movesPausedAt" IS NULL
    AND y."addedById" IS NULL AND y."linkById" IS NULL AND y."statusHash" IS NOT NULL AND y."email" IS NOT NULL AND y."phone" IS NOT NULL
    AND EXISTS (SELECT 1 FROM "ApplicationFile" f WHERE f."applicationId" = y."id")
    AND NOT EXISTS (SELECT 1 FROM "User" u WHERE lower(u."email") = lower(y."email"))
    AND NOT EXISTS (SELECT 1 FROM "Employee" e WHERE lower(e."workEmail") = lower(y."email"))
    AND NOT EXISTS (SELECT 1 FROM "EmployeePrivate" e WHERE lower(e."personalEmail") = lower(y."email"))
    AND NOT EXISTS (SELECT 1 FROM "Application" b WHERE b."openingId" = y."openingId" AND b."id" <> y."id" AND b."sameAsId" IS NULL AND b."withdrawnAt" IS NULL AND lower(b."email") = lower(y."email"))
    AND NOT EXISTS (SELECT 1 FROM "DriveRound" q LEFT JOIN "Assessment" a ON a."id" = q."assessmentId" WHERE q."driveId" = d."id" AND q."kind" = 'TEST'
      AND (a."id" IS NULL OR NOT a."published" OR a."archived" OR (q."id" = r."id" AND a."endsAt" < now())))
  ORDER BY y."createdAt", y."id" LIMIT ${AT_ONCE}`;
type Entry = { id: string; openingId: string };

/** How many of a job's applicants would go into round 1 as soon as the plan runs there; at most 200. */
export const whoEnters = async (openingId: string) => (await prisma.$queryRaw<Entry[]>(entering(false, Prisma.sql`p."id" = ${openingId}`))).length;

/** Their account has no password anyone knows: they choose it from their private link, or HR gives them one. */
const NO_PASSWORD = { password: "", data: { passwordHash: "none", mustChangePassword: true, active: true } };
async function enter(tx: Tx, actor: Actor, { id, openingId }: Entry): Promise<boolean> {
  await holdOpening(tx, openingId);
  if (!(await tx.$queryRaw<Entry[]>(entering(true, Prisma.sql`y."id" = ${id}`))).length) return false;
  await moveOne(tx, actor, openingId, { id }, { ...NO_PASSWORD, data: { ...NO_PASSWORD.data, passwordChangedAt: new Date() } });
  return true;
}

/** One company, inside its lock. */
export async function runPlans(): Promise<{ moved: number; failed: number }> {
  const done = { moved: 0, failed: 0 };
  if (!(await prisma.driveRound.count({ where: { moves: "PLAN" } }))) return done;
  await sweepExpired().catch((e) => console.error("[plan] tests whose time ran out were not finished", e instanceof Error ? e.name : "unknown"));
  const actor: Actor = { id: PLAN, today: await companyToday() };
  // Each on their own: one that fails is tried again next time, and the others move.
  const each = async (move: (tx: Tx) => Promise<boolean>, what: string, taken?: () => Promise<unknown>) => {
    try {
      if (await prisma.$transaction(move, { timeout: 20_000, maxWait: 10_000 })) done.moved++;
    } catch (e) {
      if (taken && isUniqueViolation(e)) return void (await taken());
      done.failed++;
      console.error(`[plan] ${what}`, e instanceof Error ? e.name : "unknown");
    }
  };
  for (const n of await sure(prisma)) await each((tx) => moveOn(tx, actor, n), `${n.userId} was not moved on from round ${n.roundId}`);
  for (const a of await prisma.$queryRaw<Entry[]>(entering(true, Prisma.sql`TRUE`))) await each((tx) => enter(tx, actor, a), `application ${a.id} did not enter round 1`,
    // Their email has an account we can't see, in another company. HR sees to them; trying again would fail each time and, with enough of them, stop everyone else.
    () => prisma.application.updateMany({ where: { id: a.id, movedAt: null }, data: { movesPausedAt: new Date() } }));
  const chosen = (await withoutOffer(actor.today)).filter((x) => x.may), stay = await heldBack(prisma, chosen);
  for (const x of chosen.filter((x) => !stay.has(`${x.driveId} ${x.userId}`)).slice(0, AT_ONCE)) await each((tx) => draftOffer(tx, actor, x), `${x.userId} did not get a draft offer`);
  return done;
}

let busy = false;
/** What the clock calls. A round that is still going isn't started twice. */
export async function everyCompanysPlans(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    for (const id of await activeCompanies()) await runAs(id, () => runPlans()).catch((e) => console.error(`[plan] the plans of ${id} were not looked at`, e instanceof Error ? e.name : "unknown"));
  } finally {
    busy = false;
  }
}
