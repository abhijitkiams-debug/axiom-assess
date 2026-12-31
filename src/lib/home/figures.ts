/**
 * How we are doing: figures with their last 12 months, and the hiring funnel (hr-home FR-B4, FR-B5). A figure is worked out from the rows its page
 * lists, never by a second question. People come from `moves`, as on the Exits page; the funnel's steps from the job page's own rules.
 * The window can't go further back: an offer that ended is deleted after 12 months.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { moves, type Move } from "../exit/numbers";
import { offerWhere } from "../offers/access";
import { passedSql, stepSql } from "../openings/applicants";
import { companyZone, PAGE, type Viewer } from "../people/access";
import { addDays, type Day } from "../people/fields";
import { at, type Places } from "./lines";

export type FigureKey = "open" | "hired" | "days" | "accepted" | "headcount" | "joined" | "left" | "attrition";
export type FigureRow = { id: string; what: string; detail: string | null; on: Day | null; note: string | null; href: string };
type Counted = { rows: FigureRow[]; value: number | null };
/** Without a month: now, or the whole window. */
type Of = (month?: string) => Counted | Promise<Counted>;
type Context = { v: Viewer; f: Places; zone: string; from: Day; people: (month?: string) => ReturnType<typeof moves> };
type Def = { key: FigureKey; group: "Hiring" | "People"; label: string; how: string; unit: "" | "%"; people: boolean; load: (c: Context) => Promise<Of> };
export type Figure = Pick<Def, "key" | "group" | "label" | "how" | "unit"> & { value: string; months: { month: string; value: number | null }[] };

const monthEnd = (month: string): Day => addDays(`${addDays(`${month}-28`, 4).slice(0, 7)}-01`, -1);
/** The first day of the month eleven months ago. */
const windowFrom = (today: Day): Day => { const d = new Date(`${today.slice(0, 7)}-01`); d.setUTCMonth(d.getUTCMonth() - 11); return d.toISOString().slice(0, 10); };
export function monthsTo(today: Day): string[] {
  const months: string[] = [];
  for (let m = windowFrom(today).slice(0, 7); m <= today.slice(0, 7); m = addDays(`${m}-28`, 4).slice(0, 7)) months.push(m);
  return months;
}

async function contextFor(v: Viewer, f: Places): Promise<Context> {
  const known = new Map<string | undefined, ReturnType<typeof moves>>(), from = windowFrom(v.today);
  return { v, f, from, zone: await companyZone(), people: (month) => {
    const m = known.get(month) ?? moves(v, { ...f, ...(month ? { from: `${month}-01`, to: monthEnd(month) } : { from, to: v.today }) });
    known.set(month, m);
    return m;
  } };
}

const inZone = (column: Prisma.Sql, c: Context) => Prisma.sql`(${column} AT TIME ZONE 'UTC' AT TIME ZONE ${c.zone})::date`;
const byDay = (a: FigureRow, b: FigureRow) => (a.on ?? "").localeCompare(b.on ?? "") || a.id.localeCompare(b.id);
/** Of rows that each happened on a day: those in the window up to today, or in one month of it. */
const happened = <T extends FigureRow>(c: Context, all: T[], value: (rows: T[]) => number | null): Of => {
  const rows = all.filter((r) => r.on! >= c.from && r.on! <= c.v.today).sort(byDay);
  return (month) => { const some = month ? rows.filter((r) => r.on!.startsWith(month)) : rows; return { rows: some, value: value(some) }; };
};
/** The middle one; a half goes to the even day, as the database rounds it on the job's page. */
const middle = (days: number[]) => {
  if (!days.length) return null;
  const d = days.toSorted((a, b) => a - b), m = (d[Math.floor((d.length - 1) / 2)] + d[Math.ceil((d.length - 1) / 2)]) / 2, low = Math.floor(m);
  return m === low ? m : low + (low % 2);
};
const person = (m: Move, note: string | null = null): FigureRow => ({ id: m.periodId, what: m.name, detail: m.number, on: m.day, note, href: m.exitId ? `/console/exits/${m.exitId}` : `/console/employees/${m.employeeId}` });

