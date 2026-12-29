/**
 * Closing a month for payroll (time-and-exit FR-C12, FR-C13, D11, DESIGN section 7). Every day is written down as it stands, for one legal entity
 * at a time. What changes later, by any route, is found by comparing the last three closed months with the days as they are now, and goes
 * into the next sheet marked with its own day. A closed sheet is never changed; the database refuses that too.
 */
import { prisma } from "../db";
import { companyZone, type Viewer } from "../people/access";
import { Refused, type Tx } from "../people/changes";
import { addDays, toDay, type Day } from "../people/fields";
import { isUniqueViolation } from "../students";
import { writeBook } from "../sheets";
import type { Db } from "../time/timeline";
import { STATE_LABEL, wallClock, type State } from "./day";
import { daysOf, type DayRow } from "./days";

const COMPARED = 3; // closed months
const SHOWN = 12;
const PARTS = ["present", "absent", "onLeave", "off", "holiday"] as const;
type Part = (typeof PARTS)[number];
type LeaveOf = { typeId: string; name: string; paid: boolean; days: number };
type Said = Record<Part, number> & { state: State | "NONE"; overtime: number; leave: LeaveOf[] }; // overtime: approved minutes
/** A row of a sheet. `was`: what an earlier sheet said about this day, in a later correction; null when it said nothing. */
export type SheetRow = Said & { employeeId: string; day: Day; minutes: number | null; why: string; was: Said | null };

