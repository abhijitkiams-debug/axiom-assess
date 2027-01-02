/**
 * Rosters (time-and-exit FR-C7, DESIGN section 7): a manager or HR fills a team's week from the pattern, changes days and publishes it. From then
 * on it is the calendar (time/timeline.ts). Only days from today on change: what has passed is corrected or settled, not rostered again.
 * Two people swap a day once both agree and someone above them approves. Nobody rosters or approves for themselves (BR-1).
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { leaveWrite, why } from "../leave/entries";
import { answerers, mayAnswer, recount } from "../leave/requests";
import { inScope, peopleWhere, type Viewer } from "../people/access";
import { Refused, type Tx } from "../people/changes";
import { addDays, isDay, toDay, todayIn, type Day } from "../people/fields";
import { OURS } from "../people/ours";
import { isUniqueViolation } from "../students";
import { eachDay, workOn } from "../time/calendar";
import { timelines, type Db, type Timeline } from "../time/timeline";
import { saysShift, type ShiftOf } from "./day";
import { strain, weekOf } from "./limits";
import type { Who } from "./views";

const AHEAD = 26 * 7, SHOWN = 28; // days
const MOST = 500; // changes in one save
export const ROSTER_PAGE = 50;
export const NOBODY = "none"; // the team of those with no manager
const noTeam = () => new Refused("That team was not found.");
const changed = () => new Refused("This week was changed meanwhile. Look at the days marked, then save again.");
const log = (tx: Tx, v: Viewer, action: string, entity: string, entityId: string, meta: Prisma.InputJsonObject) => tx.auditLog.create({ data: { actorId: v.userId, action: `attendance.${action}`, entity, entityId, meta } });

type Shift = ShiftOf & { id: string; name: string };
type Row = { work: number; shiftId: string | null };
const says = (r: Row, shifts: Map<string, Shift>) => {
  if (!r.work) return "Day off";
  const s = shifts.get(r.shiftId ?? "");
  return `${s ? `${s.name}, ${saysShift(s)}` : "Working"}${r.work === 1 ? ", half the day" : ""}`;
};
const shiftsOf = async (db: Db): Promise<Shift[]> => db.shift.findMany({ orderBy: [{ startsAt: "asc" }, { name: "asc" }], select: { id: true, name: true, startsAt: true, endsAt: true, breakMinutes: true, grace: true } });

/* ------------------------------ Teams ------------------------------ */

/** People the viewer may make rosters for: those under them, and those HR looks after. An agency's people are not on ours. */
const mine = (v: Viewer) => Prisma.sql`t."status" <> 'left' AND ${OURS} AND NOT (t."id" = ANY(${v.selves})) AND (t."id" = ANY(${v.reports}) OR (${!!v.scope} AND ${peopleWhere(v, "full")}))`;

/** A team is whoever reports to one manager; the viewer's own comes first. */
export async function rosterTeams(v: Viewer): Promise<{ id: string; name: string; people: number }[]> {
  if (!v.scope && !v.reports.length) return [];
  const rows = await prisma.$queryRaw<{ id: string | null; name: string | null; people: number }[]>`
    SELECT m."id", m."name", count(*)::int AS people FROM employees_as_of(${v.today}::date) t LEFT JOIN "Employee" m ON m."id" = t."managerId"
    WHERE ${mine(v)} GROUP BY m."id", m."name" ORDER BY m."id" = ${v.employeeId} DESC NULLS LAST, m."name" NULLS LAST, m."id"`;
  return rows.map((r) => ({ id: r.id ?? NOBODY, name: r.name ?? "People with no manager", people: r.people }));
}
async function teamOf(v: Viewer, lead: string): Promise<Who[]> {
  const people = (v.scope || v.reports.length) && isId(lead) ? await prisma.$queryRaw<Who[]>`
    SELECT t."id", t."number", t."name" FROM employees_as_of(${v.today}::date) t
    WHERE ${mine(v)} AND ${lead === NOBODY ? Prisma.sql`t."managerId" IS NULL` : Prisma.sql`t."managerId" = ${lead}`} ORDER BY t."name", t."id"` : [];
  if (!people.length) throw noTeam();
  return people;
}
function checkWeek(v: Viewer, monday: Day) {
  if (!isDay(monday) || weekOf(monday) !== monday) throw new Refused("Choose a week by its Monday.");
  if (monday > addDays(v.today, AHEAD)) throw new Refused("That week is too far ahead.");
}
/** The Monday of the week asked for in the address: this one unless it names a day, and never one too far ahead. */
export function weekAsked(v: Viewer, day: unknown): Day {
  const monday = weekOf(isDay(day) ? day : v.today), last = weekOf(addDays(v.today, AHEAD));
  return monday > last ? last : monday;
}
const within = (monday: Day, from = monday) => ({ gte: new Date(from > monday ? from : monday), lte: new Date(addDays(monday, 6)) });

