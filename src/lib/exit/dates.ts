/** The dates of probation, notice and final wages (time-and-exit, DESIGN section 6). Pure. */
import { addDays, type Day, type EmploymentType } from "../people/fields";
import { nthWorkingDayAfter, type DayKind } from "../time/calendar";
import type { ExitKind } from "./words";

/** Null means any. `months`: 0 for no probation. Notice in days, during probation and after it. */
export type Term = { id: string; entityId: string | null; employmentType: EmploymentType | null; months: number; noticeDuring: number; noticeAfter: number };

const exact = (t: Term) => (t.entityId ? 2 : 0) + (t.employmentType ? 1 : 0);
/** The entry that names the most comes first: entity and type, then entity, then type, then everyone else. */
export const byExact = (a: Term, b: Term) => exact(b) - exact(a);
export const termFor = (terms: Term[], entityId: string | null, type: EmploymentType | null): Term =>
  [...terms].sort(byExact).find((t) => (!t.entityId || t.entityId === entityId) && (!t.employmentType || t.employmentType === type))!;

/** The same date some months later, or the last day of a shorter month. */
function monthsLater(day: Day, n: number): { day: Day; short: boolean } {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + n, 0));
  const short = d > last.getUTCDate();
  if (!short) last.setUTCDate(d);
  return { day: last.toISOString().slice(0, 10), short };
}
/** The last day of probation. */
export function probationEnd(joinedOn: Day, months: number): Day {
  const { day, short } = monthsLater(joinedOn, months);
  return short ? day : addDays(day, -1);
}
/** What notice gives. Someone who asks to stay longer keeps the day they asked for. */
export function lastDayFor(given: Day, noticeDays: number, asked: Day | null): Day {
  const day = addDays(given, noticeDays);
  return asked && asked > day ? asked : day;
}
/** SPEC section 9: the second working day after leaving, two months on retirement or death. `days` starts after the last day. */
export const wagesDue = (kind: ExitKind, lastDay: Day, days: DayKind[]): Day =>
  kind === "RETIRED" || kind === "DIED" ? monthsLater(lastDay, 2).day : nthWorkingDayAfter(days, lastDay, 2);