export const isMonth = (x: unknown): x is string => typeof x === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(x);
const plus = (month: string, n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);
const first = (month: string): Day => `${month}-01`;
const last = (month: string): Day => addDays(first(plus(month, 1)), -1);
export const showMonth = (month: string) => new Date(first(month)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const nowMonth = async (now: Date) => toDay(new Date(wallClock(await companyZone())(now) * 60_000)).slice(0, 7);

const gone = () => new Refused("That sheet was not found.");
const NOT_OVER = "This month is not over.", LATER = "Close the month before it first.", NOBODY = "Nobody worked in this legal entity then.";
const unclear = (n: number) => `${n} ${n === 1 ? "day is" : "days are"} still unclear. Settle ${n === 1 ? "it" : "them"} first.`;

/** Whoever sees everyone in the entity may close it: HR for one of its locations may not. */
const mayClose = (v: Viewer, entityId: string) => v.scope === "all" || (!!v.scope && v.scope.entityIds.includes(entityId) && !v.scope.locationIds.length);
export const closable = async (v: Viewer): Promise<{ id: string; name: string }[]> =>
  (await prisma.orgItem.findMany({ where: { kind: "LEGAL_ENTITY" }, orderBy: { name: "asc" }, select: { id: true, name: true } })).filter((e) => mayClose(v, e.id));
async function entityFor(v: Viewer, id: string) {
  const e = mayClose(v, id) ? await prisma.orgItem.findFirst({ where: { id, kind: "LEGAL_ENTITY" }, select: { id: true, name: true } }) : null;
  if (!e) throw gone();
  return e;
}

/** `next` is the one to close now; `later` waits for one before it. */
export type MonthState = "running" | "next" | "later" | "closed";
/** This month and those before it, the latest first. The first to close may be any; from then on they go in order. */
export async function monthsOf(v: Viewer, entityId: string, now = new Date()): Promise<{ month: string; state: MonthState; closedAt: Date | null }[]> {
  await entityFor(v, entityId);
  const [current, sheets] = await Promise.all([nowMonth(now), prisma.sheet.findMany({ where: { entityId }, orderBy: { month: "asc" }, select: { month: true, closedAt: true } })]);
  const closed = new Map(sheets.map((s) => [toDay(s.month).slice(0, 7), s.closedAt])), [start] = closed.keys(), end = [...closed.keys()].at(-1);
  return Array.from({ length: SHOWN + 1 }, (_, i) => plus(current, -i)).filter((m) => !start || m >= start)
    .map((month) => ({ month, closedAt: closed.get(month) ?? null, state: closed.has(month) ? "closed" : month === current ? "running" : !end || month === plus(end, 1) ? "next" : "later" }));
}

/* ------------------------------ What a sheet would say ------------------------------ */

const said = (d: DayRow): Said => ({
  state: d.state, present: d.present, absent: d.absent, onLeave: d.onLeave, off: d.off, holiday: d.holiday, overtime: d.overtime,
  leave: [...Map.groupBy(d.leave, (l) => l.typeId).values()].map((l) => ({ typeId: l[0].typeId, name: l[0].name, paid: l[0].paid, days: l.length / 2 })),
});
const stored = (r: { state: string; overtime: number; leave: unknown } & Record<Part, number>): Said => ({ state: r.state as Said["state"], present: r.present, absent: r.absent, onLeave: r.onLeave, off: r.off, holiday: r.holiday, overtime: r.overtime, leave: r.leave as LeaveOf[] });
/** What payroll goes by. Renaming a kind of leave changes nothing, and nor do minutes, unless they were approved as overtime. */
const gist = (x: Said) => [x.state, x.overtime, ...PARTS.map((k) => x[k]),...x.leave.map((l) => `${l.typeId} ${l.paid} ${l.days}`).sort()].join();
const NOTHING: Said = { state: "NONE", present: 0, absent: 0, onLeave: 0, off: 0, holiday: 0, overtime: 0, leave: [] };

type Who = { id: string; number: string; name: string };
export type Problem = Who & { day: Day; why: string; asked: boolean };
type Draft = { nobody: boolean; rows: SheetRow[]; problems: Problem[]; waiting: number; unanswered: number; odd: (Who & { day: Day; why: string; odd: string[] })[]; people: Map<string, Who> }; // unanswered: days past the shift nobody has said yes or no to

/** From this day on, what changes in an entity's closed months still reaches a sheet. Null before the first month is closed. */
export async function comparedFrom(db: Db, entityId: string, before?: string): Promise<Day | null> {
  const closed = await db.sheet.findMany({ where: { entityId, ...(before && { month: { lt: new Date(first(before)) } }) }, orderBy: { month: "desc" }, take: COMPARED, select: { month: true } });
  return closed.length ? toDay(closed.at(-1)!.month) : null;
}

async function draft(db: Db, entityId: string, month: string, today: Day, now: Date): Promise<Draft> {
  const compared = await comparedFrom(db, entityId, month), from = compared ?? first(month);
  const [all, before] = await Promise.all([
    daysOf(db, null, from, last(month), today, now),
    // What the sheets say last about each day.
    compared ? db.$queryRaw<({ employeeId: string; day: Date; state: string; overtime: number; leave: unknown } & Record<Part, number>)[]>`
      SELECT DISTINCT ON (d."employeeId", d."day") d."employeeId", d."day", d."state", d."present", d."absent", d."onLeave", d."off", d."holiday", d."overtime", d."leave"
      FROM "SheetDay" d JOIN "Sheet" s ON s."id" = d."sheetId" WHERE s."entityId" = ${entityId} AND d."day" >= ${from}::date AND d."day" < ${first(month)}::date
      ORDER BY d."employeeId", d."day", s."month" DESC` : [],
  ]);
  const was = new Map(before.map((r) => [`${r.employeeId} ${toDay(r.day)}`, stored(r)]));
  const out: Draft = { nobody: false, rows: [], problems: [], waiting: 0, unanswered: 0, odd: [], people: new Map() };
  for (const { person: { id, number, name }, days } of all.values()) for (const d of days) {
    if (d.entityId !== entityId) continue;
    const key = `${id} ${d.day}`, then = was.get(key), is = said(d), correction = d.day < first(month), who = { id, number, name };
    was.delete(key);
    if (d.extra && !d.answered) out.unanswered++;
    if (correction && then && gist(then) === gist(is)) continue;
    out.people.set(id, who);
    if (d.asked) out.waiting++;
    if (d.state === "INCOMPLETE" || d.state === "OPEN") out.problems.push({ ...who, day: d.day, why: d.why, asked: !!d.asked });
    else if (d.odd.length && !correction) out.odd.push({ ...who, day: d.day, why: d.why, odd: d.odd });
    out.rows.push({ ...is, employeeId: id, day: d.day, minutes: d.minutes, why: d.why, was: (correction && then) || null });
  }
  // What the sheets say and is no longer so: they moved to another entity, or their dates changed.
  for (const [key, then] of was) {
    if (then.state === "NONE") continue;
    const [employeeId, day] = key.split(" "), p = all.get(employeeId)!.person;
    out.people.set(p.id, { id: p.id, number: p.number, name: p.name });
    out.rows.push({ ...NOTHING, employeeId, day, minutes: null, why: "No longer in this legal entity on that day", was: then });
  }
  // Only the first month needs someone in it: an empty one between two others has to close, or none after it could.
  out.nobody = !compared && !out.rows.length;
  return out;
}

/* ------------------------------ Looking ------------------------------ */

export type Total = Who & Record<Part, number> & { days: number; minutes: number; overtime: number; unpaid: number; leave: Record<string, number> };
export type MonthView = {
  entity: { id: string; name: string }; month: string; closed: boolean; closedAt: Date | null; closedBy: string | null; canClose: boolean; not: string | null; // why it can't be closed yet
  problems: Problem[]; waiting: number; unanswered: number; odd: Draft["odd"]; people: Total[]; corrections: (Who & SheetRow)[]; types: { id: string; name: string; paid: boolean }[]; rows: SheetRow[];
};

/** Per person, only the month's own days: later corrections are listed apart, or a sum would mix two months. */
function totals(rows: SheetRow[], people: Map<string, Who>): Total[] {
  return [...Map.groupBy(rows, (r) => r.employeeId)].map(([id, mine]) => {
    const t: Total = { ...people.get(id)!, days: mine.length, present: 0, absent: 0, onLeave: 0, off: 0, holiday: 0, minutes: 0, overtime: 0, unpaid: 0, leave: {} };
    for (const r of mine) {
      for (const k of PARTS) t[k] += r[k];
      t.minutes += r.minutes ?? 0;
      t.overtime += r.overtime;
      for (const l of r.leave) { t.leave[l.typeId] = (t.leave[l.typeId] ?? 0) + l.days * 100; if (!l.paid) t.unpaid += l.days * 100; }
    }
    return t;
  }).sort((a, b) => a.name.localeCompare(b.name) || (a.number < b.number ? -1 : 1));
}

/** The month as it was closed, or as it would be closed now. */
export async function monthView(v: Viewer, entityId: string, month: string, now = new Date()): Promise<MonthView> {
  const entity = await entityFor(v, entityId);
  if (!isMonth(month)) throw gone();
  const sheet = await prisma.sheet.findUnique({ where: { entityId_month: { entityId, month: new Date(first(month)) } }, include: { days: { include: { employee: { select: { id: true, number: true, name: true } } } } } });
  const at = sheet ? null : (await monthsOf(v, entityId, now)).find((m) => m.month === month);
  if (at === undefined) throw gone();
  const x: Draft = sheet
    ? { nobody: false, problems: [], waiting: 0, unanswered: 0, odd: [], people: new Map(sheet.days.map((r) => [r.employeeId, r.employee])), rows: sheet.days.map((r) => ({ ...stored(r), employeeId: r.employeeId, day: toDay(r.day), minutes: r.minutes, why: r.why, was: r.was as Said | null })) }
    : await draft(prisma, entityId, month, v.today, now);
  x.rows.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.employeeId < b.employeeId ? -1 : 1));
  const [rows, corrections] = [x.rows.filter((r) => r.day >= first(month)), x.rows.filter((r) => r.day < first(month))];
  const types = new Map(rows.flatMap((r) => r.leave).map((l) => [l.typeId, { id: l.typeId, name: l.name, paid: l.paid }]));
  const not = !at ? null : at.state === "running" ? NOT_OVER : at.state === "later" ? LATER : x.problems.length ? unclear(x.problems.length) : x.nobody ? NOBODY : null;
  const closer = sheet && (await prisma.user.findUnique({ where: { id: sheet.closedById }, select: { name: true } }));
  return {
    entity, month, closed: !!sheet, closedAt: sheet?.closedAt ?? null, closedBy: closer?.name ?? null, canClose: !sheet && !not, not, problems: x.problems, waiting: x.waiting, unanswered: x.unanswered, odd: x.odd, rows,
    people: totals(rows, x.people), corrections: corrections.map((r) => ({ ...x.people.get(r.employeeId)!, ...r })), types: [...types.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/* ------------------------------ Closing ------------------------------ */

async function write(tx: Tx, sheetId: string, rows: SheetRow[]) {
  await tx.$executeRaw`
    INSERT INTO "SheetDay"("sheetId", "employeeId", "day", "state", "present", "absent", "onLeave", "off", "holiday", "leave", "minutes", "overtime", "why", "was")
    SELECT ${sheetId}, r."employeeId", r."day", r."state", r."present", r."absent", r."onLeave", r."off", r."holiday", r."leave", r."minutes", r."overtime", r."why", NULLIF(r."was", 'null'::jsonb)
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r("employeeId" text, "day" date, "state" text, "present" int, "absent" int, "onLeave" int, "off" int, "holiday" int, "leave" jsonb, "minutes" int, "overtime" int, "why" text, "was" jsonb)`;
}

export async function closeMonth(v: Viewer, entityId: string, month: string, now = new Date()): Promise<void> {
  await entityFor(v, entityId);
  if (!isMonth(month)) throw gone();
  if (month >= (await nowMonth(now))) throw new Refused(NOT_OVER);
  const already = new Refused("This month is already closed.");
  const at = (await monthsOf(v, entityId, now)).find((m) => m.month === month);
  if (!at) throw gone();
  if (at.state === "closed") throw already;
  if (at.state === "later") throw new Refused(LATER);
  try {
    // One moment for all of it: what is saved meanwhile comes as a later correction.
    await prisma.$transaction(async (tx) => {
      // Writing to the entity makes a second person closing any month of it at the same time fail, instead of two first months side by side.
      await tx.orgItem.update({ where: { id: entityId }, data: { kind: "LEGAL_ENTITY" }, select: { id: true } });
      const latest = await tx.sheet.findFirst({ where: { entityId }, orderBy: { month: "desc" }, select: { month: true } });
      if (latest && toDay(latest.month) !== first(plus(month, -1))) throw toDay(latest.month) === first(month) ? already : new Refused("Another month was closed meanwhile. Reload the page.");
      const sheet = await tx.sheet.create({ data: { entityId, month: new Date(first(month)), closedById: v.userId }, select: { id: true } });
      const x = await draft(tx, entityId, month, v.today, now);
      if (x.problems.length) throw new Refused(unclear(x.problems.length));
      if (x.nobody) throw new Refused(NOBODY);
      await write(tx, sheet.id, x.rows);
      await tx.auditLog.create({ data: { actorId: v.userId, action: "attendance.close", entity: "sheet", entityId: sheet.id, meta: { legalEntity: entityId, month, people: x.people.size, corrections: x.rows.filter((r) => r.day < first(month)).length, waiting: x.waiting } } });
    }, { isolationLevel: "RepeatableRead", timeout: 60_000, maxWait: 10_000 });
  } catch (e) {
    if (isUniqueViolation(e)) throw already;
    if ((e as { code?: string }).code === "P2034") throw new Refused("Someone else changed this legal entity or closed a month of it just now. Reload the page.");
    throw e;
  }
}

/* ------------------------------ The download ------------------------------ */

const n = (hundredths: number) => hundredths / 100;
const hoursOf = (minutes: number | null) => (minutes === null ? "" : Math.round((minutes / 60) * 100) / 100);
const leaveSaid = (l: LeaveOf[]) => l.map((x) => `${x.name} ${x.days}`).join(", ");

/** A closed month as a spreadsheet, logged before it is handed over. */
export async function sheetBook(v: Viewer, entityId: string, month: string, now = new Date()): Promise<Buffer> {
  const m = await monthView(v, entityId, month, now);
  if (!m.closed) throw new Refused("Close the month first.");
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "attendance.export", entity: "sheet", entityId, meta: { month } } });
  const who = new Map(m.people.map((p) => [p.id, p]));
  const change = (r: SheetRow, k: Part) => n(r[k] - (r.was?.[k] ?? 0));
  return writeBook([
    {
      name: showMonth(month), columns: ["Employee number", "Name", "Days in the sheet", "Present", "Absent", ...m.types.map((t) => t.name), "All leave", "Of it unpaid", "Days off", "Holidays", "Hours", "Overtime, hours"],
      rows: m.people.map((p) => [p.number, p.name, p.days, n(p.present), n(p.absent), ...m.types.map((t) => n(p.leave[t.id] ?? 0)), n(p.onLeave), n(p.unpaid), n(p.off), n(p.holiday), hoursOf(p.minutes), hoursOf(p.overtime)]),
    },
    {
      name: "Corrections", columns: ["Employee number", "Name", "Day", "It said", "Leave then", "It is", "Leave now", "Present, more or less", "Absent, more or less", "Leave, more or less", "Overtime hours, more or less", "Why"],
      rows: m.corrections.map((r) => [r.number, r.name, r.day, r.was ? STATE_LABEL[r.was.state] : "Nothing", leaveSaid(r.was?.leave ?? []), STATE_LABEL[r.state], leaveSaid(r.leave), change(r, "present"), change(r, "absent"), change(r, "onLeave"), hoursOf(r.overtime - (r.was?.overtime ?? 0)), r.why]),
    },
    {
      name: "Days", columns: ["Employee number", "Name", "Day", "State", "Present", "Absent", "Leave", "Which leave", "Day off", "Holiday", "Hours", "Overtime, hours", "Why"],
      rows: m.rows.map((r) => { const p = who.get(r.employeeId)!; return [p.number, p.name, r.day, STATE_LABEL[r.state], n(r.present), n(r.absent), n(r.onLeave), leaveSaid(r.leave), n(r.off), n(r.holiday), hoursOf(r.minutes), hoursOf(r.overtime), r.why]; }),
    },
  ]);
}
