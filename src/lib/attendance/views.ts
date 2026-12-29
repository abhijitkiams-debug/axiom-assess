/** What the attendance pages and downloads show. HR sees whoever they look after, a manager those under them (DESIGN section 8). */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { companyZone, findPerson, peopleWhere, type Viewer } from "../people/access";
import { addDays, toDay, todayIn, type Day } from "../people/fields";
import type { Sheet } from "../sheets";
import { saysTimes } from "./day";
import { daysOf, type DayRow } from "./days";
import { showMonth } from "./sheet";

export type Who = { id: string; number: string; name: string };
export type ListedDay = Who & { day: DayRow };
const like = (q: string) => `%${q.trim().replace(/[\\%_]/g, "\\$&")}%`;

/** Managers see that someone is away, not which leave it is when that is private. */
const hidden = (d: DayRow): DayRow => ({ ...d, leave: d.leave.map((l) => (l.private ? { ...l, name: "Leave" } : l)) });

/** The days of those who mark, from one to 62 of them. `team`: those under the viewer, instead of those they manage. Never the viewer's own: that is their page. */
export async function markedDays(v: Viewer, x: { from: Day; to: Day; q?: string; team?: boolean; entityId?: string }, now = new Date()): Promise<ListedDay[]> {
  if (x.team ? !v.reports.length : !v.scope) return [];
  const to = x.to > addDays(x.from, 61) ? addDays(x.from, 61) : x.to;
  const people = await prisma.$queryRaw<Who[]>`
    SELECT t."id", t."number", t."name" FROM employees_as_of(${v.today}::date) t
    WHERE ${x.team ? Prisma.sql`t."id" = ANY(${v.reports})` : peopleWhere(v, "full")} AND NOT (t."id" = ANY(${v.selves})) AND (t."name" ILIKE ${like(x.q ?? "")} OR t."number" ILIKE ${like(x.q ?? "")})
    ORDER BY t."name", t."id"`;
  const days = await daysOf(prisma, people.map((p) => p.id), x.from, to, v.today, now);
  return people.flatMap((p) => days.get(p.id)!.days.filter((d) => d.rule && (!x.entityId || d.entityId === x.entityId)).map((day) => ({ ...p, day: x.team ? hidden(day) : day })));
}

export type Fixed = { id: string; day: Day; kind: "TIMES" | "COUNT" | "LIEU"; state: "WAITING" | "APPROVED" | "DECLINED" | "CANCELLED"; says: string; reason: string; answer: string | null; by: string | null; askedOn: Day };

/** Corrections of someone's days, the latest first. The caller has checked who asks. */
export async function fixesOf(id: string, from: Day, to: Day): Promise<Fixed[]> {
  const [zone, rows] = await Promise.all([companyZone(), prisma.dayFix.findMany({ where: { employeeId: id, day: { gte: new Date(from), lte: new Date(to) } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 200, include: { type: { select: { name: true } } } })]);
  const by = new Map((await prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => r.answeredById ?? []) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return rows.map((r) => ({
    id: r.id, day: toDay(r.day), kind: r.kind as Fixed["kind"], state: r.state as Fixed["state"], reason: r.reason, answer: r.answer, by: (r.answeredById && by.get(r.answeredById)) || null, askedOn: todayIn(zone, r.createdAt),
    says: r.kind === "TIMES" ? saysTimes({ inAt: r.inAt!, outAt: r.outAt! }) : r.kind === "COUNT" ? `Counted as ${r.amount === 100 ? "present" : r.amount ? "half a day" : "absent"}` : `${r.amount === 100 ? "A day" : "Half a day"} back as ${r.type!.name}`,
  }));
}

/** Where someone was at each mark, in words. A manager gets only those outside every site. */
export async function placesOf(days: DayRow[], flaggedOnly: boolean): Promise<Record<string, string>> {
  const marks = days.flatMap((d) => d.marks).filter((m) => m.place === "OUTSIDE" || (!flaggedOnly && (m.place === "SITE" || m.place === "KEPT")));
  const rows = marks.length ? await prisma.markPlace.findMany({ where: { markId: { in: marks.map((m) => m.id) } }, include: { site: { select: { name: true } } } }) : [];
  return Object.fromEntries(rows.map((r) => [r.markId, r.site?.name ?? `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}, within ${r.accuracy.toLocaleString("en-IN")} m`]));
}

/** One person's month, for HR who look after them or a manager above them. Null to anyone else, and for oneself. */
export async function personMonth(v: Viewer, id: string, month: string, now = new Date()) {
  const p = v.selves.includes(id) ? null : await findPerson(v, id, "work");
  if (!p) return null;
  const from = `${month}-01`, end = addDays(toDay(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1))), -1), hr = !!v.scope && !!(await findPerson(v, id, "full"));
  const [all, fixes] = await Promise.all([daysOf(prisma, [id], from, end, v.today, now), fixesOf(id, from, end)]);
  const days = all.get(id)!.days.filter((d) => d.day <= v.today).map((d) => (hr ? d : hidden(d)));
  return { person: { id, name: p.name, number: p.number }, hr, days, fixes, places: await placesOf(days, !hr) };
}

/** What closed months say of everyone, a row a person and month, for a company that takes its records along (FR-B24). The caller checks that the viewer sees everyone. */
export async function attendanceSheet(): Promise<Sheet> {
  const rows = await prisma.$queryRaw<{ number: string; name: string; entity: string; month: Date; day: Date; late: boolean; days: number; present: number; absent: number; onLeave: number; off: number; holiday: number; minutes: number; overtime: number }[]>`
    SELECT e."number", e."name", o."name" AS entity, s."month", date_trunc('month', d."day")::date AS day, d."day" < s."month" AS late, count(*)::int AS days, sum(d."present")::int AS present, sum(d."absent")::int AS absent,
      sum(d."onLeave")::int AS "onLeave", sum(d."off")::int AS off, sum(d."holiday")::int AS holiday, COALESCE(sum(d."minutes"), 0)::int AS minutes, sum(d."overtime")::int AS overtime
    FROM "Sheet" s JOIN "SheetDay" d ON d."sheetId" = s."id" JOIN "Employee" e ON e."id" = d."employeeId" JOIN "OrgItem" o ON o."id" = s."entityId"
    GROUP BY s."id", e."id", o."id", 5, 6 ORDER BY s."month", o."name", e."number", 5`;
  const n = (x: number) => x / 100, hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;
  return {
    name: "Attendance", columns: ["Employee number", "Name", "Legal entity", "Sheet", "What", "Days", "Present", "Absent", "On leave", "Days off", "Holidays", "Hours", "Overtime, hours"],
    rows: rows.map((r) => [r.number, r.name, r.entity, showMonth(toDay(r.month).slice(0, 7)), r.late ? `Corrected days of ${showMonth(toDay(r.day).slice(0, 7))}` : "The month", r.days, n(r.present), n(r.absent), n(r.onLeave), n(r.off), n(r.holiday), hours(r.minutes), hours(r.overtime)]),
  };
}