/* ------------------------------ A week ------------------------------ */

export type Cell = Row & {
  day: Day; here: boolean; open: boolean; // open: may still be changed
  state: "none" | "draft" | "published"; changed: boolean; holiday?: string; leave: number; // halves
  key: string; // what the page saw, sent back with a change
};
export type RosterRow = Who & { days: Cell[]; warn: string[] };
export type Week = { monday: Day; total: number; drafts: number; empty: number; shifts: Shift[]; rows: RosterRow[] };
const keyOf = (r: (Row & { publishedAt: Date | null }) | undefined) => (r ? `${r.work}:${r.shiftId ?? ""}:${r.publishedAt ? 1 : 0}` : "");

/** `drafts`: days of the whole team that wait to be published. `empty`: those nobody has filled. */
export async function rosterWeek(v: Viewer, lead: string, monday: Day, page = 1): Promise<Week> {
  checkWeek(v, monday);
  const team = await teamOf(v, lead), ids = team.map((p) => p.id), some = team.slice((page - 1) * ROSTER_PAGE, page * ROSTER_PAGE), days = eachDay(monday, addDays(monday, 6));
  const [{ people }, rows, away, shifts] = await Promise.all([
    timelines(prisma, ids, v.today, { rostersFrom: monday }),
    prisma.rosterDay.findMany({ where: { employeeId: { in: ids }, day: within(monday) } }),
    prisma.leaveDay.findMany({ where: { employeeId: { in: some.map((p) => p.id) }, day: within(monday), request: { state: "APPROVED" } }, select: { employeeId: true, day: true } }),
    shiftsOf(prisma),
  ]);
  const at = new Map(rows.map((r) => [`${r.employeeId} ${toDay(r.day)}`, r])), off = Map.groupBy(away, (a) => `${a.employeeId} ${toDay(a.day)}`), shift = new Map(shifts.map((s) => [s.id, s]));
  const open = (id: string, day: Day) => day >= v.today && people.get(id)!.here(day);
  return {
    monday, total: team.length, shifts,
    drafts: rows.filter((r) => !r.publishedAt && open(r.employeeId, toDay(r.day))).length,
    empty: ids.reduce((sum, id) => sum + days.filter((day) => open(id, day) && !at.has(`${id} ${day}`)).length, 0),
    rows: some.map((who) => {
      const p = people.get(who.id)!;
      const cells = days.map((day): Cell => {
        const r = at.get(`${who.id} ${day}`), holiday = p.holidayOn(day);
        return {
          day, here: p.here(day), open: open(who.id, day), key: keyOf(r), state: !r ? "none" : r.publishedAt ? "published" : "draft", changed: !!r?.changedAt, leave: off.get(`${who.id} ${day}`)?.length ?? 0,
          work: r?.work ?? workOn(p.patternOn(day), day), shiftId: r?.shiftId ?? null, ...(holiday !== undefined && { holiday }),
        };
      });
      // What the week would come to if everybody keeps to it.
      const planned = cells.filter((c) => c.here).map((c) => {
        const s = shift.get(c.shiftId ?? "") ?? p.marksBy(c.day)?.shift, work = c.holiday === undefined ? Math.max(0, c.work - c.leave) : 0;
        return { minutes: s ? Math.round((((s.endsAt - s.startsAt + 1440) % 1440) - s.breakMinutes) * work / 2) : 0, present: work };
      });
      return { ...who, days: cells, warn: strain(planned) };
    }),
  };
}

