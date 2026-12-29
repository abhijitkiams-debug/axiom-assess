/**
 * Hours past the shift (time-and-exit FR-C10). Nobody asks for them: they are read from the marks, and count only once a manager or HR says so.
 * Never by oneself (BR-1). HR is warned at the limits in limits.ts.
 */
import { prisma } from "../db";
import { leaveWrite } from "../leave/entries";
import { mayAnswer } from "../leave/requests";
import type { Viewer } from "../people/access";
import { Refused } from "../people/changes";
import { addDays, isDay, type Day } from "../people/fields";
import { hours } from "./day";
import { daysOf } from "./days";
import { quarterOf, QUARTER_MOST, strain } from "./limits";
import { comparedFrom } from "./sheet";
import { markedDays, type ListedDay, type Who } from "./views";

export type Extra = { employeeId: string; day: Day; minutes: number; was: "APPROVED" | "DECLINED" | null };

/** Each on its own. `minutes` and `was`: the hours and the answer the page showed, so nobody approves hours or undoes an answer they didn't see. */
export async function answerOvertime(v: Viewer, rows: Extra[], yes: boolean, now = new Date()): Promise<{ done: number; refused: { id: string; why: string }[] }> {
  const refused: { id: string; why: string }[] = [], state = yes ? "APPROVED" : "DECLINED";
  for (const { employeeId, day, minutes, was } of rows) {
    try {
      if (!isDay(day) || !(await mayAnswer(v, employeeId))) throw new Refused("That day was not found. Reload the page.");
      await leaveWrite([employeeId], async (tx) => {
        const d = (await daysOf(tx, [employeeId], day, day, v.today, now)).get(employeeId)?.days[0];
        if (!d?.extra || d.extra !== minutes) throw new Refused("These hours have changed. Reload the page.");
        if (d.answered !== was) throw new Refused("Someone answered meanwhile. Reload the page.");
        const from = d.entityId && (await comparedFrom(tx, d.entityId));
        if (from && day < from) throw new Refused("That is too long ago: payroll is done with that month.");
        const data = { minutes, state, answeredById: v.userId, answeredAt: new Date() };
        await tx.overtime.upsert({ where: { employeeId_day: { employeeId, day: new Date(day) } }, create: { ...data, employeeId, day: new Date(day) }, update: data });
        await tx.auditLog.create({ data: { actorId: v.userId, action: `attendance.overtime.${yes ? "approve" : "decline"}`, entity: "employee", entityId: employeeId, meta: { day, minutes, was } } });
      });
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      refused.push({ id: `${employeeId} ${day}`, why: e.message });
    }
  }
  return { done: rows.length - refused.length, refused };
}

export type Warning = Who & { why: string[] };
/** A week, from its Monday, for HR: whose hours are too many, and every day past its shift. */
export async function hoursWeek(v: Viewer, monday: Day, now = new Date()): Promise<{ warnings: Warning[]; extra: ListedDay[] }> {
  const to = addDays(monday, 6), days = await markedDays(v, { from: monday, to }, now);
  if (!days.length) return { warnings: [], extra: [] };
  // A week can lie in two quarters: the one with more overtime counts.
  const people = Map.groupBy(days, (d) => d.id), most = new Map<string, number>();
  for (const q of [quarterOf(monday), quarterOf(to)]) {
    const sums = await prisma.overtime.groupBy({ by: ["employeeId"], where: { employeeId: { in: [...people.keys()] }, state: "APPROVED", day: { gte: new Date(q.from), lte: new Date(q.to) } }, _sum: { minutes: true } });
    for (const s of sums) most.set(s.employeeId, Math.max(most.get(s.employeeId) ?? 0, s._sum.minutes ?? 0));
  }
  const warnings = [...people].map(([id, own]): Warning => {
    const sum = most.get(id) ?? 0, { number, name } = own[0];
    return { id, number, name, why: [...strain(own.map(({ day: d }) => ({ minutes: d.minutes, present: d.present || d.marks.length }))), ...(sum >= QUARTER_MOST ? [`${hours(sum)} of overtime this quarter`] : [])] };
  });
  return { warnings: warnings.filter((w) => w.why.length), extra: days.filter((d) => d.day.extra) };
}