const FIGURES: Def[] = [
  {
    key: "open", group: "Hiring", label: "Places open", unit: "", people: false,
    how: "Places less the people who joined, or in a mandate made their first visit, for jobs open or paused. Past months are approximate: Axiom knows when a job first opened and last closed, not each pause or change of places.",
    load: async (c) => {
      const jobs = await prisma.$queryRaw<{ id: string; title: string; places: number; opened: Day; closed: Day | null; joined: Day[] }[]>`
        SELECT o."id", d."title", o."places", ${inZone(Prisma.sql`o."openedAt"`, c)}::text AS opened, CASE WHEN o."state" = 'CLOSED' THEN ${inZone(Prisma.sql`o."closedAt"`, c)}::text END AS closed,
          CASE WHEN m."id" IS NOT NULL THEN ARRAY(SELECT i."on"::text FROM "FirstVisit" i WHERE i."mandateId" = m."id" AND NOT EXISTS (SELECT 1 FROM "Replacement" b WHERE b."offerId" = i."offerId"))
          ELSE ARRAY(SELECT COALESCE(j."joinOn", v."joinOn")::text FROM "Offer" f JOIN "OfferVersion" v ON v."offerId" = f."id" AND v."number" = f."live" LEFT JOIN "Joining" j ON j."offerId" = f."id" WHERE f."driveId" = o."driveId" AND f."state" = 'JOINED') END AS joined
        FROM "Opening" o JOIN "Drive" d ON d."id" = o."driveId" LEFT JOIN "Mandate" m ON m."openingId" = o."id" WHERE o."openedAt" IS NOT NULL AND o."state" <> 'DRAFT' AND ${at("o", c.f)} ORDER BY o."openedAt", o."id"`;
      return (month) => {
        // Now is now: someone marked joined counts, whatever their date.
        const end = month && month < c.v.today.slice(0, 7) ? monthEnd(month) : null;
        const open = jobs.filter((j) => (end ? j.opened <= end && (!j.closed || j.closed > end) : !j.closed)).map((j) => ({ ...j, left: j.places - j.joined.filter((on) => !end || on <= end).length })).filter((j) => j.left > 0);
        return { value: open.reduce((n, j) => n + j.left, 0), rows: open.map((j) => ({ id: j.id, what: j.title, detail: null, on: j.opened, note: `${j.left} of ${j.places} place${j.places === 1 ? "" : "s"}`, href: `/console/openings/${j.id}` })) };
      };
    },
  },
  {
    key: "hired", group: "Hiring", label: "Joined through hiring", unit: "", people: true,
    how: "Offers whose person joined, by the day they joined, over the last 12 months.",
    load: async (c) => happened(c, (await prisma.$queryRaw<{ id: string; what: string; detail: string; on: Day }[]>`
      SELECT o."id", v."name" AS what, v."title" AS detail, COALESCE(j."joinOn", v."joinOn")::text AS "on" FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live" LEFT JOIN "Joining" j ON j."offerId" = o."id"
      WHERE o."state" = 'JOINED' AND ${offerWhere(c.v)} AND ${at("v", c.f)}`).map((r) => ({ ...r, note: null, href: `/console/offers/${r.id}` })), (rows) => rows.length),
  },
  {
    key: "days", group: "Hiring", label: "Days to a yes", unit: "", people: false,
    how: "From the job first opening to a person’s first yes. The middle one of those who said yes in the last 12 months.",
    load: async (c) => happened(c, (await prisma.$queryRaw<{ id: string; what: string; detail: string; on: Day; days: number; job: string }[]>`
      SELECT a."id", a."name" AS what, d."title" AS detail, o."id" AS job, ${inZone(Prisma.sql`y.yes`, c)}::text AS "on", floor(extract(epoch FROM y.yes - o."openedAt") / 86400)::int AS days
      FROM (SELECT f."driveId", f."candidateId", min(w."answeredAt") AS yes FROM "Offer" f JOIN "OfferVersion" w ON w."offerId" = f."id" AND w."answer" IN ('ACCEPTED', 'PAPER') GROUP BY 1, 2) y
        JOIN "Opening" o ON o."driveId" = y."driveId" JOIN "Drive" d ON d."id" = o."driveId" JOIN "Application" a ON a."openingId" = o."id" AND a."userId" = y."candidateId" AND a."sameAsId" IS NULL
      WHERE o."openedAt" IS NOT NULL AND ${at("o", c.f)}`).map(({ job, ...r }) => ({ ...r, note: `${r.days} day${r.days === 1 ? "" : "s"}`, href: `/console/openings/${job}/${r.id}` })), (rows) => middle(rows.map((r) => r.days))),
  },
  {
    key: "accepted", group: "Hiring", label: "Offers accepted", unit: "%", people: true,
    how: "Yes, as a share of yes, no and offers that ran out, over the last 12 months. An offer still waiting for its answer isn’t counted.",
    load: async (c) => happened(c, (await prisma.$queryRaw<{ id: string; what: string; detail: string; on: Day; note: string }[]>`
      SELECT * FROM (SELECT o."id", v."name" AS what, v."title" AS detail,
          CASE WHEN y.yes IS NOT NULL THEN 'Yes' WHEN o."state" = 'DECLINED' THEN 'No' WHEN o."state" = 'EXPIRED' OR (o."state" = 'SENT' AND o."answerBy" < ${c.v.today}::date) THEN 'Ran out' END AS note,
          (CASE WHEN y.yes IS NOT NULL THEN ${inZone(Prisma.sql`y.yes`, c)} WHEN o."state" = 'DECLINED' THEN ${inZone(Prisma.sql`o."endedAt"`, c)} ELSE o."answerBy" + 1 END)::text AS "on"
        FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live" LEFT JOIN LATERAL (SELECT min(w."answeredAt") AS yes FROM "OfferVersion" w WHERE w."offerId" = o."id" AND w."answer" IN ('ACCEPTED', 'PAPER')) y ON true
        WHERE ${offerWhere(c.v)} AND ${at("v", c.f)}) x WHERE x.note IS NOT NULL`).map((r) => ({ ...r, href: `/console/offers/${r.id}` })), (rows) => (rows.length ? Math.round((rows.filter((r) => r.note === "Yes").length / rows.length) * 100) : null)),
  },
  {
    key: "headcount", group: "People", label: "Headcount", unit: "", people: true,
    how: "Everyone who works here, counted at the end of each month where they were that day.",
    load: async (c) => async (month) => { const m = await c.people(month); return { value: m.end, rows: m.atEnd.map((r) => person({ ...r, exitId: null })) }; },
  },
  {
    key: "joined", group: "People", label: "Joined", unit: "", people: true,
    how: "Everyone whose first day fell in the last 12 months, hired here or added by HR.",
    load: async (c) => async (month) => { const m = await c.people(month); return { value: m.joined.length, rows: m.joined.map((r) => person({ ...r, exitId: null })) }; },
  },
  {
    key: "left", group: "People", label: "Left", unit: "", people: true,
    how: "Everyone whose last day fell in the last 12 months and has passed.",
    load: async (c) => async (month) => { const m = await c.people(month); return { value: m.left.length, rows: m.left.map((r) => person(r)) }; },
  },
  {
    key: "attrition", group: "People", label: "Attrition", unit: "%", people: true,
    how: "Those who left in the last 12 months, as a share of the average of the headcount at the start and now. Each month by its own headcount.",
    load: async (c) => async (month) => { const m = await c.people(month); return { value: m.share, rows: m.left.map((r) => person(r)) }; },
  },
];