/** Drafts from each one's pattern and usual shift, for the days nobody has filled. */
export async function fillWeek(v: Viewer, lead: string, monday: Day): Promise<number> {
  checkWeek(v, monday);
  const ids = (await teamOf(v, lead)).map((p) => p.id);
  return leaveWrite(ids, async (tx) => {
    const { people } = await timelines(tx, ids, v.today, { rostersFrom: monday });
    const data = [...people.values()].flatMap((p) => eachDay(monday, addDays(monday, 6)).filter((day) => day >= v.today && p.here(day)).map((day) => {
      const work = workOn(p.patternOn(day), day);
      return { employeeId: p.id, day: new Date(day), work, shiftId: work ? p.marksBy(day)?.shift?.id ?? null : null };
    }));
    const { count } = await tx.rosterDay.createMany({ data, skipDuplicates: true });
    if (count) await log(tx, v, "roster.fill", "roster", lead, { week: monday, days: count });
    return count;
  });
}

/** `was`: the cell's key when the page was read. `to`: null takes a draft out. */
export type Change = { employeeId: string; day: Day; was: string; to: Row | null };
/** Drafts wait for publishing; a change to a published day counts at once. */
export async function saveWeek(v: Viewer, lead: string, monday: Day, changes: Change[]): Promise<number> {
  checkWeek(v, monday);
  const wanted = [...new Map(changes.map((c) => [`${c.employeeId} ${c.day}`, c])).values()], team = new Set((await teamOf(v, lead)).map((p) => p.id));
  if (!wanted.length) throw new Refused("Nothing was changed.");
  if (wanted.length > MOST) throw new Refused(`Change at most ${MOST} days at once.`);
  if (wanted.some((c) => !team.has(c.employeeId))) throw new Refused("Employee not found.");
  if (wanted.some((c) => !isDay(c.day) || weekOf(c.day) !== monday)) throw new Refused("Choose days of this week.");
  if (wanted.some((c) => c.day < v.today)) throw new Refused("One of these days has passed. Correct it under Attendance.");
  const ids = [...new Set(wanted.map((c) => c.employeeId))];
  const live = await leaveWrite(ids, async (tx) => {
    const [{ people }, rows, shifts] = await Promise.all([timelines(tx, ids, v.today, { rostersFrom: monday }), tx.rosterDay.findMany({ where: { employeeId: { in: ids }, day: within(monday) } }), shiftsOf(tx)]);
    const at = new Map(rows.map((r) => [`${r.employeeId} ${toDay(r.day)}`, r])), known = new Map(shifts.map((s) => [s.id, s])), touched: string[] = [];
    for (const { employeeId, day, was, to } of wanted) {
      const now = at.get(`${employeeId} ${day}`), where = { employeeId_day: { employeeId, day: new Date(day) } };
      if (keyOf(now) !== was) throw changed();
      if (!people.get(employeeId)!.here(day)) throw new Refused("Someone doesn’t work here on one of these days.");
      if (!to) {
        if (now?.publishedAt) throw new Refused("A published day stays on the roster. Change it instead.");
        if (now) await tx.rosterDay.delete({ where });
        continue;
      }
      if (![0, 1, 2].includes(to.work)) throw new Refused("Choose the day from the list.");
      if (to.work && to.shiftId !== null && !known.has(to.shiftId)) throw new Refused("Choose a shift from the list.");
      const data = { work: to.work, shiftId: to.work ? to.shiftId : null };
      if (now && now.work === data.work && now.shiftId === data.shiftId) continue;
      if (!now?.publishedAt) { await tx.rosterDay.upsert({ where, create: { ...data, employeeId, day: new Date(day) }, update: data }); continue; }
      await tx.rosterDay.update({ where, data: { ...data, changedAt: new Date() } });
      await endSwaps(tx, v, [employeeId], day);
      await log(tx, v, "roster", "employee", employeeId, { day, from: says(now, known), to: says(data, known) });
      touched.push(employeeId);
    }
    return touched;
  });
  if (live.length) await recount(v.today, [...new Set(live)]);
  return wanted.length;
}

/** The whole team's drafts of that week, on every page of it. */
export async function publishWeek(v: Viewer, lead: string, monday: Day): Promise<number> {
  checkWeek(v, monday);
  const ids = (await teamOf(v, lead)).map((p) => p.id);
  const count = await leaveWrite(ids, async (tx) => {
    const r = await tx.rosterDay.updateMany({ where: { employeeId: { in: ids }, publishedAt: null, day: within(monday, v.today) }, data: { publishedAt: new Date() } });
    if (r.count) await log(tx, v, "roster.publish", "roster", lead, { week: monday, days: r.count });
    return r.count;
  });
  if (count) await recount(v.today, ids);
  return count;
}

