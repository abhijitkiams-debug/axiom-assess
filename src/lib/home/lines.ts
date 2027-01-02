/**
 * Everything that waits for someone, a line for each kind (hr-home FR-B1, DESIGN section 3). The dashboard counts the rows a line gives and its page
 * lists the same ones, so a number and its list can't differ (D5). Where a rule for what is open exists, the line calls it.
 * Whose: hiring lines are for every HR user, as the jobs are. All others go through `looked`, or offerWhere, which say who the reader looks after.
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { fixesFor } from "../attendance/fixes";
import { swapsFor } from "../attendance/rosters";
import { prisma } from "../db";
import { heldBy, PATIENCE, unconfirmed } from "../desks/assets";
import { openQuestions } from "../desks/questions";
import { probationsDue } from "../exit/probation";
import { letterAsks } from "../exit/requests";
import { expiring, takenBack, toCheck, verificationsDue, type Person } from "../field/due";
import { asked } from "../field/exceptions";
import { codeOf, NOT_GIVEN } from "../field/mandates";
import { PAPER_NAME } from "../field/paper-list";
import { reachOf, within } from "../field/reach";
import { latePeople, stageName } from "../field/stage";
import { withoutTime } from "../interview-times/times";
import { waitingFor as leaveWaiting } from "../leave/requests";
import { offerWhere } from "../offers/access";
import { OWNERS } from "../offers/setup";
import { yours } from "../openings/referrals";
import { may, tick, type Module } from "../modules";
import { companyZone, peopleWhere, viewerFor, type Viewer } from "../people/access";
import { addDays, showDay, todayIn, toDay, type Day } from "../people/fields";
import { VISITED } from "../plan/inround";
import { waitingInRounds, WHY, type Waiting } from "../plan/waiting";
import { acceptances } from "../policies/policies";
import type { SessionUser } from "../session";
import { drivesIn, peopleIn, sightOf } from "../sight";
import type { DayKind } from "../time/calendar";
import { placeDays } from "../time/place";
import { lateBy, pastBy, soonBy } from "./late";
import { homeLimits, MOST_DAYS, type LimitKey, type Limits } from "./limits";

/** `since`: the day it began to wait, or the date it is due; `word` says which. */
export type Row = { id: string; what: string; detail: string | null; who: string | null; since: Day; word: string; late: boolean; lateBy: number; href: string; private?: boolean };
export type Places = { entity?: string; location?: string; department?: string };
export type Section = "Hiring" | "Onboarding" | "Time and payroll" | "Training and performance" | "People" | "Exit";
export type Line = { key: LineKey; section: Section; one: string; many: string; about: string; limit: LimitKey | null; people: boolean; rows: (c: Context) => Promise<Row[]> };
export type LineKey = "mandates" | "ungiven" | "stages" | "exceptions" | "papers" | "verifications" | "expiring" | "takenback" | "applicants" | "rounds" | "nobody" | "times" | "scorecards" | "jobs" | "approvals" | "unanswered" | "documents" | "joining" | "holds" | "leave" | "fixes" | "probation" | "letters" | "policies" | "items" | "questions" | "resignations" | "exits" | "signins";

type Looked = { id: string; name: string; locationId: string | null; manager: string | null; userId: string | null; workEmail: string | null; lastDay: Day | null; status: string };
/** What several lines of one page need, asked for once. */
type Context = {
  v: Viewer; f: Places; limits: Limits; zone: string;
  /** Everyone the reader looks after at these places, those who left included, never themself. */
  looked: () => Promise<Map<string, Looked>>;
  /** The working days of a place, from the start of that day's year until past the longest limit from now. */
  days: (locationId: string | null, since: Day) => Promise<DayKind[]>;
};

export async function contextFor(v: Viewer, f: Places): Promise<Context> {
  const [limits, zone] = await Promise.all([homeLimits(), companyZone()]);
  let people: Promise<Map<string, Looked>> | undefined;
  const calendars = new Map<string, Promise<DayKind[]>>(), ahead = addDays(v.today, 2 * MOST_DAYS); // the longest limit in working days, weekends and holidays included
  return {
    v, f, limits, zone,
    looked: () => (people ??= prisma.$queryRaw<Looked[]>`
      SELECT t."id", t."name", t."locationId", m."name" AS manager, t."userId", t."workEmail", t."lastDay"::text AS "lastDay", t."status"
      FROM employees_as_of(${v.today}::date) t LEFT JOIN "Employee" m ON m."id" = t."managerId"
      WHERE ${peopleWhere({ ...v, reports: [], employeeId: null }, "full")} AND NOT (t."id" = ANY(${v.selves})) AND ${at("t", f)}`.then((r) => new Map(r.map((p) => [p.id, p])))),
    days: (locationId, since) => {
      const key = `${locationId} ${since.slice(0, 4)}`, known = calendars.get(key) ?? placeDays(locationId, `${since.slice(0, 4)}-01-01`, ahead);
      calendars.set(key, known);
      return known;
    },
  };
}

export const PLACES = { entity: "Legal entity", location: "Location", department: "Department" } as const;
/** From a page's address, whatever was typed there. */
export const placesFrom = (s: Record<string, unknown>): Places => Object.fromEntries((Object.keys(PLACES) as (keyof Places)[]).flatMap((k) => (isId(s[k]) ? [[k, s[k]]] : [])));

/** The filters, for a table that holds the three places. */
export const at = (table: "t" | "o" | "p" | "v", f: Places): Prisma.Sql => Prisma.join([Prisma.sql`true`, ...([["entityId", f.entity], ["locationId", f.location], ["departmentId", f.department]] as const)
  .flatMap(([column, id]) => (id ? [Prisma.sql`${Prisma.raw(`${table}."${column}"`)} = ${id}`] : []))], " AND ");

