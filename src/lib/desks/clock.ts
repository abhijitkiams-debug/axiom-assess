/**
 * When an answer is due (run-the-day FR-C6, AC-C2). Pure. Working days of the desk are counted from the day after it was asked; days spent waiting
 * for the person are not. Worked out each time, so a holiday added later counts.
 */
import type { Day } from "../people/fields";
import type { DayKind } from "../time/calendar";

/** The desk asked something back on `from`; the person said something on `to`, or hasn't yet. That day itself still belonged to the desk, `to` to them. */
export type Wait = { from: Day; to: Day | null };
/** `days`: the calendar of the desk's location, from the day it was asked. */
export type Clock = { asked: Day; n: number; days: DayKind[]; waits: Wait[] };

const counted = (x: Clock) => x.days.filter((d) => d.day > x.asked && d.work > 0 && !x.waits.some((w) => d.day > w.from && (w.to === null || d.day <= w.to)));

/** The last day to answer in time; null while it waits for the person. */
export function dueDay(x: Clock): Day | null {
  if (x.waits.some((w) => w.to === null)) return null;
  let due = (counted(x)[x.n - 1] ?? x.days.at(-1)!).day; // a calendar with too few working days ends the count, not the page
  // Asked back on its last day: in time, and due again on the first working day from their answer on.
  for (const w of x.waits) if (w.from <= due && w.to! >= due) due = (x.days.find((d) => d.day >= w.to! && d.work > 0) ?? x.days.at(-1)!).day;
  return due;
}

/** What is written down when it is closed on `on`. */
export function closing(x: Clock, on: Day): { took: number; late: boolean } {
  const y = { ...x, waits: x.waits.map((w) => ({ ...w, to: w.to ?? on })) };
  return { took: counted(y).filter((d) => d.day <= on).length, late: on > dueDay(y)! };
}

/** From what was said, in order. */
export function waitsOf(entries: { step: string; on: Day }[]): Wait[] {
  const waits: Wait[] = [];
  for (const e of entries) {
    const last = waits.at(-1), open = last && last.to === null ? last : null;
    if (e.step === "WAIT" && !open) waits.push({ from: e.on, to: null });
    else if (open && ["SAID", "REPLY", "ANSWER", "CLOSED"].includes(e.step)) open.to = e.on;
  }
  return waits;
}