/* ------------------------------ Swaps ------------------------------ */

const WAITING = ["ASKED", "AGREED"];
const noSwap = () => new Refused("That swap was not found. Reload the page.");
/** What two people agreed about a day no longer holds once either's day is another. */
async function endSwaps(tx: Tx, v: Viewer, ids: string[], day: Day) {
  const ended = await tx.swap.updateManyAndReturn({ where: { day: new Date(day), state: { in: WAITING }, OR: [{ fromId: { in: ids } }, { toId: { in: ids } }] }, data: { state: "CANCELLED" } });
  for (const s of ended) await log(tx, v, "swap.end", "swap", s.id, { from: s.fromId, to: s.toId, day });
}

/** Everyone's published days, by person and day, without those of their leave. `asked`: also leave nobody has approved yet, which colleagues aren't shown. */
async function free(db: Db, ids: string[], from: Day, to: Day, asked = false) {
  const between = { gte: new Date(from), lte: new Date(to) }, who = { employeeId: { in: ids } };
  const [rows, leave] = await Promise.all([
    db.rosterDay.findMany({ where: { ...who, publishedAt: { not: null }, day: between } }),
    db.leaveRequest.findMany({ where: { ...who, state: { in: asked ? ["WAITING", "APPROVED"] : ["APPROVED"] }, fromDay: { lte: between.lte }, toDay: { gte: between.gte } }, select: { employeeId: true, fromDay: true, toDay: true } }),
  ]);
  return new Map(rows.filter((r) => !leave.some((l) => l.employeeId === r.employeeId && l.fromDay <= r.day && l.toDay >= r.day)).map((r) => [`${r.employeeId} ${toDay(r.day)}`, r]));
}
const differ = (a: Row, b: Row) => a.work !== b.work || a.shiftId !== b.shiftId;
/** Colleagues with the same manager. */
const peersOf = (db: Db, id: string, today: Day): Promise<{ id: string; name: string }[]> => db.$queryRaw`
  WITH p AS MATERIALIZED (SELECT "id", "name", "managerId", "status" FROM employees_as_of(${today}::date))
  SELECT p."id", p."name" FROM p JOIN p me ON me."managerId" = p."managerId" WHERE me."id" = ${id} AND me."status" IN ('active', 'notice') AND p."id" <> me."id" AND p."status" IN ('active', 'notice') ORDER BY p."name", p."id"`;
/** May take part in a swap of that day: still works here then, and it is no holiday where they are. */
const works = (p: Timeline | undefined, day: Day) => !!p?.here(day) && p.holidayOn(day) === undefined;
/** Both rows, if the two can still change them with each other. Asked again at each step: people leave, move and take leave in between. */
async function pair(db: Db, today: Day, a: string, b: string, day: Day) {
  if (!(await peersOf(db, a, today)).some((p) => p.id === b)) return null;
  const [at, { people }] = await Promise.all([free(db, [a, b], day, day, true), timelines(db, [a, b], today, { rostersFrom: day })]), [x, y] = [at.get(`${a} ${day}`), at.get(`${b} ${day}`)];
  return x && y && differ(x, y) && works(people.get(a), day) && works(people.get(b), day) ? ([x, y] as const) : null;
}

