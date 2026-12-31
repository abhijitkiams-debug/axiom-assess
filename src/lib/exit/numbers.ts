/**
 * Who joined, who left, and the share that left (time-and-exit FR-B15). Every number is counted from the rows its list shows, so they can't
 * differ. Someone counts where they were on the day itself. A last day that hasn't passed is nobody's leaving yet. Only our own people count;
 * those on an agency's payroll stand beside them (field-hiring D10), so going from one to the other is joining us.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { peopleWhere, type Viewer } from "../people/access";
import { Refused } from "../people/changes";
import { addDays, toDay, type Day } from "../people/fields";
import { writeBook, type Sheet } from "../sheets";
import { EXIT_KINDS, EXIT_STATES, REASONS, type ExitKind, type ExitState, type Reason } from "./words";

export type MovesQuery = { from: Day; to: Day } & Partial<Record<"month" | "entity" | "location" | "department" | "why", string>>;
export type Move= { periodId: string; employeeId: string; exitId: string | null; name: string; number: string; day: Day; month: string; entity: string; department: string; why: string };
export type Group = { key: string; label: string; joined: number; left: number };

const whyLabel = (key: string) => { const [kind, reason] = key.split(" "); return kind === "none" ? "No exit recorded" : `${EXIT_KINDS[kind as ExitKind]}${reason ? `: ${REASONS[reason as Reason]}` : ""}`; };
export const monthName = (m: string) => new Date(`${m}-01`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
/** Only through HR's scope: a manager's own team, or oneself, is not a number here. */
const scoped = (v: Viewer) => (v.scope ? peopleWhere({ ...v, reports: [], employeeId: null }, "full") : Prisma.sql`false`);

export async function moves(v: Viewer, x: MovesQuery) {
  if (x.to < x.from) throw new Refused("Choose an end date after the start date.");
  if (x.to > addDays(x.from, 366 * 5)) throw new Refused("Choose up to five years.");
  const to = x.to < v.today ? x.to : v.today, day = (d: Date | null) => d && toDay(d);
  const everyone = await prisma.$queryRaw<{ periodId: string; employeeId: string; exitId: string | null; name: string; number: string; joinedOn: Date; lastDay: Date | null; kind: string | null; reason: string | null; ours: boolean }[]>`
    SELECT p."employerId" IS NULL AS ours, p."id" AS "periodId", t."id" AS "employeeId", e."id" AS "exitId", t."name", t."number", p."joinedOn", p."lastDay", e."kind", e."reason"
    FROM employees_as_of(${v.today}::date) t JOIN "EmploymentPeriod" p ON p."employeeId" = t."id" LEFT JOIN "Exit" e ON e."periodId" = p."id" AND e."state" = 'CONFIRMED'
    WHERE ${scoped(v)} AND p."joinedOn" <= ${to}::date AND (p."lastDay" IS NULL OR p."lastDay" >= ${x.from}::date) ORDER BY t."name", p."id"`;
  const rows = everyone.filter((r) => r.ours);
  const [changes, items] = await Promise.all([
    prisma.employmentChange.findMany({ where: { employeeId: { in: [...new Set(everyone.map((r) => r.employeeId))] }, field: { in: ["LEGAL_ENTITY", "DEPARTMENT", ...(x.location ? ["LOCATION" as const] : [])] }, current: true, startsOn: { lte: new Date(to) } }, orderBy: { startsOn: "desc" }, select: { employeeId: true, field: true, startsOn: true, itemId: true } }),
    prisma.orgItem.findMany({ where: { kind: { in: ["LEGAL_ENTITY", "DEPARTMENT"] } }, select: { id: true, name: true } }),
  ]);
  const of = Map.groupBy(changes, (c) => c.employeeId), names = new Map(items.map((i) => [i.id, i.name]));
  const where = (id: string, field: "LEGAL_ENTITY" | "LOCATION" | "DEPARTMENT", on: Day) => of.get(id)?.find((c) => c.field === field && toDay(c.startsOn) <= on)?.itemId ?? "none";
  const fits = (id: string, on: Day) => (!x.entity || where(id, "LEGAL_ENTITY", on) === x.entity) && (!x.location || where(id, "LOCATION", on) === x.location) && (!x.department || where(id, "DEPARTMENT", on) === x.department);
  const move = (r: (typeof rows)[number], on: Day): Move => ({ periodId: r.periodId, employeeId: r.employeeId, exitId: r.exitId, name: r.name, number: r.number, day: on, month: on.slice(0, 7), entity: where(r.employeeId, "LEGAL_ENTITY", on), department: where(r.employeeId, "DEPARTMENT", on), why: !r.kind ? "none" : r.reason ? `${r.kind} ${r.reason}` : r.kind });

  const inMonth = (m: Move) => !x.month || m.month === x.month, byDay = (a: Move, b: Move) => a.day.localeCompare(b.day);
  const joined = rows.map((r) => move(r, day(r.joinedOn)!)).filter((m) => m.day >= x.from && fits(m.employeeId, m.day) && inMonth(m)).sort(byDay);
  const gone = rows.flatMap((r) => (r.lastDay && toDay(r.lastDay) <= to && toDay(r.lastDay) < v.today ? [move(r, toDay(r.lastDay))] : []));
  const left = gone.filter((m) => fits(m.employeeId, m.day) && inMonth(m) && (!x.why || m.why === x.why)).sort(byDay);
  // At the end of the day before, and of the last one.
  const before = addDays(x.from, -1), went = new Set(gone.map((m) => m.periodId));
  const here = (all: typeof rows, on: Day) => all.filter((r) => fits(r.employeeId, on)).map((r) => ({ ...move(r, on), day: toDay(r.joinedOn) }));
  const atStart = here(rows.filter((r) => toDay(r.joinedOn) <= before), before), atEnd = here(rows.filter((r) => !went.has(r.periodId)), to);
  const offRole = here(everyone.filter((r) => !r.ours && (!r.lastDay || toDay(r.lastDay) > to || toDay(r.lastDay) >= v.today)), to);
  const [start, end] = [atStart.length, atEnd.length];

  const group = (by: "month" | "entity" | "department" | "why", keys: string[], label: (k: string) => string): Group[] =>
    keys.map((key) => ({ key, label: label(key), joined: by === "why" ? 0 : joined.filter((m) => m[by] === key).length, left: left.filter((m) => m[by] === key).length }));
  const most = (by: "entity" | "department" | "why", label: (k: string) => string) =>
    group(by, [...new Set([...(by === "why" ? [] : joined), ...left].map((m) => m[by]))], label).sort((a, b) => b.left - a.left || b.joined - a.joined || a.label.localeCompare(b.label));
  const months: string[] = [];
  for (let m = x.from.slice(0, 7); m <= x.to.slice(0, 7); m = addDays(`${m}-28`, 4).slice(0, 7)) if (!x.month || m === x.month) months.push(m);
  const place = (k: string) => names.get(k) ?? "Not recorded";
  return {
    joined, left, atStart, atEnd, offRole, start, end, place,
    share: start + end ? Math.round((left.length / ((start + end) / 2)) * 1000) / 10 : null,
    by: { month: group("month", months, monthName), entity: most("entity", place), department: most("department", place), why: most("why", whyLabel) },
  };
}
export type Moves = Awaited<ReturnType<typeof moves>>;
export { whyLabel };

