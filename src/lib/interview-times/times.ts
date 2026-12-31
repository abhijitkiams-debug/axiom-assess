/**
 * Interviews that arrange themselves (hiring-plan FR-B2 to FR-B8, DESIGN section 4): the plan holds a time, both are asked, and once both have said yes
 * to that same time it is booked. A row whose askedAt is empty was set by a person, and nothing here touches it.
 * Why a cancelled one was: AGAIN, the plan proposes anew; SILENT the candidate didn't answer, CHANGES no time suited, GONE the interviewer isn't there
 * any more, MISSED the candidate didn't come: HR decides. Empty: HR cancelled it. Its askedAt then says when that was.
 */
import { Prisma, type InterviewBooking } from "@prisma/client";
import { isHiringAdmin, isId } from "../access";
import { CALENDAR_ROLES } from "../calendar-server";
import { prisma } from "../db";
import type { BookingStatus } from "../interviews";
import { notYours, yours } from "../openings/referrals";
import { Refused, type Tx } from "../people/changes";
import { addDays, toDay } from "../people/fields";
import { inRound, ROOM, ROUNDS, standing } from "../plan/inround";
import { PLAN } from "../plan/rules";
import type { SessionUser } from "../session";
import type { DayKind } from "../time/calendar";
import { placeDays } from "../time/place";
import { absent, dayOf, fits, offered, pick, silent, type Asked, type HoursOn, type Interviewer, type Win } from "./free";

export const MOST_CHANGES = 3, MOVE_UNTIL = 4 * 3600_000;
const AT_ONCE = 200, USUAL = 45, INTERVIEWER_DAYS = 1, CANDIDATE_DAYS = 2;
const NOT_FOUND = "Interview not found. Reload the page.", NOT_FREE = "That time is no longer free. Choose another.";

/** Who answers. `openingId`: from a job's status page, which answers for that job alone. */
export type By = { interviewer: string } | { candidate: string; openingId?: string };
/** `changed`: nothing was saved; this is the time it is for now, or null when there is none. `next`: another interviewer will be asked. */
export type Answered = { state: "waiting" | "booked" | "next" | "hr" } | { changed: Date | null };
type Db = Tx | typeof prisma;
type Why = "AGAIN" | "SILENT" | "CHANGES" | "GONE";

const windowOf = (b: { startsAt: Date; minutes: number }): Win => ({ start: b.startsAt, end: new Date(+b.startsAt + b.minutes * 60_000) });
/** Long enough back for whoever was asked, and far enough ahead for ten working days. */
const daysAt = (place: string | null, now: Date): Promise<DayKind[]> => placeDays(place, addDays(dayOf(now), -30), addDays(dayOf(now), 45));
/** Done ones too: they count towards who has the fewest that week. */
const taken = (now: Date, except?: string) => ({ where: { status: { in: ["HELD" as const, "BOOKED" as const, "DONE" as const] }, startsAt: { gt: new Date(+now - 8 * 86_400_000) }, ...(except && { id: { not: except } }) }, select: { startsAt: true, minutes: true } });
/** Someone else took one of the two at that moment: the database lets nobody have two at once. */
export const taking = (e: unknown) => e instanceof Error && /InterviewBooking_(interviewer|student)_time/.test(e.message);

const log = (tx: Tx, actorId: string, action: string, driveId: string, b: { roundId: string; studentId: string; interviewerId: string; startsAt: Date }, more: Prisma.InputJsonObject = {}) =>
  tx.auditLog.create({ data: { actorId, action: `interview.${action}`, entity: "drive", entityId: driveId, meta: { roundId: b.roundId, studentId: b.studentId, interviewerId: b.interviewerId, startsAt: b.startsAt.toISOString(), ...more } } });