export async function askSwap(v: Viewer, day: Day, withId: string): Promise<string> {
  const id = v.employeeId, cannot = new Refused("You can’t swap that day with them. Reload the page.");
  if (!id || !isDay(day) || day <= v.today || !isId(withId)) throw cannot;
  try {
    return await leaveWrite([id, withId], async (tx) => {
      if (!(await pair(tx, v.today, id, withId, day))) throw cannot;
      const s = await tx.swap.create({ data: { fromId: id, toId: withId, day: new Date(day) }, select: { id: true } });
      await log(tx, v, "swap.ask", "swap", s.id, { from: id, to: withId, day });
      return s.id;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused("You already asked to swap that day. Cancel that first.");
    throw e;
  }
}

type Held = { id: string; fromId: string; toId: string; day: Date; state: string };
/** The swap, held, for someone `may` allow. */
async function held(v: Viewer, id: string, may: (s: Held) => boolean | Promise<boolean>, fn: (tx: Tx, s: Held, day: Day) => Promise<void>) {
  const s = isId(id) ? await prisma.swap.findUnique({ where: { id } }) : null;
  if (!s || !(await may(s))) throw noSwap();
  await leaveWrite([s.fromId, s.toId], async (tx) => {
    const now = await tx.swap.findUniqueOrThrow({ where: { id } }), day = toDay(now.day);
    if (!WAITING.includes(now.state)) throw new Refused(`This swap was already ${now.state === "APPROVED" ? "approved" : now.state === "DECLINED" ? "turned down" : "cancelled"}.`);
    if (day < v.today) throw new Refused("That day has passed.");
    await fn(tx, now, day);
  });
}
const over = () => new Refused("This swap is no longer possible. Their rosters or plans for that day have changed."); // not which: leave nobody approved yet stays private

/** The colleague's own yes or no. */
export const agreeSwap = (v: Viewer, id: string, yes: boolean): Promise<void> =>
  held(v, id, (s) => s.toId === v.employeeId, async (tx, s, day) => {
    if (s.state !== "ASKED") throw new Refused("You already agreed to this swap.");
    if (yes && !(await pair(tx, v.today, s.fromId, s.toId, day))) throw over();
    await tx.swap.update({ where: { id }, data: yes ? { state: "AGREED" } : { state: "DECLINED", answeredById: v.userId, answeredAt: new Date() } });
    await log(tx, v, yes ? "swap.agree" : "swap.refuse", "swap", id, { from: s.fromId, to: s.toId, day });
  });
/** Either of the two, until it is approved. */
export const cancelSwap = (v: Viewer, id: string): Promise<void> =>
  held(v, id, (s) => !!v.employeeId && [s.fromId, s.toId].includes(v.employeeId), async (tx, s, day) => {
    await tx.swap.update({ where: { id }, data: { state: "CANCELLED" } });
    await log(tx, v, "swap.cancel", "swap", id, { from: s.fromId, to: s.toId, day });
  });

/** By whoever may answer for both, and is neither. Each on its own. */
export async function answerSwaps(v: Viewer, ids: string[], yes: boolean, reason = ""): Promise<{ done: number; refused: { id: string; why: string }[] }> {
  const answer = yes ? null : why(reason, "Say why you turn it down. They read this.");
  const refused: { id: string; why: string }[] = [];
  for (const id of new Set(ids)) {
    try {
      await held(v, id, async (s) => (await mayAnswer(v, s.fromId)) && (await mayAnswer(v, s.toId)), async (tx, s, day) => {
        if (s.state !== "AGREED") throw new Refused("Their colleague has not agreed yet.");
        if (yes) {
          const both = await pair(tx, v.today, s.fromId, s.toId, day);
          if (!both) throw over();
          for (const [mine, theirs] of [both, [both[1], both[0]]]) await tx.rosterDay.update({ where: { employeeId_day: { employeeId: mine.employeeId, day: mine.day } }, data: { work: theirs.work, shiftId: theirs.shiftId, changedAt: new Date() } });
        }
        await tx.swap.update({ where: { id }, data: { state: yes ? "APPROVED" : "DECLINED", answeredById: v.userId, answeredAt: new Date(), answer } });
        if (yes) await endSwaps(tx, v, [s.fromId, s.toId], day);
        await log(tx, v, yes ? "swap.approve" : "swap.decline", "swap", id, { from: s.fromId, to: s.toId, day, ...(answer && { why: answer }) });
      });
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      refused.push({ id, why: e.message });
    }
  }
  return { done: new Set(ids).size - refused.length, refused };
}

type Side = { id: string; name: string; says: string };
export type SwapWaiting = { id: string; askedOn: Day; day: Day; from: Side; to: Side };
/** Swaps both agreed to that wait for the viewer, by the same rule as leave. `all`: everything HR may answer. */
export async function swapsFor(v: Viewer, all = false): Promise<SwapWaiting[]> {
  if (!v.scope && !v.reports.length) return [];
  const rows = await prisma.swap.findMany({ where: { state: "AGREED", day: { gte: new Date(v.today) }, fromId: { notIn: v.selves }, toId: { notIn: v.selves } }, orderBy: [{ day: "asc" }, { id: "asc" }] });
  if (!rows.length) return [];
  const [{ at, zone, waits }, shifts] = await Promise.all([answerers(v), shiftsOf(prisma)]), shift = new Map(shifts.map((s) => [s.id, s]));
  const may = (id: string) => v.reports.includes(id) || inScope(v.scope, at.get(id)!);
  const wait = rows.filter((s) => may(s.fromId) && may(s.toId) && (all ? inScope(v.scope, at.get(s.fromId)!) : waits(s.fromId, s.createdAt)));
  const days = await prisma.rosterDay.findMany({ where: { OR: wait.map((s) => ({ day: s.day, employeeId: { in: [s.fromId, s.toId] } })) } });
  const side = (id: string, day: Date): Side => ({ id, name: at.get(id)!.name, says: says(days.find((r) => r.employeeId === id && +r.day === +day) ?? { work: 0, shiftId: null }, shift) });
  return wait.map((s) => ({ id: s.id, askedOn: todayIn(zone, s.createdAt), day: toDay(s.day), from: side(s.fromId, s.day), to: side(s.toId, s.day) }));
}

/* ------------------------------ One's own ------------------------------ */

/** For the menu: have they a roster? */
export const hasRoster = async (v: Viewer): Promise<boolean> =>
  !!v.employeeId && !!(await prisma.rosterDay.findFirst({ where: { employeeId: v.employeeId, publishedAt: { not: null }, day: { gte: new Date(v.today) } }, select: { day: true } }));

/** Swaps that wait for this person's yes. */
export const swapsAsked = (employeeId: string, today: Day) =>
  prisma.swap.findMany({ where: { toId: employeeId, state: "ASKED", day: { gte: new Date(today) } }, select: { id: true, day: true, createdAt: true, from: { select: { name: true } } } });

export type MyDay = { day: Day; says: string; shift: { name: string } | null; holiday?: string; changed: boolean; with: Side[] };
export type MySwap = { id: string; day: Day; name: string; state: "ASKED" | "AGREED" | "APPROVED" | "DECLINED"; mine: boolean; answer: string | null; gives: string; takes: string };
/** The viewer's published days of the next four weeks, whom they could swap each with, and their swaps. `asked`: those that wait for their yes. */
export async function myRoster(v: Viewer): Promise<{ days: MyDay[]; asked: MySwap[]; swaps: MySwap[] }> {
  const id = v.employeeId, to = addDays(v.today, SHOWN - 1);
  if (!id) return { days: [], asked: [], swaps: [] };
  const own = await prisma.rosterDay.findMany({ where: { employeeId: id, publishedAt: { not: null }, day: { gte: new Date(v.today), lte: new Date(to) } }, orderBy: { day: "asc" } });
  if (!own.length) return { days: [], asked: [], swaps: [] };
  const peers = await peersOf(prisma, id, v.today), ids = [id, ...peers.map((p) => p.id)];
  const [{ people }, at, shifts, rows] = await Promise.all([
    timelines(prisma, ids, v.today, { rostersFrom: v.today }), free(prisma, ids, v.today, to), shiftsOf(prisma),
    prisma.swap.findMany({ where: { OR: [{ fromId: id }, { toId: id }], day: { gte: new Date(v.today) }, state: { not: "CANCELLED" } }, orderBy: [{ day: "asc" }, { createdAt: "desc" }], include: { from: { select: { name: true } }, to: { select: { name: true } } } }),
  ]);
  const p = people.get(id)!, shift = new Map(shifts.map((s) => [s.id, s]));
  const said = (who: string, day: Day) => { const r = at.get(`${who} ${day}`); return r ? says(r, shift) : ""; };
  const swaps = rows.map((s): MySwap => {
    const mine = s.fromId === id, other = mine ? s.toId : s.fromId, day = toDay(s.day);
    return { id: s.id, day, name: (mine ? s.to : s.from).name, state: s.state as MySwap["state"], mine, answer: s.answer, gives: said(id, day), takes: said(other, day) };
  });
  return {
    swaps, asked: swaps.filter((s) => !s.mine && s.state === "ASKED"),
    days: own.map((r) => {
      const day = toDay(r.day), holiday = p.holidayOn(day), can = day > v.today && at.has(`${id} ${day}`) && works(p, day);
      return {
        day, says: says(r, shift), shift: r.work ? shift.get(r.shiftId ?? "") ?? null : null, changed: !!r.changedAt, ...(holiday !== undefined && { holiday }),
        with: can ? peers.flatMap((q) => { const theirs = at.get(`${q.id} ${day}`); return theirs && differ(r, theirs) && works(people.get(q.id), day) ? [{ ...q, says: says(theirs, shift) }] : []; }) : [],
      };
    }),
  };
}