type Bare = Omit<Row, "late" | "lateBy" | "word">;
/** Late after so many working days of its place. */
export const timed =(c: Context, limit: number, rows: (Bare & { place: string | null })[]): Promise<Row[]> => {
  const known = new Map<string, Promise<number>>(); // thousands of applicants share a few days
  const count = (place: string | null, since: Day) => {
    const key = `${place} ${since}`, n = known.get(key) ?? c.days(place, since).then((days) => lateBy(days, since, limit, c.v.today));
    known.set(key, n);
    return n;
  };
  return Promise.all(rows.map(async ({ place, ...r }) => { const n = await count(place, r.since); return { ...r, word: "Since", late: n > 0, lateBy: n }; }));
};
/** Late the day after its date. */
export const dated = (c: Context, word: string, rows: Bare[]): Row[] => rows.map((r) => { const n = pastBy(r.since, c.v.today); return { ...r, word, late: n > 0, lateBy: n }; });
const inZone = (column: Prisma.Sql, c: Context) => Prisma.sql`(${column} AT TIME ZONE 'UTC' AT TIME ZONE ${c.zone})::date::text`;
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Offers and joiners the reader may see at these places, by the version that counts. */
const OFFERS = (c: Context) => Prisma.sql`"Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live"`;
const mayOffer = (c: Context) => Prisma.sql`${offerWhere(c.v)} AND ${at("v", c.f)}`;
const OWNER = (manager: Prisma.Sql) => Prisma.sql`CASE k."owner" WHEN 'PERSON' THEN q."name" WHEN 'DESK' THEN b."name" WHEN 'MANAGER' THEN COALESCE(${manager}, ${OWNERS.MANAGER}) ELSE 'HR' END`;
type Task = { id: string; task: string; owner: string | null; due: Day; href: string; name: string; employeeId: string };

/** The day the log last says this of each: some things begin to wait later than they were made. */
export const lastLogged = async (c: Context, action: string, ids: string[]) => new Map(!ids.length ? [] : (await prisma.$queryRaw<{ id: string; on: Day }[]>`
  SELECT l."entityId" AS id, ${inZone(Prisma.sql`max(l."createdAt")`, c)} AS "on" FROM "AuditLog" l WHERE l."action" = ${action} AND l."entityId" = ANY(${ids}) GROUP BY l."entityId"`).map((l) => [l.id, l.on]));

/** An opening that isn't a mandate. Mandates and the people in them have lines of their own, so nobody is counted twice (field-hiring FR-A12). */
const JOB = (table: "o" | "p") => Prisma.sql`NOT EXISTS (SELECT 1 FROM "Mandate" jm WHERE jm."openingId" = ${Prisma.raw(`${table}."id"`)})`;
/** The openings at these places a reader reaches, those of mandates included: HR all, a company-made role by its modules (roles-and-users). */
const jobs = (table: "o" | "p", { v, f }: Context): Prisma.Sql => {
  if (!v.staff) return at(table, f);
  const id = Prisma.raw(`${table}."id"`), s = sightOf({ ...v.staff, collegeId: null })!, r = reachOf(v.staff);
  const opening = !s.jobs ? Prisma.sql`false` : s.openings ? Prisma.sql`${id} = ANY(${s.openings})` : JOB(table);
  return Prisma.sql`${at(table, f)} AND (${opening} OR ${r ? Prisma.sql`EXISTS (SELECT 1 FROM "Mandate" m WHERE m."openingId" = ${id} AND ${within(r)})` : Prisma.sql`false`})`;
};
/** With the campus drives, which have no opening. Whose those are is asked of the rows, by `campusOf`. */
const jobsOrCampus = (table: "o" | "p", c: Context) => (c.v.staff && !Object.keys(c.f).length ? Prisma.sql`(${Prisma.raw(`${table}."id"`)} IS NULL OR (${jobs(table, c)}))` : jobs(table, c));
/** `round`: the round and person of a campus drive, null for an opening. The same rule as the round's own page (reachesRound). */
async function campusOf<T>(c: Context, rows: T[], round: (r: T) => [round: string, person: string] | null): Promise<T[]> {
  const asked = c.v.staff ? rows.flatMap((r) => { const x = round(r); return x ? [x] : []; }) : [];
  if (!asked.length) return rows;
  const s = sightOf({ ...c.v.staff!, collegeId: null });
  const [rounds, people] = (await Promise.all([
    prisma.driveRound.findMany({ where: { id: { in: [...new Set(asked.map((x) => x[0]))] }, drive: drivesIn(s) }, select: { id: true } }),
    prisma.user.findMany({ where: { AND: [{ id: { in: [...new Set(asked.map((x) => x[1]))] } }, peopleIn(s)] }, select: { id: true } }),
  ])).map((all) => new Set(all.map((x) => x.id)));
  return rows.filter((r) => { const x = round(r); return !x || (rounds.has(x[0]) && people.has(x[1])); });
}
/** A waiting person's id is their round and themself; only those of a campus drive are linked to its round. */
const campusId = (r: { id: string; href: string }): [string, string] | null => (r.href.startsWith("/console/drives/") ? (r.id.split(" ") as [string, string]) : null);
const mandateRows = async (c: Context, only: Prisma.Sql) => (await prisma.$queryRaw<{ id: string; number: number; lender: string; city: string; who: string | null; openOn: Day; targetOn: Day }[]>`
  SELECT m."id", m."number", l."name" AS lender, t."name" AS city, u."name" AS who, m."openOn"::text AS "openOn", m."targetOn"::text AS "targetOn"
  FROM "Mandate" m JOIN "Opening" p ON p."id" = m."openingId" JOIN "FieldItem" l ON l."id" = m."lenderId" JOIN "FieldItem" t ON t."id" = m."cityId" LEFT JOIN "User" u ON u."id" = m."assigneeId" WHERE ${only} AND ${jobs("p", c)}`)
  .map(({ number, lender, city, ...m }) => ({ ...m, what: `${codeOf(number)}, ${lender}, ${city}`, detail: null, href: `/console/mandates/${m.id}` }));
