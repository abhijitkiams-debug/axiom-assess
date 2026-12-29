/**
 * Everything about people's days in one read (time-and-exit FR-C8): their marks, shift, leave, holidays and corrections, and what day.ts makes of
 * them. The caller checks who may see whom.
 */
import { companyZone } from "../people/access";
import { addDays, toDay, type Day } from "../people/fields";
import { eachDay, type DayKind, type Half } from "../time/calendar";
import { timelines, type Db, type Timeline } from "../time/timeline";
import { byDay, dayState, isOver, pastShift, PLACES,wallClock, type DayState, type Fix, type Rule, type Way } from "./day";

const MINUTE = 60_000;
export type MarkRow = { id: string; at: number; way: Way; late: boolean; place: keyof typeof PLACES | null; source: "APP" | "FILE" };
export type LeaveRow = Half & { typeId: string; name: string; paid: boolean; private: boolean };
export type Asked = { id: string; kind: "TIMES" | "LIEU"; inAt: number | null; outAt: number | null; amount: number | null; reason: string };
/** `extra`: minutes past the shift that may count as overtime. `answered`: what was said about them; nothing once there are more than were seen then. `overtime`: how many count. */
export type DayRow = DayState & {
  day: Day; kind: DayKind; rule: Rule | null; entityId: string | null; marks: MarkRow[]; leave: LeaveRow[]; asked: Asked | null; corrected: boolean;
  extra: number; answered: "APPROVED" | "DECLINED" | null; overtime: number;
};
export type PersonDays = { person: Timeline; days: DayRow[] };

/** From the database's columns to what day.ts reads. */
export const fixOf = (f: { inAt: number | null; outAt: number | null; amount: number | null }): Fix => (f.amount !== null ? { amount: f.amount } : { inAt: f.inAt!, outAt: f.outAt! });

/** These people's days, or everyone's, leaving out days they didn't work here. Times are minutes on the company's clock since 1970. */
export async function daysOf(db: Db, ids: string[] | null, from: Day, to: Day, today: Day, now: Date): Promise<Map<string, PersonDays>> {
  const who = ids && { employeeId: { in: ids } }, between = { gte: new Date(from), lte: new Date(to) };
  const [zone, { people }, marks, halves, types, fixes, answers] = await Promise.all([
    companyZone(db),
    timelines(db, ids, today, { rostersFrom: addDays(from, -3) }),
    // A night's marks lie on the dates around it, and the company's clock is up to 14 hours away from the server's.
    db.mark.findMany({ where: { ...who, at: { gte: new Date(addDays(from, -2)), lt: new Date(addDays(to, 3)) } }, select: { id: true, employeeId: true, at: true, receivedAt: true, way: true, source: true, place: true } }),
    db.leaveDay.findMany({ where: { ...who, day: between, request: { state: "APPROVED" } }, orderBy: { part: "asc" }, select: { employeeId: true, day: true, part: true, typeId: true } }),
    db.leaveType.findMany({ select: { id: true, name: true, paid: true, private: true } }),
    db.dayFix.findMany({ where: { ...who, day: between, state: { in: ["WAITING", "APPROVED"] } }, orderBy: [{ answeredAt: "asc" }, { createdAt: "asc" }] }),
    db.overtime.findMany({ where: { ...who, day: between }, select: { employeeId: true, day: true, minutes: true, state: true } }),
  ]);
  const clockAt = wallClock(zone), nowAt = clockAt(now), type = new Map(types.map((t) => [t.id, t])), answerOf = new Map(answers.map((o) => [`${o.employeeId} ${toDay(o.day)}`, o]));
  const [marksOf, halvesOf, fixesOf] = [Map.groupBy(marks, (m) => m.employeeId), Map.groupBy(halves, (h) => `${h.employeeId} ${toDay(h.day)}`), Map.groupBy(fixes, (f) => `${f.employeeId} ${toDay(f.day)}`)];

  return new Map([...people].map(([id, p]) => {
    const mine = byDay((marksOf.get(id) ?? []).map((m): MarkRow => ({
      id: m.id, at: clockAt(m.at), way: m.way as Way, late: m.source === "APP" && +m.receivedAt - +m.at >= MINUTE, place: m.place as MarkRow["place"], source: m.source as MarkRow["source"],
    })), (day) => p.marksBy(day)?.shift ?? null);
    const kinds = p.days(from, to);
    return [id, {
      person: p,
      days: eachDay(from, to).flatMap((day, i): DayRow[] => {
        if (!p.here(day)) return [];
        const rule = p.marksBy(day), rows = mine.get(day) ?? [], kind = kinds[i], fixed = fixesOf.get(`${id} ${day}`) ?? [];
        const leave = (halvesOf.get(`${id} ${day}`) ?? []).map((h): LeaveRow => { const t = type.get(h.typeId)!; return { day, part: h.part as 1 | 2, typeId: t.id, name: t.name, paid: t.paid, private: t.private }; });
        // The latest answer counts. A day in lieu says nothing about the day itself.
        const fix = fixed.findLast((f) => f.state === "APPROVED" && f.kind !== "LIEU"), asked = fixed.find((f) => f.state === "WAITING");
        const shift = rule?.shift ?? null, over = isOver(day, shift, nowAt), s = dayState({ kind, marks: rule ? rows : null, leave, shift, fix: fix && fixOf(fix), over });
        // Not where HR said how the day counts, nor where the hours give a day back.
        const owed = Math.max(0, kind.work - leave.filter((h) => h.part <= kind.work).length), answer = answerOf.get(`${id} ${day}`);
        const extra = over && fix?.kind !== "COUNT" && !fixed.some((f) => f.kind === "LIEU") ? pastShift(s.minutes, owed, shift) : 0;
        const flags = [...(rows.some((m) => m.late) ? ["Sent late"] : []), ...(["OUTSIDE", "MISSING"] as const).filter((x) => rows.some((m) => m.place === x)).map((x) => PLACES[x])];
        return [{
          ...s, odd: [...s.odd, ...flags], day, kind, rule, entityId: p.at(day).LEGAL_ENTITY ?? null, marks: rows, leave, corrected: !!fix,
          extra, answered: answer && answer.minutes >= extra ? (answer.state as DayRow["answered"]) : null, overtime: answer?.state === "APPROVED" ? Math.min(answer.minutes, extra) : 0,
          asked: asked ? { id: asked.id, kind: asked.kind as Asked["kind"], inAt: asked.inAt, outAt: asked.outAt, amount: asked.amount, reason: asked.reason } : null,
        }];
      }),
    }];
  }));
}
