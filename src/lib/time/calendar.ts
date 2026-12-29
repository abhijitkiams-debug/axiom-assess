/**
 * What kind of day it is for someone: working, half, off or a holiday (time-and-exit, DESIGN section 1). Pure.
 * Leave, exit and attendance all ask here, so they cannot disagree.
 */
import { addDays, type Day } from "../people/fields";

/** Halves worked on each day, repeating from a Monday: 0 off, 1 half (the first), 2 working. */
export type Pattern = { startsOn: Day; days: number[] };
export type DayKind = { day: Day; work: number; holiday?: string };
export type Half = { day: Day; part: 1 | 2 };

/** For whoever no pattern is set for: Monday to Friday. */
export const OFFICE_WEEK: Pattern = { startsOn: "2024-01-01", days: [2, 2, 2, 2, 2, 0, 0] };

export const daysBetween = (from: Day, to: Day) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export function eachDay(from: Day, to: Day): Day[] {
  return Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));
}
export function workOn(p: Pattern, day: Day): number {
  const n = p.days.length;
  return p.days[((daysBetween(p.startsOn, day) % n) + n) % n];
}

/** `rosteredOn`: the halves a published roster gives a day, instead of the pattern's. A holiday stays one. */
export const calendar = (patternOn: (day: Day) => Pattern, holidayOn: (day: Day) => string | undefined, from: Day, to: Day, rosteredOn: (day: Day) => number | undefined = () => undefined): DayKind[] =>
  eachDay(from, to).map((day) => {
    const holiday = holidayOn(day);
    return holiday === undefined ? { day, work: rosteredOn(day) ?? workOn(patternOn(day), day) } : { day, work: 0, holiday };
  });

/** Half a working day counts as one: somebody is there to pay. */
export function nthWorkingDayAfter(days: DayKind[], after: Day, n: number): Day {
  const found = days.filter((d) => d.day > after && d.work > 0)[n - 1];
  if (!found) throw new Error("There are not enough days in this calendar");
  return found.day;
}

/** The halves a request uses, and the days inside it that are free. `fromHalf`: it starts with the second half; `toHalf`: it ends with the first. */
export function cost(days: DayKind[], x: { fromHalf: boolean; toHalf: boolean }, countsOff: boolean): { half: Half[]; free: DayKind[] } {
  const half = days.flatMap((d, i) => ([1, 2] as const)
    .filter((part) => (countsOff || part <= d.work) && !(x.fromHalf && i === 0 && part === 1) && !(x.toHalf && i === days.length - 1 && part === 2))
    .map((part) => ({ day: d.day, part })));
  return { half, free: countsOff ? [] : days.filter((d) => d.work === 0) };
}