/** Someone in a mandate whose papers are what waits. */
const inMandate = (x: Person, more: string | null) => ({ id: x.id, what: x.name, detail: [codeOf(x.number), more].filter(Boolean).join(", "), who: "HR", href: `/console/mandates/${x.mandateId}/${x.id}` });

const LINES: Line[] = [
  {
    key: "mandates", section: "Hiring", one: "mandate past its target date", many: "mandates past their target date", limit: null, people: false,
    about: "Open, with its target date behind it. One on hold or filled isn’t counted.",
    rows: async (c) => dated(c, "Target", (await mandateRows(c, Prisma.sql`p."state" = 'OPEN' AND m."targetOn" < ${c.v.today}::date AND ${VISITED} < p."places"`)).map(({ openOn: _, targetOn, ...m }) => ({ ...m, since: targetOn }))),
  },
  {
    key: "ungiven", section: "Hiring", one: "mandate without an assignee", many: "mandates without an assignee", limit: null, people: false,
    about: "Given to nobody, or to someone who can’t sign in or work on mandates any more.",
    rows: async (c) => (await mandateRows(c, Prisma.sql`p."state" <> 'CLOSED' AND ${NOT_GIVEN}`)).map(({ openOn, targetOn: _, ...m }) => ({ ...m, who: "HR", since: openOn, word: "Open since", late: false, lateBy: 0 })),
  },
  {
    key: "stages", section: "Hiring", one: "person past a stage’s time, in mandates", many: "people past a stage’s time, in mandates", limit: null, people: false,
    about: "Longer in a stage than the working days it may take. Whoever has no interviewer free is on that line instead.",
    rows: async (c) => {
      const [late, nobody] = await Promise.all([latePeople({ mandates: "all" }, c.v.today, jobs("p", c)), withoutTime(jobs("p", c))]), there = new Set(nobody.map((n) => n.applicationId));
      return late.filter((p) => !there.has(p.id)).map((p) => ({ id: p.id, what: p.name, detail: `${codeOf(p.number)}, ${stageName(p.stage, p.round)}`, who: p.assignee ?? "HR", since: p.since, word: "Since", late: true, lateBy: p.lateBy, href: `/console/mandates/${p.mandateId}/${p.id}` }));
    },
  },
  {
    key: "exceptions", section: "Hiring", one: "exception to answer", many: "exceptions to answer", limit: "exceptions", people: false,
    about: "Someone asks to be let off a rule, for one person in a mandate. Whoever asked can’t answer it.",
    rows: async (c) => {
      const rows = await prisma.$queryRaw<{ id: string; what: string; number: number; rule: string; round: string | null; who: string | null; since: Day; place: string | null }[]>`
        SELECT e."id", a."name" AS what, m."number", e."rule", COALESCE(q."title", ${PAPER_NAME}) AS round, x."name" AS who, ${inZone(Prisma.sql`e."askedAt"`, c)} AS since, p."locationId" AS place
        FROM "FieldException" e JOIN "Application" a ON a."id" = e."applicationId" JOIN "Opening" p ON p."id" = a."openingId" JOIN "Mandate" m ON m."openingId" = p."id" LEFT JOIN "User" x ON x."id" = e."askedById" LEFT JOIN "DriveRound" q ON e."rule" = 'PICTURE:' || q."id"
        WHERE e."answeredAt" IS NULL AND ${jobs("p", c)}`;
      return timed(c, c.limits.exceptions, rows.map(({ number, rule, round, who, ...r }) => ({ ...r, detail: `${codeOf(number)}, ${asked(rule, round)}, asked by ${who ?? "someone"}`, who: "HR", href: "/console/mandates/exceptions" })));
    },
  },
  {
    key: "papers", section: "Hiring", one: "person with papers to check", many: "people with papers to check", limit: null, people: false,
    about: "Accept each paper, or ask for it again. HR who may see offers there opens them.",
    rows: async (c) => (await toCheck({ mandates: "all" }, c.v.today, jobs("p", c))).map((x) => ({ ...inMandate(x, [x.papers && many(x.papers, "paper"), x.samePan && "their PAN is known for someone else"].filter(Boolean).join(", ")), since: x.since, word: "Since", late: false, lateBy: 0 })),
  },
  {
    key: "verifications", section: "Hiring", one: "police verification overdue", many: "police verifications overdue", limit: null, people: false,
    about: "More than 7 days after the offer was accepted. Give more time, hold the joining, or withdraw the offer.",
    rows: async (c) => dated(c, "Due", (await verificationsDue({ mandates: "all" }, c.v.today, jobs("p", c))).filter((x) => x.left < 0).map((x) => ({ ...inMandate(x, null), since: x.dueOn }))),
  },
  {
    key: "expiring", section: "Hiring", one: "paper expired or about to", many: "papers expired or about to", limit: null, people: false,
    about: "Within 30 days, and until a new one is accepted. Someone whose police verification has expired gets no new cases.",
    rows: async (c) => dated(c, "Expires", (await expiring({ mandates: "all" }, c.v.today, jobs("p", c))).map((x) => ({ ...inMandate(x, x.paper), id: `${x.id} ${x.askId}`, since: x.expiresOn }))),
  },
  {
    key: "takenback", section: "Hiring", one: "yes to papers taken back during an offer", many: "yeses to papers taken back during an offer", limit: null, people: false,
    about: "Their papers are deleted. Talk to them, and decide about the offer or the job.",
    rows: async (c) => (await takenBack(c.v.today, jobs("p", c))).map((x) => ({ ...inMandate(x, null), since: x.since, word: "Since", late: false, lateBy: 0 })),
  },
  {
    key: "applicants", section: "Hiring", one: "applicant to answer", many: "applicants to answer", limit: "applicants", people: false,
    about: "Not moved forward, turned down or withdrawn yet.",
    rows: async (c) => timed(c, c.limits.applicants, (await prisma.$queryRaw<(Bare & { place: string | null; job: string })[]>`
      SELECT a."id", a."name" AS what, d."title" AS detail, u."name" AS who, ${inZone(Prisma.sql`a."createdAt"`, c)} AS since, o."locationId" AS place, o."id" AS job
      FROM "Application" a JOIN "Opening" o ON o."id" = a."openingId" JOIN "Drive" d ON d."id" = o."driveId" LEFT JOIN "User" u ON u."id" = o."createdById"
      WHERE a."sameAsId" IS NULL AND a."movedAt" IS NULL AND a."stoppedAt" IS NULL AND a."withdrawnAt" IS NULL AND ${JOB("o")} AND ${jobs("o", c)}`).map(({ job, ...r }) => ({ ...r, href: `/console/openings/${job}/${r.id}` }))),
  },
  {
    key: "rounds", section: "Hiring", one: "person waiting for HR in the rounds", many: "people waiting for HR in the rounds", limit: "rounds", people: false,
    about: "The hiring plan leaves these to you. A filled job counts once, until you close it.",
    rows: async (c) => {
      const { people: all, filled } = await waitingInRounds(c.v.today, Prisma.sql`${JOB("p")} AND ${jobsOrCampus("p", c)}`), people = await campusOf(c, all, campusId), on = (d: Date) => todayIn(c.zone, d);
      const row = ({ id, name, job, round, place, since, href }: Waiting, why: string) => ({ id, what: name, detail: `${job}, ${round}: ${why}`, who: "HR", place, since: on(since), href });
      const past = await Promise.all(people.map(async (p) => {
        if ("why" in p) return [];
        const { place, ...r } = row(p, `past the ${many(p.allowed, "day")} allowed`), n = lateBy(await c.days(place, r.since), r.since, p.allowed, c.v.today);
        return n ? [{ ...r, word: "Since", late: true, lateBy: n }] : [];
      }));
      return [...past.flat(), ...(await timed(c, c.limits.rounds, [
        ...people.flatMap((p) => ("why" in p ? [row(p, WHY[p.why])] : [])),
        ...filled.map((j) => ({ id: j.id, what: j.title, detail: "Every place is filled. Close the job", who: "HR", place: j.place, since: on(j.since), href: `/console/openings/${j.id}/close` })),
      ]))];
    },
  },
  {
    key: "nobody", section: "Hiring", one: "person with no interviewer free", many: "people with no interviewer free", limit: "rounds", people: false,
    about: "The hiring plan keeps looking. Name more interviewers, or set the interview yourself.",
    rows: async (c) => timed(c, c.limits.rounds, (await campusOf(c, await withoutTime(jobsOrCampus("p", c)), campusId)).map(({ name, job, round, why, since, applicationId: _, ...r }) => ({ ...r, what: name, detail: `${job}, ${round}: ${why}`, who: "HR", since: todayIn(c.zone, since) }))),
  },
  {
    key: "times", section: "Hiring", one: "interview time waiting for a yes", many: "interview times waiting for a yes", limit: null, people: false,
    about: "Held for both. An interviewer has one working day to answer, a candidate two. Then the plan asks someone else, or tells you.",
    rows: async (c) => (await campusOf(c, await prisma.$queryRaw<(Bare & { driveId: string; roundId: string; person: string; job: string | null; asked: boolean; answered: boolean })[]>`
      SELECT b."id", s."id" AS person, o."id" AS job, s."name" AS what, d."title" || ', ' || r."title" AS detail, i."name" AS who, ${inZone(Prisma.sql`b."askedAt"`, c)} AS since, r."driveId", r."id" AS "roundId", b."interviewerYesAt" IS NULL AS asked, b."studentYesAt" IS NOT NULL AS answered
      FROM "InterviewBooking" b JOIN "DriveRound" r ON r."id" = b."roundId" JOIN "Drive" d ON d."id" = r."driveId" JOIN "User" s ON s."id" = b."studentId" JOIN "User" i ON i."id" = b."interviewerId"
        LEFT JOIN "Opening" o ON o."driveId" = d."id" WHERE b."status" = 'HELD' AND ${jobsOrCampus("o", c)}`, (r) => (r.job ? null : [r.roundId, r.person]))).map(({ driveId, roundId, person: _, job: __, asked, answered, ...r }) => ({
        ...r, who: !asked ? "The candidate" : answered ? r.who : `${r.who} and the candidate`, word: "Asked on", late: false, lateBy: 0, href: `/console/drives/${driveId}/rounds/${roundId}` })),
  },
  {
    key: "scorecards", section: "Hiring", one: "scorecard missing", many: "scorecards missing", limit: "scorecards", people: false,
    about: "The interview is over and its scorecard isn’t there.",
    rows: async (c) => timed(c, c.limits.scorecards, (await campusOf(c, await prisma.$queryRaw<(Bare & { place: string | null; roundId: string; person: string; job: string | null })[]>`
      SELECT b."id", r."id" AS "roundId", s."id" AS person, o."id" AS job, s."name" AS what, d."title" || ', ' || r."title" AS detail, i."name" AS who, ${inZone(Prisma.sql`b."startsAt"`, c)} AS since, o."locationId" AS place
      FROM "InterviewBooking" b JOIN "DriveRound" r ON r."id" = b."roundId" JOIN "Drive" d ON d."id" = r."driveId" JOIN "User" s ON s."id" = b."studentId" JOIN "User" i ON i."id" = b."interviewerId"
        LEFT JOIN "Opening" o ON o."driveId" = d."id" LEFT JOIN "Scorecard" k ON k."bookingId" = b."id"
      WHERE k."bookingId" IS NULL AND b."status" = 'BOOKED' AND b."startsAt" + b."minutes" * interval '1 minute' < (now() AT TIME ZONE 'UTC') AND ${jobsOrCampus("o", c)}`, (r) => (r.job ? null : [r.roundId, r.person]))).map(({ roundId: _, person: __, job: ___, ...r }) => ({ ...r, href: `/console/interviews/${r.id}` }))),
  },
  {
    key: "jobs", section: "Hiring", one: "job with places to fill", many: "jobs with places to fill", limit: null, people: false,
    about: "Open or paused, with fewer people joined than places. Late once its last day to apply has passed.",
    rows: async (c) => (await prisma.$queryRaw<{ id: string; title: string; who: string | null; places: number; joined: number; opened: Day; lastDay: Day | null }[]>`
      SELECT * FROM (SELECT o."id", d."title", u."name" AS who, o."places", o."lastDay"::text AS "lastDay", ${inZone(Prisma.sql`COALESCE(o."openedAt", o."createdAt")`, c)} AS opened,
          (SELECT count(*)::int FROM "Offer" f WHERE f."driveId" = o."driveId" AND f."state" = 'JOINED') AS joined
        FROM "Opening" o JOIN "Drive" d ON d."id" = o."driveId" LEFT JOIN "User" u ON u."id" = o."createdById" WHERE o."state" IN ('OPEN', 'PAUSED') AND ${JOB("o")} AND ${jobs("o", c)}) j
      WHERE j.joined < j."places"`).flatMap((j) => {
        const row = { id: j.id, what: j.title, detail: `${j.places - j.joined} of ${many(j.places, "place")} to fill`, who: j.who, href: `/console/openings/${j.id}` };
        return j.lastDay ? dated(c, "Last day to apply", [{ ...row, since: j.lastDay }]) : [{ ...row, since: j.opened, word: "Open since", late: false, lateBy: 0 }];
      }),
  },
  {
    key: "approvals", section: "Hiring", one: "offer to approve", many: "offers to approve", limit: "approvals", people: true,
    about: "Sent for approval by someone else, so you may answer.",
    rows: async (c) => {
      const all = await prisma.$queryRaw<(Bare & { place: string; candidateId: string })[]>`
      SELECT o."id", o."candidateId", v."name" AS what, v."title" AS detail, 'You, or another approver' AS who, ${inZone(Prisma.sql`COALESCE(v."submittedAt", o."createdAt")`, c)} AS since, v."locationId" AS place
      FROM ${OFFERS(c)} WHERE o."state" = 'WAITING' AND NOT ${c.v.userId} = ANY(v."editorIds") AND ${mayOffer(c)}`;
      const mine = new Set((all.length ? await yours(c.v.userId, { users: all.map((o) => o.candidateId) }) : []).map((u) => u.id)); // nobody approves whom they referred
      return timed(c, c.limits.approvals, all.filter((o) => !mine.has(o.candidateId)).map(({ candidateId, ...r }) => ({ ...r, href: `/console/offers/${r.id}` })));
    },
  },
  {
    key: "unanswered", section: "Hiring", one: "offer without an answer", many: "offers without an answer", limit: null, people: true,
    about: "Sent, and neither accepted nor declined. Late past the date to answer by.",
    rows: async (c) => dated(c, "Answer by", (await prisma.$queryRaw<Bare[]>`
      SELECT o."id", v."name" AS what, v."title" AS detail, 'The candidate' AS who, o."answerBy"::text AS since
      FROM ${OFFERS(c)} WHERE o."state" = 'SENT' AND o."answerBy" IS NOT NULL AND ${mayOffer(c)}`).map((r) => ({ ...r, href: `/console/offers/${r.id}` }))),
  },
  {
    key: "documents", section: "Onboarding", one: "joiner with documents missing", many: "joiners with documents missing", limit: "documents", people: true,
    about: "Accepted, with a required document not sent, or to be sent again.",
    rows: async (c) => Promise.all((await prisma.$queryRaw<(Bare & { n: number; place: string })[]>`
      SELECT * FROM (SELECT o."id", v."name" AS what, 'The candidate' AS who, j."joinOn"::text AS since, v."locationId" AS place,
          (SELECT count(*)::int FROM jsonb_array_elements(j."documents") a WHERE (a->>'required')::boolean
            AND NOT EXISTS (SELECT 1 FROM "OfferFile" f WHERE f."offerId" = o."id" AND f."kind" = 'DOCUMENT' AND f."documentId" = a->>'id' AND f."review" <> 'AGAIN')) AS n
        FROM ${OFFERS(c)} JOIN "Joining" j ON j."offerId" = o."id" WHERE o."state" = 'ACCEPTED' AND ${mayOffer(c)}) x WHERE x.n > 0`).map(async ({ n, place, ...r }) => ({
        ...r, detail: `${many(n, "document")} missing`, word: "Joins", late: soonBy(await c.days(place, c.v.today), r.since, c.limits.documents, c.v.today), lateBy: pastBy(r.since, c.v.today), href: `/console/offers/${r.id}`,
      }))),
  },
  {
    key: "joining", section: "Onboarding", one: "joining task", many: "joining tasks", limit: null, people: true,
    about: "Not done yet. Each has its own date.",
    rows: async (c) => dated(c, "Due", (await prisma.$queryRaw<(Bare & { offer: string })[]>`
      SELECT k."id", k."name" AS what, v."name" AS detail, ${OWNER(Prisma.sql`m."name"`)} AS who, (j."joinOn" + k."days")::text AS since, o."id" AS offer
      FROM ${OFFERS(c)} JOIN "Joining" j ON j."offerId" = o."id" JOIN "JoiningTask" k ON k."joiningId" = j."id" LEFT JOIN "Employee" q ON q."id" = k."ownerId" LEFT JOIN "Desk" b ON b."id" = k."deskId"
        LEFT JOIN employees_as_of(${c.v.today}::date) e ON e."id" = o."employeeId" LEFT JOIN "Employee" m ON m."id" = CASE WHEN o."employeeId" IS NULL THEN v."managerId" ELSE e."managerId" END
      WHERE o."state" IN ('ACCEPTED', 'JOINED') AND k."doneAt" IS NULL AND ${mayOffer(c)}`).map(({ offer, ...r }) => ({ ...r, href: `/console/offers/${offer}` }))),
  },
  {
    key: "holds", section: "Onboarding", one: "joiner on hold", many: "joiners on hold", limit: "holds", people: true,
    about: "Joining stands still until HR lifts the hold.",
    rows: async (c) => {
      const rows = await prisma.$queryRaw<(Bare & { place: string })[]>`SELECT o."id", v."name" AS what, j."hold" AS detail, 'HR' AS who, ${inZone(Prisma.sql`j."createdAt"`, c)} AS since, v."locationId" AS place
        FROM ${OFFERS(c)} JOIN "Joining" j ON j."offerId" = o."id" WHERE o."state" = 'ACCEPTED' AND j."hold" IS NOT NULL AND ${mayOffer(c)}`;
      // When it was set is in the log: the first time since it was last lifted. A changed reason starts nothing anew.
      const set = new Map(!rows.length ? [] : (await prisma.$queryRaw<{ id: string; on: Day }[]>`
        SELECT l."entityId" AS id, ${inZone(Prisma.sql`min(l."createdAt")`, c)} AS "on" FROM "AuditLog" l WHERE l."action" = 'offer.hold' AND l."entityId" = ANY(${rows.map((r) => r.id)}) AND l."meta"->>'what' = 'set'
          AND NOT EXISTS (SELECT 1 FROM "AuditLog" x WHERE x."action" = 'offer.hold' AND x."entityId" = l."entityId" AND x."meta"->>'what' = 'lifted' AND x."createdAt" > l."createdAt") GROUP BY l."entityId"`).map((l) => [l.id, l.on]));
      return timed(c, c.limits.holds, rows.map((r) => ({ ...r, since: set.get(r.id) ?? r.since, href: `/console/offers/${r.id}` })));
    },
  },
  {
    key: "leave", section: "Time and payroll", one: "leave request to answer", many: "leave requests to answer", limit: "leave", people: true,
    about: "Asked for, or asked to take back.",
    // Its dates, never its kind: some kinds are private.
    rows: async (c) => {
      const asks = await leaveWaiting(c.v, true), back = await lastLogged(c, "leave.cancel.ask", asks.filter((r) => r.cancelFrom).map((r) => r.id));
      return theirs(c, "leave", asks, (r, p) => ({
      id: r.id, what: p.name, detail: r.fromDay === r.toDay ? showDay(r.fromDay) : `${showDay(r.fromDay)} to ${showDay(r.toDay)}`, who: r.agreedBy ? "HR" : p.manager ?? "HR", since: back.get(r.id) ?? r.askedOn, href: "/console/leave" }));
    },
  },
  {
    key: "fixes", section: "Time and payroll", one: "correction or swap to answer", many: "corrections and swaps to answer", limit: "fixes", people: true,
    about: "A day’s times to correct, or a shift two people want to swap.",
    rows: async (c) => {
      const [fixes, swaps] = await Promise.all([fixesFor(c.v, true), swapsFor(c.v, true)]), agreed = await lastLogged(c, "attendance.swap.agree", swaps.map((s) => s.id));
      return (await Promise.all([
        theirs(c, "fixes", fixes, (r, p) => ({ id: r.id, what: p.name, detail: showDay(r.day), who: p.manager ?? "HR", since: r.askedOn, href: "/console/attendance?tab=settle" })),
        theirs(c, "fixes", swaps.map((s) => ({ ...s, employeeId: s.from.id })), (r, p) => ({ id: r.id, what: `${p.name} and ${r.to.name}`, detail: `Swap on ${showDay(r.day)}`, who: p.manager ?? "HR", since: agreed.get(r.id) ?? r.askedOn, href: "/console/attendance?tab=settle" })),
      ])).flat();
    },
  },
  {
    key: "probation", section: "Training and performance", one: "probation to decide", many: "probations to decide", limit: null, people: true,
    about: "Ends within 30 days, or is over.",
    rows: async (c) => { const who = await c.looked(); return dated(c, "Ends", (await probationsDue(c.v)).filter((p) => who.has(p.employeeId)).map((p) => ({ id: p.id, what: p.name, detail: p.viewBy ? `${p.viewBy} has given a view` : null, who: "HR", since: p.endsOn, href: "/console/probation" }))); },
  },
  {
    key: "letters", section: "People", one: "letter asked for", many: "letters asked for", limit: "letters", people: true,
    about: "Someone asked for a letter and waits for it.",
    rows: async (c) => theirs(c, "letters", await letterAsks(c.v), (r, p) => ({ id: r.id, what: p.name, detail: r.template, who: "HR", since: todayIn(c.zone, r.createdAt), href: "/console/letters" })),
  },
  {
    key: "policies", section: "People", one: "policy not accepted", many: "policies not accepted", limit: null, people: true,
    about: "One for each person and policy. Late past the policy’s own date.",
    rows: async (c) => {
      const who = await c.looked();
      return (await acceptances({ ...c.v, reports: [] })).filter((r) => r.state !== "accepted" && who.has(r.employeeId)).map((r) => ({
        id: `${r.employeeId} ${r.policyId}`, what: r.name, detail: r.policy, who: r.name, since: r.due ?? c.v.today, word: "Due", late: r.state === "late", lateBy: r.state === "late" && r.due ? pastBy(r.due, c.v.today) : 0, href: `/console/policies/${r.policyId}` }));
    },
  },
  {
    key: "items", section: "People", one: "item not confirmed", many: "items not confirmed", limit: null, people: true,
    about: `Handed out, and the person hasn’t said they have it. Late after ${PATIENCE} working days.`,
    rows: async (c) => {
      const [who, items] = await Promise.all([c.looked(), unconfirmed(c.v)]);
      return Promise.all(items.flatMap((i) => { const p = who.get(i.holderId); return p ? [{ i, p }] : []; }).map(async ({ i, p }) => ({
        id: i.id, what: p.name, detail: `${i.kind} ${i.tag}`, who: p.name, since: i.on, word: "Since", late: i.late, lateBy: i.late ? Math.max(1, lateBy(await c.days(p.locationId, i.on), i.on, PATIENCE, c.v.today)) : 0,
        href: c.v.scope === "all" ? `/console/assets/${i.id}` : `/my/desk/items/${i.id}` })));
    },
  },
  {
    key: "questions", section: "People", one: "question open", many: "questions open", limit: null, people: true,
    about: "Asked at a desk and not closed. Private ones are counted only for those who may read them.",
    rows: async (c) => {
      const [who, open] = await Promise.all([c.looked(), openQuestions(c.v)]);
      return open.filter((q) => who.has(q.askerId)).map((q) => ({
        id: q.id, private: q.private, what: who.get(q.askerId)!.name, detail: q.kind, who: q.answerer ?? q.desk, since: q.due ?? q.askedOn, word: q.due ? "Due" : "Waits for them since", late: q.late, lateBy: q.late ? pastBy(q.due!, c.v.today) : 0,
        href: c.v.scope === "all" ? `/console/desks/questions/${q.id}` : `/my/desk/questions/${q.id}` }));
    },
  },
  {
    key: "resignations", section: "Exit", one: "resignation to answer", many: "resignations to answer", limit: "resignations", people: true,
    about: "Someone resigned, and the last day isn’t confirmed.",
    rows: async (c) => theirs(c, "resignations", await prisma.$queryRaw<{ id: string; employeeId: string; since: Day; asked: Day | null }[]>`
      SELECT e."id", p."employeeId", ${inZone(Prisma.sql`e."createdAt"`, c)} AS since, e."askedLastDay"::text AS asked FROM "Exit" e JOIN "EmploymentPeriod" p ON p."id" = e."periodId" WHERE e."state" = 'ASKED' AND e."kind" = 'RESIGNED'`,
      (r, p) => ({ id: r.id, what: p.name, detail: r.asked && `Asked for ${showDay(r.asked)} as the last day`, who: "HR", since: r.since, href: `/console/exits/${r.id}` })),
  },
  {
    key: "exits", section: "Exit", one: "exit task", many: "exit tasks", limit: null, people: true,
    about: "Not done yet, things to give back to a desk included. Each has its own date.",
    rows: async (c) => {
      const who = await c.looked();
      const [tasks, confirmed] = await Promise.all([
        prisma.$queryRaw<Task[]>`SELECT k."id", k."name" AS task, ${OWNER(Prisma.sql`NULL::text`)} AS owner, k."owner" = 'MANAGER' AS managed, (p."lastDay" + k."days")::text AS due, '/console/exits/' || e."id" AS href, p."employeeId"
          FROM "ExitTask" k JOIN "Exit" e ON e."id" = k."exitId" JOIN "EmploymentPeriod" p ON p."id" = e."periodId" LEFT JOIN "Employee" q ON q."id" = k."ownerId" LEFT JOIN "Desk" b ON b."id" = k."deskId"
          WHERE k."doneAt" IS NULL AND e."state" = 'CONFIRMED' AND p."lastDay" IS NOT NULL`,
        prisma.$queryRaw<{ id: string; employeeId: string; lastDay: Day; again: Day | null }[]>`SELECT e."id", p."employeeId", p."lastDay"::text AS "lastDay", (SELECT min(n."joinedOn")::text FROM "EmploymentPeriod" n WHERE n."employeeId" = p."employeeId" AND n."joinedOn" > p."lastDay") AS again
          FROM "Exit" e JOIN "EmploymentPeriod" p ON p."id" = e."periodId" WHERE e."state" = 'CONFIRMED' AND p."lastDay" IS NOT NULL`,
      ]);
      const leavers = confirmed.filter((e) => who.has(e.employeeId)), held = await heldBy([...new Set(leavers.map((e) => e.employeeId))]);
      // What a desk still waits for is a task too, as on the exit's own page. Things given in a later job aren't this exit's.
      const desks = leavers.flatMap((e) => [...Map.groupBy((held.get(e.employeeId) ?? []).filter((h) => !e.again || h.since < e.again), (h) => h.deskId)].map(([desk, things]) => ({
        id: `${e.id} ${desk}`, what: `Return ${many(things.length, "item")} to ${things[0].desk}`, detail: who.get(e.employeeId)!.name, who: things[0].desk, since: e.lastDay, href: `/console/exits/${e.id}` })));
      return dated(c, "Due", [...tasks.flatMap((k) => { const p = who.get(k.employeeId); return p ? [{ id: k.id, what: k.task, detail: p.name, who: k.owner === OWNERS.MANAGER ? p.manager ?? k.owner : k.owner, since: k.due, href: k.href }] : []; }), ...desks]);
    },
  },
  {
    key: "signins", section: "Exit", one: "sign-in still open", many: "sign-ins still open", limit: null, people: true,
    about: "Their last day has passed and an account of theirs, or one with their work email, is still active.",
    rows: async (c) => {
      const left = [...(await c.looked()).values()].filter((p) => p.status === "left" && p.lastDay);
      const open = await prisma.user.findMany({
        where: { active: true, OR: [{ id: { in: left.flatMap((p) => p.userId ?? []) } }, { employee: null, email: { in: left.flatMap((p) => p.workEmail?.toLowerCase() ?? []) } }] }, select: { id: true, email: true } });
      const ids = new Set(open.map((u) => u.id)), emails = new Set(open.map((u) => u.email)), theirOwn = left.filter((p) => ids.has(p.userId ?? "") || emails.has(p.workEmail?.toLowerCase() ?? ""));
      const exits = new Map((await prisma.exit.findMany({ where: { state: "CONFIRMED", period: { employeeId: { in: theirOwn.map((p) => p.id) } } }, orderBy: { createdAt: "asc" }, select: { id: true, period: { select: { employeeId: true } } } })).map((e) => [e.period.employeeId, e.id]));
      return dated(c, "Left", theirOwn.map((p) => ({ id: p.id, what: p.name, detail: null, who: "HR", since: p.lastDay!, href: exits.has(p.id) ? `/console/exits/${exits.get(p.id)}` : `/console/employees/${p.id}` })));
    },
  },
];

