/**
 * What a day was for someone (time-and-exit FR-C6, FR-C8, DESIGN section 7): one state, worked out from their marks, shift, leave, holidays and
 * approved corrections, with the reason in words. Pure, so pages, the month's sheet and tests can't disagree.
 * Times are minutes on the company's own clock, counted from 1970.
 * shortcut: hours over a change to or from summer time are out by that hour; count real minutes once a customer is outside India.
 */
import { addDays, toDay, type Day } from "../people/fields";
import type { DayKind, Half } from "../time/calendar";

export type Way = "IN" | "OUT" | null; // null: a device's file that doesn't say
export type MarkAt = { at: number; way: Way };
/** Minutes after midnight. An end at or before the start is the next day. */
export type ShiftOf = { startsAt: number; endsAt: number; breakMinutes: number; grace: number };
export type RuleWay = "APP" | "PLACE" | "FILE";
export type Rule = { id: string; way: RuleWay; shift: (ShiftOf & { id: string; name: string }) | null };
export type Fix = { inAt: number; outAt: number } | { amount: number };
export type State = "PRESENT" | "HALF" | "LEAVE" | "HOLIDAY" | "OFF" | "ABSENT" | "INCOMPLETE" | "OPEN";
/** The parts are hundredths of a day and add up to 100, or to nothing while the day is incomplete or not over. `odd`: worth a look, changes nothing. */
export type DayState = { state: State; minutes: number | null; why: string; odd: string[]; present: number; absent: number; onLeave: number; off: number; holiday: number };

/** NONE: taken out of a sheet by a later correction. */
export const STATE_LABEL = { PRESENT: "Present", HALF: "Part of the day", LEAVE: "On leave", HOLIDAY: "Holiday", OFF: "Day off", ABSENT: "Absent", INCOMPLETE: "Incomplete", OPEN: "Not over", NONE: "Taken out" } as const satisfies Record<State | "NONE", string>;
export const STATE_TONE = { PRESENT: "green", HALF: "amber", LEAVE: "brand", HOLIDAY: "gray", OFF: "gray", ABSENT: "red", INCOMPLETE: "amber", OPEN: "gray", NONE: "gray" } as const satisfies Record<State | "NONE", string>;
export const PLACES = { SITE: "At a site", OUTSIDE: "Outside every site", KEPT: "Place kept", MISSING: "Place not sent" } as const;

const [BEFORE, AFTER, MIDNIGHT] = [4 * 60, 8 * 60, 1440];
const SAME = 5; // minutes: pressed twice at the door, not a day of work
const PAST_LEAST = 30; // minutes past a shift worth asking a manager about