const figuresOf = (v: Viewer) => FIGURES.filter((d) => !d.people || v.scope !== null);
export const figureFor = (v: Viewer, key: string) => figuresOf(v).find((d) => d.key === key) ?? null;
export const showValue = (value: number | null, unit: string) => (value === null ? "–" : `${value}${unit}`);

/** Every figure the reader has. One that fails says so and doesn't take the others with it. */
export async function figuresFor(v: Viewer, f: Places): Promise<(Figure | { key: FigureKey; group: Def["group"]; label: string; failed: true })[]> {
  const c = await contextFor(v, f), defs = figuresOf(v), months = monthsTo(v.today);
  const done = await Promise.allSettled(defs.map(async ({ load, people: _, ...d }): Promise<Figure> => {
    const of = await load(c), [now, ...past] = await Promise.all([of(), ...months.map((m) => of(m))]);
    return { ...d, value: showValue(now.value, d.unit), months: months.map((month, i) => ({ month, value: past[i].value })) };
  }));
  return done.map((r, i) => {
    if (r.status === "fulfilled") return r.value;
    console.error("[home] a figure failed", defs[i].key, r.reason instanceof Error ? r.reason.name : "");
    return { key: defs[i].key, group: defs[i].group, label: defs[i].label, failed: true };
  });
}

export async function figureRows(v: Viewer, key: FigureKey, f: Places, month?: string): Promise<FigureRow[]> {
  const d = figureFor(v, key);
  return d ? (await (await d.load(await contextFor(v, f)))(month)).rows : [];
}

/** One figure's own page: its value now and each month, and the rows of the month chosen. */
export async function figurePage(v: Viewer, key: FigureKey, f: Places, month?: string) {
  const d = figureFor(v, key)!, of = await d.load(await contextFor(v, f)), all = monthsTo(v.today);
  const [now, ...past] = await Promise.all([of(), ...all.map((m) => of(m))]);
  return { now: showValue(now.value, d.unit), months: all.map((m, i) => ({ month: m, value: showValue(past[i].value, d.unit) })), rows: (month ? past[all.indexOf(month)] : now).rows };
}