/** One at a time for each of these people, in the same order everywhere. */
export const holdPeople = (tx: Tx, ids: string[]) => tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ANY(${ids}) ORDER BY "id" FOR NO KEY UPDATE`;

/** Those of these who can interview now, and when. Without hours nobody is ever picked. */
async function staff(db: Db, ids: string[], now: Date, except?: string): Promise<(Interviewer & { link: string | null })[]> {
  const rows = await db.user.findMany({
    where: { id: { in: ids }, active: true, role: { in: [...CALENDAR_ROLES] } },
    select: { id: true, name: true, interviewHours: { select: { hours: true, most: true, link: true } }, bookingsAsInterviewer: taken(now, except),
      employee: { select: { periods: { orderBy: { joinedOn: "desc" }, take: 1, select: { lastDay: true } }, leaveDays: { where: { day: { gte: new Date(dayOf(now)) }, request: { state: "APPROVED" } }, select: { day: true, part: true } } } } },
  });
  return rows.map((u) => {
    const last = u.employee?.periods[0]?.lastDay;
    return { id: u.id, name: u.name, hours: (u.interviewHours?.hours ?? []) as HoursOn[], most: u.interviewHours?.most ?? 0, link: u.interviewHours?.link ?? null, taken: u.bookingsAsInterviewer.map(windowOf),
      until: last ? toDay(last) : null, away: (u.employee?.leaveDays ?? []).map((l) => ({ day: toDay(l.day), part: l.part as 1 | 2 })) };
  });
}

/** Whoever may not interview this person: it is themselves, or someone they referred (BR-2). As "interviewerId userId". */
async function related(db: Db, ids: string[], users: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (const id of ids) for (const u of await yours(id, { users }, db)) found.add(`${id} ${u.id}`);
  return found;
}

/* Proposing */

/** Those in an interview round of a running plan with no time yet, or one the plan may propose anew. Longest there first. */
export const WITHOUT_TIME = Prisma.sql`SELECT r."id" AS "roundId", w."userId", COALESCE((SELECT max(x."decidedAt") FROM "RoundDecision" x JOIN "DriveRound" q ON q."id" = x."roundId" WHERE q."driveId" = r."driveId" AND x."userId" = w."userId"), w.since) AS since,
    r."interviewerIds", r."minutes", p."locationId" AS place, COALESCE(b."tried", '{}') AS tried
  FROM ${ROUNDS} JOIN LATERAL (
    SELECT y."userId", y."movedAt" AS since FROM "Application" y WHERE y."openingId" = p."id" AND y."userId" IS NOT NULL AND y."movedAt" IS NOT NULL AND y."withdrawnAt" IS NULL AND y."stoppedAt" IS NULL
    UNION SELECT x."userId", NULL FROM "RoundDecision" x JOIN "DriveRound" q ON q."id" = x."roundId" WHERE p."id" IS NULL AND q."driveId" = r."driveId" AND q."order" < r."order"
    UNION SELECT cj."userId", NULL FROM "StudentJobRole" cj JOIN "User" cu ON cu."id" = cj."userId" JOIN "DriveCollege" cc ON cc."collegeId" = cu."collegeId" AND cc."driveId" = d."id" WHERE p."id" IS NULL AND r."order" = 1 AND cj."roleId" = d."roleId"
  ) w ON TRUE LEFT JOIN "InterviewBooking" b ON b."roundId" = r."id" AND b."studentId" = w."userId"
  WHERE r."kind" = 'INTERVIEW' AND (b."id" IS NULL OR (b."status" = 'CANCELLED' AND b."why" = 'AGAIN')) AND EXISTS (SELECT 1 FROM "DriveRound" z WHERE z."driveId" = r."driveId" AND z."moves" = 'PLAN')
    AND ${inRound(Prisma.sql`w."userId"`)}`;
type Without = { roundId: string; userId: string; since: Date | null; interviewerIds: string[]; minutes: number | null; place: string | null; tried: string[] };

export type Unplaced = { id: string; applicationId: string | null; name: string; job: string; round: string; place: string | null; since: Date; href: string; why: string };
/** Whom nobody can interview, for HR (FR-B10): the plan tries again every half minute, so whoever is still here has no one. `where` narrows by the job's place, on table p. */
export async function withoutTime(where: Prisma.Sql): Promise<Unplaced[]> {
  const rows = await prisma.$queryRaw<(Omit<Unplaced, "href" | "why"> & { driveId: string; roundId: string; openingId: string | null; applicationId: string | null; named: boolean; hours: boolean; tried: boolean })[]>`
    SELECT o."roundId" || ' ' || o."userId" AS id, u."name", d."title" AS job, r."title" AS round, o.place, COALESCE(o.since, now() AT TIME ZONE 'UTC') AS since, r."driveId", o."roundId", p."id" AS "openingId", y."id" AS "applicationId",
      cardinality(o."interviewerIds") > 0 AS named, o.tried && o."interviewerIds" AS tried, EXISTS (SELECT 1 FROM "InterviewHours" h WHERE h."userId" = ANY(o."interviewerIds") AND h."hours" <> '[]'::jsonb) AS hours
    FROM (${WITHOUT_TIME}) o JOIN (${ROUNDS}) ON r."id" = o."roundId" JOIN "User" u ON u."id" = o."userId" LEFT JOIN "Application" y ON y."openingId" = p."id" AND y."userId" = o."userId" WHERE ${where}`;
  return rows.map(({ driveId, roundId, openingId, applicationId, named, hours, tried, ...r }) => ({
    ...r, applicationId, href: openingId ? `/console/openings/${openingId}/${applicationId}` : `/console/drives/${driveId}/rounds/${roundId}`,
    why: !named ? "nobody is named for this round" : !hours ? "whoever is named hasn’t given their hours" : tried ? "whoever was asked didn’t answer or can’t, and nobody else named is free" : "nobody named is free in the next ten working days",
  }));
}

/** Holds the first time that suits both. Nobody, and nothing is saved, when there is none or the plan has no say about them. */
export async function propose(roundId: string, studentId: string, now = new Date()): Promise<"held" | "nobody"> {
  const [round] = await prisma.$queryRaw<{ place: string | null }[]>`SELECT p."locationId" AS place FROM ${ROUNDS} WHERE r."id" = ${roundId}`;
  if (!round) return "nobody";
  const days = await daysAt(round.place, now); // before anyone is held up
  try {
    return await prisma.$transaction(async (tx) => {
      const { interviewerIds } = await tx.driveRound.findUniqueOrThrow({ where: { id: roundId }, select: { interviewerIds: true } });
      await holdPeople(tx, [...interviewerIds, studentId]);
      const [x] = await tx.$queryRaw<(Without & { driveId: string })[]>`SELECT o.*, r."driveId" FROM (${WITHOUT_TIME}) o JOIN "DriveRound" r ON r."id" = o."roundId" WHERE o."roundId" = ${roundId} AND o."userId" = ${studentId}`;
      if (!x) return "nobody";
      const not = await related(tx, x.interviewerIds, [studentId]);
      const people = (await staff(tx, x.interviewerIds, now)).filter((p) => !x.tried.includes(p.id) && !not.has(`${p.id} ${studentId}`));
      const theirs = (await tx.interviewBooking.findMany({ ...taken(now), where: { ...taken(now).where, studentId } })).map(windowOf);
      const slot = pick({ people, taken: theirs, days, minutes: x.minutes ?? USUAL, now });
      if (!slot) return "nobody";
      // Whoever hadn't answered about the time given back just now is still silent, or nobody who has a time every day would ever be (FR-B6).
      const was = await tx.interviewBooking.findUnique({ where: { roundId_studentId: { roundId, studentId } } }), still = !!was?.askedAt && dayOf(was.askedAt) === dayOf(now);
      const interviewerSince = still && !was.interviewerYesAt && was.interviewerId === slot.interviewerId ? was.interviewerSince ?? now : now, studentSince = still && !was.studentYesAt ? was.studentSince ?? now : now;
      const data = { ...slot, status: "HELD" as const, askedAt: now, interviewerSince, studentSince, interviewerYesAt: null, studentYesAt: null, why: null, eventId: null, meetUrl: null, createdById: PLAN };
      const b = await tx.interviewBooking.upsert({ where: { roundId_studentId: { roundId, studentId } }, create: { roundId, studentId, ...data, changes: 0 }, update: data });
      if (b.changes === null) await tx.interviewBooking.update({ where: { id: b.id }, data: { changes: 0 }, select: { id: true } });
      await log(tx, PLAN, "hold", x.driveId, b);
      return "held";
    }, { timeout: 20_000, maxWait: 10_000 });
  } catch (e) {
    if (taking(e)) return "nobody"; // tried again at the next round of work
    throw e;
  }
}

/* What time does to a held or agreed interview */

type Row = InterviewBooking & { driveId: string; place: string | null; stands: boolean; room: boolean };

/** What becomes of it now, or null: it stays. The order matters: the first thing that is true decides. */
function due(b: Row, who: Interviewer | undefined, days: DayKind[], now: Date): { why: Why; changes?: number; tried?: string[] } | null {
  const held = b.status === "HELD", changes = b.changes ?? 0;
  if (!b.stands || (held && !b.room)) return { why: "AGAIN" };
  if (held && !b.studentYesAt && silent(b.studentSince ?? b.askedAt!, CANDIDATE_DAYS, days, now)) return { why: "SILENT" };
  if (held && !b.interviewerYesAt && silent(b.interviewerSince ?? b.askedAt!, INTERVIEWER_DAYS, days, now)) return { why: "AGAIN", tried: [...b.tried, b.interviewerId] };
  if (held && b.startsAt <= now) return changes >= MOST_CHANGES ? { why: "CHANGES" } : { why: "AGAIN", changes: changes + 1 };
  return !who || absent(who, windowOf(b)) ? { why: held ? "AGAIN" : "GONE" } : null;
}

/** Gives the time back, unless someone answered since this row was read. */
const giveBack = (tx: Tx, b: InterviewBooking, driveId: string, actorId: string, now: Date, { why, ...more }: NonNullable<ReturnType<typeof due>>) =>
  tx.interviewBooking.updateMany({ where: { id: b.id, status: b.status, startsAt: b.startsAt, askedAt: b.askedAt, interviewerYesAt: b.interviewerYesAt, studentYesAt: b.studentYesAt }, data: { status: "CANCELLED", why, askedAt: now, ...more } })
    .then(async ({ count }) => { if (count) await log(tx, actorId, "giveback", driveId, b, { why }); });

/** The plan's round of work for interviews: gives back what ran out, then proposes a time to whoever has none. Returns how many failed; they are tried again. */
export async function arrange(now = new Date()): Promise<number> {
  let failed = 0;
  const each = async (work: () => Promise<unknown>, what: string) => {
    try { await work(); } catch (e) { failed++; console.error(`[plan] ${what}`, e instanceof Error ? e.name : "unknown"); }
  };
  const places = new Map<string | null, Promise<DayKind[]>>();
  const daysOf = (place: string | null) => { const d = places.get(place) ?? daysAt(place, now); places.set(place, d); return d; };

  const rows = await prisma.$queryRaw<Row[]>`SELECT b.*, b."status"::text AS status, COALESCE(b."tried", '{}') AS tried, r."driveId", p."locationId" AS place, (${standing(Prisma.sql`b."studentId"`)}) AS stands, (p."id" IS NULL OR ${ROOM}) AS room
    FROM ${ROUNDS} JOIN "InterviewBooking" b ON b."roundId" = r."id" WHERE b."status" = 'HELD' OR (b."status" = 'BOOKED' AND b."askedAt" IS NOT NULL AND b."startsAt" > ${now})`;
  const who = new Map((await staff(prisma, [...new Set(rows.map((b) => b.interviewerId))], now)).map((p) => [p.id, p]));
  for (const b of rows) {
    const x = due(b, who.get(b.interviewerId), await daysOf(b.place), now);
    if (x) await each(() => prisma.$transaction((tx) => giveBack(tx, b, b.driveId, PLAN, now, x)), `interview ${b.id} was not given back`);
  }

  // Looked at first without holding anyone up: for most of those nobody is free for, the answer is still no.
  const without = await prisma.$queryRaw<Without[]>`${WITHOUT_TIME} AND cardinality(r."interviewerIds") > 0 ORDER BY since, w."userId"`;
  const busy = without.length ? await prisma.interviewBooking.findMany({ where: { ...taken(now).where, studentId: { in: without.map((x) => x.userId) } }, select: { studentId: true, startsAt: true, minutes: true } }) : [];
  const rounds = new Map<string, { people: Interviewer[]; not: Set<string> }>();
  let left = AT_ONCE;
  for (const x of without) {
    if (!left) break;
    let r = rounds.get(x.roundId);
    if (!r) {
      const people = (await staff(prisma, x.interviewerIds, now)).filter((p) => p.hours.length);
      r = { people, not: people.length ? await related(prisma, people.map((p) => p.id), without.filter((y) => y.roundId === x.roundId).map((y) => y.userId)) : new Set() };
      rounds.set(x.roundId, r);
    }
    const people = r.people.filter((p) => !x.tried.includes(p.id) && !r.not.has(`${p.id} ${x.userId}`));
    if (!people.length || !pick({ people, taken: busy.filter((b) => b.studentId === x.userId).map(windowOf), days: await daysOf(x.place), minutes: x.minutes ?? USUAL, now })) continue;
    left--;
    await each(() => propose(x.roundId, x.userId, now), `${x.userId} got no interview time in round ${x.roundId}`);
  }
  return failed;
}

/* Answering */

async function theirs(db: Db, who: By, id: string) {
  const b = isId(id) ? await db.interviewBooking.findUnique({ where: { id }, include: { round: { select: { driveId: true, drive: { select: { opening: { select: { id: true, locationId: true } } } } } } } }) : null;
  if (!b || ("interviewer" in who ? b.interviewerId !== who.interviewer : b.studentId !== who.candidate || (who.openingId !== undefined && b.round.drive.opening?.id !== who.openingId))) throw new Refused(NOT_FOUND);
  return b;
}
type Theirs = Awaited<ReturnType<typeof theirs>>;

/** The times this interviewer could give this candidate instead of the one they have. */
async function asked(db: Db, b: Theirs, days: DayKind[], now: Date): Promise<Asked & { people: (Interviewer & { link: string | null })[] }> {
  const [people, busy] = await Promise.all([staff(db, [b.interviewerId], now, b.id), db.interviewBooking.findMany({ ...taken(now, b.id), where: { ...taken(now, b.id).where, studentId: b.studentId } })]);
  return { people, taken: busy.map(windowOf), days, minutes: b.minutes, now };
}
/** Why they can't choose another time any more, or null. */
export function fixed(b: { status: BookingStatus; startsAt: Date; askedAt: Date | null; changes: number | null }, now: Date): string | null {
  if (!b.askedAt) return "HR set this time. Ask them if you need another.";
  if (b.status === "BOOKED" && +b.startsAt - +now < MOVE_UNTIL) return "It starts in less than 4 hours, so only HR can move it now.";
  return (b.changes ?? 0) >= MOST_CHANGES ? "The time has changed three times already. If this one doesn’t suit you, HR will arrange it." : null;
}

/** Up to six other times, for either of the two; none when it is no longer theirs to change. */
export async function timesFor(who: By, id: string, now = new Date()): Promise<Date[]> {
  const b = await theirs(prisma, who, id);
  if ((b.status !== "HELD" && b.status !== "BOOKED") || fixed(b, now)) return [];
  return offered(await asked(prisma, b, await daysAt(b.round.drive.opening?.locationId ?? null, now), now), b.startsAt).map((s) => s.startsAt);
}

/**
 * A yes to one time, another time, or none of them. `startsAt` is the time their page showed, `asked` when it was put to them: if that has changed since, nothing is saved and they are shown
 * the new one, so nobody says yes to a time they haven't seen (AC-5).
 */
export async function answer(who: By, id: string, x: { say: "yes" | "none" | "other"; startsAt: string; asked: string; to?: string }, now = new Date()): Promise<Answered> {
  const seen = await theirs(prisma, who, id), days = x.say === "other" ? await daysAt(seen.round.drive.opening?.locationId ?? null, now) : [];
  const interviewer = "interviewer" in who, me = interviewer ? who.interviewer : who.candidate;
  try {
    return await prisma.$transaction(async (tx): Promise<Answered> => {
      await holdPeople(tx, [seen.interviewerId, seen.studentId]);
      await tx.$queryRaw`SELECT 1 FROM "InterviewBooking" WHERE "id" = ${id} FOR UPDATE`;
      const b = await theirs(tx, who, id), { driveId } = b.round;
      if (b.interviewerId !== seen.interviewerId) return { changed: b.status === "HELD" || b.status === "BOOKED" ? b.startsAt : null };
      const [now_] = await tx.$queryRaw<{ stands: boolean; room: boolean }[]>`SELECT (${standing(Prisma.sql`${b.studentId}`)}) AS stands, (p."id" IS NULL OR ${ROOM}) AS room FROM ${ROUNDS} WHERE r."id" = ${b.roundId}`;
      const held = b.status === "HELD";
      if (!(held || b.status === "BOOKED") || !now_?.stands || (held && (!now_.room || b.startsAt <= now))) return { changed: null };
      if (Date.parse(x.startsAt) !== +b.startsAt || x.asked !== (b.askedAt?.toISOString() ?? "")) return { changed: b.startsAt };
      // HR may have noted the referral only after the time was held (BR-2).
      if (held && x.say !== "none" && (await related(tx, [b.interviewerId], [b.studentId])).size) {
        await giveBack(tx, b, driveId, PLAN, now, { why: "AGAIN", tried: [...b.tried, b.interviewerId] });
        return interviewer ? { state: "next" } : { changed: null };
      }

      if (x.say === "none") {
        if (!held) throw new Refused("This interview is booked. Choose another time, or tell HR.");
        await giveBack(tx, b, driveId, me, now, interviewer ? { why: "AGAIN", tried: [...b.tried, me] } : { why: "CHANGES" });
        return { state: interviewer ? "next" : "hr" };
      }
      if (x.say === "yes") {
        if (!held) return { state: "booked" };
        const mine = interviewer ? "interviewerYesAt" : "studentYesAt", both = !!(interviewer ? b.studentYesAt : b.interviewerYesAt);
        if (b[mine]) return { state: "waiting" };
        const link = both ? (await tx.interviewHours.findUnique({ where: { userId: b.interviewerId }, select: { link: true } }))?.link ?? null : null;
        await tx.interviewBooking.update({ where: { id }, data: { [mine]: now, ...(both && { status: "BOOKED", meetUrl: link }) }, select: { id: true } });
        await log(tx, me, "yes", driveId, b);
        if (both) await log(tx, me, "book", driveId, b, { google: false });
        return { state: both ? "booked" : "waiting" };
      }
      const no = fixed(b, now);
      if (no) throw new Refused(no);
      const to = new Date(x.to ?? NaN);
      if (isNaN(+to) || +to === +b.startsAt || !fits(await asked(tx, b, days, now), to)) throw new Refused(NOT_FREE);
      await tx.interviewBooking.update({ where: { id }, select: { id: true }, data: { status: "HELD", startsAt: to, askedAt: now, interviewerSince: now, studentSince: now, interviewerYesAt: interviewer ? now : null, studentYesAt: interviewer ? null : now, changes: (b.changes ?? 0) + 1, meetUrl: null } });
      await log(tx, me, "move", driveId, { ...b, startsAt: to }, { from: b.startsAt.toISOString() });
      return { state: "waiting" };
    }, { timeout: 20_000, maxWait: 10_000 });
  } catch (e) {
    if (taking(e)) throw new Refused(NOT_FREE);
    throw e;
  }
}

/** The candidate didn't come (FR-B8). It is said once the interview has begun, by its interviewer or HR; what follows is HR's to decide. */
export async function missed(u: Pick<SessionUser, "id" | "role">, id: string, now = new Date()): Promise<{ driveId: string; roundId: string }> {
  return prisma.$transaction(async (tx) => {
    const b = isId(id) ? await tx.interviewBooking.findUnique({ where: { id }, include: { round: { select: { driveId: true } }, scorecard: { select: { bookingId: true } } } }) : null;
    if (!b || b.status !== "BOOKED" || b.scorecard || !(isHiringAdmin(u) || (u.role === "INTERVIEWER" && b.interviewerId === u.id))) throw new Refused(NOT_FOUND);
    if (isHiringAdmin(u)) await notYours(u.id, { users: [b.studentId] }, tx);
    if (b.startsAt > now) throw new Refused("You can say this once the interview starts.");
    if (await tx.roundDecision.count({ where: { roundId: b.roundId, userId: b.studentId } })) throw new Refused("HR has already decided this round.");
    if (!(await tx.interviewBooking.updateMany({ where: { id, status: "BOOKED" }, data: { status: "CANCELLED", why: "MISSED", askedAt: now } })).count) throw new Refused(NOT_FOUND);
    await log(tx, u.id, "missed", b.round.driveId, b);
    return { driveId: b.round.driveId, roundId: b.roundId };
  });
}