/** Those of `rows` that belong to someone the reader looks after, each late after the working days of that person's place. */
async function theirs<T extends { employeeId: string }>(c: Context, limit: LimitKey, rows: T[], row: (r: T, p: Looked) => Bare): Promise<Row[]> {
  if (!rows.length) return [];
  const who = await c.looked();
  return timed(c, c.limits[limit], rows.flatMap((r) => { const p = who.get(r.employeeId); return p ? [{ ...row(r, p), place: p.locationId }] : []; }));
}

/** What is late first, and the oldest first within it (D6). */
export const inOrder = (a: Row, b: Row) => Number(b.late) - Number(a.late) || a.since.localeCompare(b.since) || a.id.localeCompare(b.id);

/** How old a line's oldest item is; the first date where all are still to come. */
export const oldest = (rows: { since: Day }[], today: Day) => {
  const first = rows.reduce((a, r) => (r.since < a ? r.since : a), rows[0].since);
  return `${first <= today ? "Oldest" : "First"}: ${first === today ? "today" : showDay(first)}`;
};

/** How late, in the days its limit counts: working ones where it waits for an answer, calendar ones past a date. */
export const howLate = (r: Row) => (!r.late ? "" : !r.lateBy ? "Late" : `${r.lateBy.toLocaleString("en-IN")} ${r.word === "Since" ? "working " : ""}day${r.lateBy === 1 ? "" : "s"} late`);