/** Every exit HR may see, closed ones too, never their own. */
export async function exitSheet(v: Viewer): Promise<Sheet> {
  const rows = await prisma.$queryRaw<{ number: string; name: string; kind: ExitKind; state: ExitState; asked: Day | null; noticeFrom: Day | null; lastDay: Day | null; reason: Reason | null; note: string | null; why: string | null; endReason: string | null; opened: Date }[]>`
    SELECT t."number", t."name", e."kind", e."state", e."askedLastDay"::text AS asked, p."noticeFrom"::text AS "noticeFrom", p."lastDay"::text AS "lastDay", e."reason", e."note", e."why", e."endReason", e."createdAt" AS opened
    FROM employees_as_of(${v.today}::date) t JOIN "EmploymentPeriod" p ON p."employeeId" = t."id" JOIN "Exit" e ON e."periodId" = p."id"
    WHERE ${scoped(v)} AND NOT (t."id" = ANY(${v.selves})) ORDER BY e."createdAt", e."id"`;
  return {
    name: "Exits", columns: ["Employee number", "Name", "How they leave", "State", "Opened on", "Last day they asked for", "Notice from", "Last day", "Their reason", "Note", "Why another day", "Why cancelled"],
    // Of one that was withdrawn or cancelled, the period's dates are not its own.
    rows: rows.map((r) => [r.number, r.name, EXIT_KINDS[r.kind], EXIT_STATES[r.state], toDay(r.opened), r.asked ?? "", ...(r.state === "CONFIRMED" ? [r.noticeFrom ?? "", r.lastDay ?? ""] : ["", ""]), r.reason ? REASONS[r.reason] : "", r.note ?? "", r.why ?? "", r.endReason ?? ""]),
  };
}

/** The lists behind the numbers, and every exit. Logged before it is handed over. */
export async function exitsBook(v: Viewer, x: MovesQuery): Promise<Buffer> {
  const m = await moves(v, x), exits = await exitSheet(v);
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "exit.export", entity: "employee", meta: { ...x } } });
  const sheet = (name: string, day: string, rows: Move[], last: boolean): Sheet => ({
    name, columns: ["Employee number", "Name", day, "Legal entity", "Department", ...(last ? ["Why"] : [])],
    rows: rows.map((r) => [r.number, r.name, r.day, m.place(r.entity), m.place(r.department), ...(last ? [whyLabel(r.why)] : [])]),
  });
  return writeBook([sheet("Left", "Last day", m.left, true), sheet("Joined", "Joined on", m.joined, false), exits]);
}