/* ------------------------------ The funnel ------------------------------ */

export type FunnelQuery = Places & { job?: string; source?: string; createdBy?: string };
export type Step = { step: string; label: string; total: number };

/** One line per person who applied for a job open now, with the job's rounds in order: jobs name theirs differently, so they are counted by place. */
const people = (x: FunnelQuery) => Prisma.sql`SELECT a.*, o.rounds, o."title" FROM "Application" a JOIN (
    SELECT o."id", d."title", ARRAY(SELECT r."id" FROM "DriveRound" r WHERE r."driveId" = o."driveId" ORDER BY r."order", r."id") AS rounds FROM "Opening" o JOIN "Drive" d ON d."id" = o."driveId"
    WHERE o."state" IN ('OPEN', 'PAUSED') AND ${at("o", x)} ${x.job ? Prisma.sql`AND o."id" = ${x.job}` : Prisma.empty} ${x.createdBy ? Prisma.sql`AND o."createdById" = ${x.createdBy}` : Prisma.empty}) o ON o."id" = a."openingId"
  WHERE a."sameAsId" IS NULL ${x.source ? Prisma.sql`AND a."source" = ${x.source}` : Prisma.empty}`;
const LATER = [["offered", "Offered"], ["accepted", "Accepted"], ["joined", "Joined"]] as const;
const sqlOf = (step: string) => (step.startsWith("passed:") ? passedSql(Prisma.sql`a.rounds[${Number(step.slice(7))}::int]`) : stepSql(step));

export async function funnel(x: FunnelQuery): Promise<Step[]> {
  const [{ most }] = await prisma.$queryRaw<{ most: number }[]>`SELECT COALESCE(max(cardinality(a.rounds)), 0)::int AS most FROM (${people(x)}) a`;
  const steps = [["", "Applied"], ["moved", "Moved forward"], ...Array.from({ length: most }, (_, i) => [`passed:${i + 1}`, `Passed round ${i + 1}`]), ...LATER];
  const [{ n }] = await prisma.$queryRaw<{ n: number[] }[]>`SELECT ARRAY[${Prisma.join(steps.map(([s]) => Prisma.sql`count(*) FILTER (WHERE ${sqlOf(s)})::int`))}] AS n FROM (${people(x)}) a`;
  return steps.map(([step, label], i) => ({ step, label, total: n[i] }));
}

/** Who a number of the funnel counts, a page at a time, the latest first. */
export async function funnelRows(x: FunnelQuery, step: string, page: number): Promise<FigureRow[]> {
  if (!/^(moved|passed:[1-9]\d?|offered|accepted|joined)?$/.test(step)) return [];
  const rows = await prisma.$queryRaw<{ id: string; name: string; title: string; source: string; job: string; at: Date }[]>`
    SELECT a."id", a."name", a."title", a."source", a."openingId" AS job, a."createdAt" AS at FROM (${people(x)}) a WHERE ${sqlOf(step)} ORDER BY a."createdAt" DESC, a."id" LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`;
  const zone = new Intl.DateTimeFormat("en-CA", { timeZone: await companyZone() });
  return rows.map((r) => ({ id: r.id, what: r.name, detail: r.title, on: zone.format(r.at), note: r.source, href: `/console/openings/${r.job}/${r.id}` }));
}

/** What the funnel can be narrowed to: jobs open now, where people heard of them, and who made them. */
export async function funnelChoices() {
  const [jobs, sources] = await Promise.all([
    prisma.$queryRaw<{ id: string; name: string; by: string; who: string }[]>`SELECT o."id", d."title" AS name, u."id" AS by, u."name" AS who FROM "Opening" o JOIN "Drive" d ON d."id" = o."driveId" JOIN "User" u ON u."id" = o."createdById" WHERE o."state" IN ('OPEN', 'PAUSED') ORDER BY d."title", o."id"`,
    prisma.$queryRaw<{ source: string }[]>`SELECT DISTINCT a."source" FROM "Application" a JOIN "Opening" o ON o."id" = a."openingId" WHERE o."state" IN ('OPEN', 'PAUSED') ORDER BY 1`,
  ]);
  const creators = [...new Map(jobs.map((j) => [j.by, { id: j.by, name: j.who }])).values()].sort((a, b) => a.name.localeCompare(b.name));
  return { jobs: jobs.map((j) => ({ id: j.id, name: j.name })), sources: sources.map((s) => s.source), creators };
}