/** Whose each line is, for a company-made role (ADR-016). Empty: only HR answers it, so nobody else is told. */
const OF: Record<LineKey, Module[]> = {
  mandates: ["FIELD"], ungiven: ["FIELD"], stages: ["FIELD"], exceptions: [], papers: ["FIELD"], verifications: ["FIELD"], expiring: ["FIELD"], takenback: ["FIELD"],
  applicants: ["OPENINGS"], rounds: ["CAMPUS", "OPENINGS"], nobody: ["CAMPUS", "OPENINGS", "FIELD"], times: ["CAMPUS", "OPENINGS"], scorecards: ["INTERVIEWS"], jobs: ["OPENINGS"],
  approvals: [], unanswered: ["OFFERS"], documents: ["JOINING"], joining: ["JOINING"], holds: ["JOINING"], leave: [], fixes: [], probation: ["PROBATION"],
  letters: ["LETTERS"], policies: ["LETTERS"], items: ["ASSETS"], questions: ["ASSETS"], resignations: [], exits: ["EXITS"], signins: ["EXITS"],
};
const PERSONAL: LineKey[] = ["papers", "verifications", "expiring", "takenback"];
const theirsToSee = (u: NonNullable<Viewer["staff"]>, key: LineKey) => OF[key].some((m) => may(u, m, "SEE")) && (!PERSONAL.includes(key) || tick(u, "PAPERS"));