const dayNumber = (day: Day) => Date.parse(day) / 60_000;
const dayOf = (at: number): Day => toDay(new Date(Math.floor(at / MIDNIGHT) * MIDNIGHT * 60_000));
export const clock = (at: number) => { const m = ((at % MIDNIGHT) + MIDNIGHT) % MIDNIGHT; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
export const hours = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`);
/** Times as a correction holds them: minutes after midnight, an Out past 1440 on the next day. */
export const saysTimes = (t: { inAt: number; outAt: number }) => `In ${clock(t.inAt)}, out ${clock(t.outAt)}${t.outAt >= MIDNIGHT ? " the next day" : ""}`;
const length = (s: ShiftOf) => (s.endsAt - s.startsAt + MIDNIGHT) % MIDNIGHT;
export const saysShift = (s: ShiftOf) => `${clock(s.startsAt)} to ${clock(s.endsAt)}`;

/** Minutes past what the shift asks of a day with `work` halves; none on a day off, so all of them. */
export function pastShift(minutes: number | null, work: number, shift: ShiftOf | null): number {
  const past = minutes === null || !shift ? 0 : minutes - Math.round(((length(shift) - shift.breakMinutes) * work) / 2);
  return past >= PAST_LEAST ? past : 0;
}
export const saysExtra = (d: { extra: number; minutes: number | null }) => `${hours(d.extra)} ${d.extra === d.minutes ? "on a day off" : "past the shift"}`;

/** Turns a moment into minutes on a zone's clock. Offsets change at most every quarter of an hour, so each is looked up once. */
export function wallClock(zone: string): (d: Date) => number {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const known = new Map<number, number>();
  return (d) => {
    const minute = Math.floor(+d / 60_000), slot = Math.floor(minute / 15);
    if (!known.has(slot)) {
      const p = Object.fromEntries(f.formatToParts(new Date(slot * 900_000)).map((x) => [x.type, Number(x.value)]));
      known.set(slot, Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 60_000 - slot * 15);
    }
    return minute + known.get(slot)!;
  };
}

/** The other way round: the moment that clock shows `at`. */
export function instant(at: number, clockAt: (d: Date) => number): Date {
  const near = at - (clockAt(new Date(at * 60_000)) - at); // right, unless the clocks changed in between
  return new Date((near - (clockAt(new Date(near * 60_000)) - at)) * 60_000);
}

/** The day each mark belongs to: that of the nearest shift, from four hours before its start to eight after its end; otherwise its own date. */
export function byDay<M extends MarkAt>(marks: M[], shiftOn: (day: Day) => ShiftOf | null): Map<Day, M[]> {
  const near = (m: M): Day => {
    const own = dayOf(m.at);
    const found = [addDays(own, -1), own, addDays(own, 1)].flatMap((day) => {
      const s = shiftOn(day);
      if (!s) return [];
      const start = dayNumber(day) + s.startsAt, end = start + length(s);
      if (m.at < start - BEFORE || m.at > end + AFTER) return [];
      return [{ day, away: Math.max(start - m.at, m.at - end, 0) }];
    });
    // Between two shifts as near as each other, an In starts the later one.
    return found.sort((a, b) => a.away - b.away || (m.way === "IN" ? 1 : -1) * (a.day < b.day ? 1 : -1))[0]?.day ?? own;
  };
  return Map.groupBy([...marks].sort((a, b) => a.at - b.at), near);
}

export const isOver = (day: Day, shift: ShiftOf | null, now: number) => now >= dayNumber(day) + (shift ? shift.startsAt + length(shift) + AFTER : MIDNIGHT);

/** What the button does next: Out after an In of the same working day, otherwise In. */
export function nextWay(marks: MarkAt[], now: number, shiftOn: (day: Day) => ShiftOf | null): "IN" | "OUT" {
  const last = marks.reduce<MarkAt | null>((a, m) => (!a || m.at >= a.at ? m : a), null);
  if (last?.way !== "IN") return "IN";
  return byDay([last, { at: now, way: "OUT" }], shiftOn).size === 1 ? "OUT" : "IN";
}

type Read = { minutes: number; from: number; to: number } | { problem: string } | null;
/** The time between In and Out, or what is unclear about it. */
function read(marks: MarkAt[], shift: ShiftOf | null): Read {
  const m = [...marks].sort((a, b) => a.at - b.at);
  if (!m.length) return null;
  const first = m[0], last = m[m.length - 1];
  if (m.some((x) => x.way === null)) return last.at - first.at < SAME ? { problem: `Only one mark, at ${clock(first.at)}` } : { minutes: worked(last.at - first.at, 0, shift), from: first.at, to: last.at };
  const twice = m.findIndex((x, i) => i > 0 && x.way === m[i - 1].way);
  if (twice > 0) return { problem: `Two ${m[twice].way === "IN" ? "Ins" : "Outs"} in a row, at ${clock(m[twice - 1].at)} and ${clock(m[twice].at)}` };
  if (first.way === "OUT") return { problem: `Out ${clock(first.at)}, and no In` };
  if (last.way === "IN") return { problem: `In ${clock(last.at)}, and no Out` };
  const inside = m.reduce((sum, x) => sum + (x.way === "OUT" ? x.at : -x.at), 0);
  return { minutes: worked(inside, last.at - first.at - inside, shift), from: first.at, to: last.at };
}
/** Without the part of the break they didn't mark out for. Whoever stays half the shift or less has had none. */
function worked(inside: number, gaps: number, shift: ShiftOf | null): number {
  if (!shift) return inside;
  return Math.max(inside - Math.max(0, shift.breakMinutes - gaps), Math.min(inside, Math.floor(length(shift) / 2)));
}
const times = (from: number, to: number) => `${clock(from)}, out ${clock(to)}${Math.floor(to / MIDNIGHT) > Math.floor(from / MIDNIGHT) ? " the next day" : ""}`;

/** `marks`: those of this day by byDay(), or null for whoever doesn't mark. `leave`: approved halves. `over`: nothing more can come. */
export function dayState(x: { kind: DayKind; marks: MarkAt[] | null; leave: Half[]; shift: ShiftOf | null; fix?: Fix; over: boolean }): DayState {
  const { kind, leave, shift, fix } = x, isHoliday = kind.holiday !== undefined;
  const timed = fix && "inAt" in fix ? fix : null, counted = fix && "amount" in fix ? fix.amount : null;
  const r: Read = timed ? { minutes: worked(timed.outAt - timed.inAt, 0, shift), from: timed.inAt, to: timed.outAt } : read(x.marks ?? [], shift);
  const done = r && "minutes" in r ? r : null;

  const onLeave = leave.length * 50;
  const need = Math.max(0, kind.work - leave.filter((h) => h.part <= kind.work).length) * 50; // what they owe of the day
  const free = 100 - onLeave - need;
  const day = { minutes: done?.minutes ?? null, odd: [] as string[], onLeave, off: isHoliday ? 0 : free, holiday: isHoliday ? free : 0 };
  const said = done ? `${timed ? "Corrected: in" : "In"} ${times(done.from, done.to)}` : "";

  if (!need) {
    const odd = r && !timed ? [onLeave ? "Marked while on leave" : isHoliday ? "Worked on a holiday" : "Worked on a day off"] : [];
    const state = onLeave ? "LEAVE" as const : isHoliday ? "HOLIDAY" as const : "OFF" as const;
    return { ...day, state, odd, present: 0, absent: 0, why: [onLeave ? "On leave" : kind.holiday ?? "Day off", said].filter(Boolean).join(". ") };
  }

  const lead = onLeave ? "Half a day’s leave. " : "";
  const whole = (present: number, why: string, odd: string[] = []): DayState => ({
    ...day, odd, present, absent: need - present, why: lead + why,
    state: present === need && !onLeave ? "PRESENT" : !present && !onLeave ? "ABSENT" : "HALF",
  });
  const not = (state: "OPEN" | "INCOMPLETE", why: string): DayState => ({ ...day, state, why: lead + why, present: 0, absent: 0, onLeave: 0, off: 0, holiday: 0 });

  if (counted !== null) return whole(Math.min(counted, need), `Counted as ${counted === 100 ? "present" : counted ? "half a day" : "absent"} by HR`);
  if (x.marks === null && !timed) return whole(need, "Doesn’t mark attendance");
  if (!r) return x.over ? whole(0, lead ? "No marks for the rest" : "No marks and no leave") : not("OPEN", "No marks yet");
  if (!done) {
    const last = x.marks!.reduce((a, m) => (m.at > a.at ? m : a));
    return x.over || !("problem" in r) || !r.problem.endsWith("no Out") ? not("INCOMPLETE", "problem" in r ? r.problem : "") : not("OPEN", `In since ${clock(last.at)}`);
  }
  // To the nearest half day of the shift's hours.
  const halves = shift ? Math.round((done.minutes / (length(shift) - shift.breakMinutes)) * 2) : 2;
  const present = Math.min(halves * 50, need);
  if (!x.over && !timed && present < need) return not("OPEN", said);
  const odd: string[] = [];
  if (shift && !timed && need === 100) {
    const start = dayNumber(kind.day) + shift.startsAt, late = done.from - start, early = start + length(shift) - done.to;
    if (late > shift.grace) odd.push(`Came ${hours(late)} late`);
    if (early > shift.grace) odd.push(`Left ${hours(early)} early`);
  }
  return whole(present, said, odd);
}