/** The lines this reader has: without employees to look after, the hiring ones only; a company-made role those of its modules. */
export const linesFor = (v: Viewer): Line[] => LINES.filter((l) => (!l.people || v.scope !== null) && (!v.staff || theirsToSee(v.staff, l.key)));

/** The reader of a dashboard. Whose employees a company-made role looks after is the same in each of its modules, so any that has some will do. */
export const homeViewer = (u: Pick<SessionUser, "id" | "role" | "email" | "staff">, on?: Day): Promise<Viewer> =>
  viewerFor(u, on, LINES.filter((l) => l.people).flatMap((l) => OF[l.key]).find((m) => may(u, m, "SEE")));

/** One line within a context already made, in no order. None for a reader who doesn't have it. */
export const lineRows = async (c: Context, key: LineKey): Promise<Row[]> => linesFor(c.v).find((l) => l.key === key)?.rows(c) ?? [];

export async function rowsOf(v: Viewer, key: LineKey, f: Places): Promise<Row[]> {
  const line = linesFor(v).find((l) => l.key === key);
  return line ? (await line.rows(await contextFor(v, f))).sort(inOrder) : [];
}

/** Every line with something open. One that fails has no rows to show, and doesn't take the others with it. */
export async function homeFor(v: Viewer, f: Places, lines = linesFor(v)): Promise<{ line: Line; rows: Row[] | null }[]> {
  const c = await contextFor(v, f), done = await Promise.allSettled(lines.map((l) => l.rows(c)));
  return done.flatMap((r, i): { line: Line; rows: Row[] | null }[] => {
    if (r.status === "fulfilled") return r.value.length ? [{ line: lines[i], rows: r.value.sort(inOrder) }] : [];
    console.error("[home] a line failed", lines[i].key, r.reason instanceof Error ? r.reason.name : "");
    return [{ line: lines[i], rows: null }];
  });
}
