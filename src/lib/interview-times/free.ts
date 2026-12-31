/** When an interviewer is free, and whom the hiring plan picks (hiring-plan FR-B1, FR-B2, FR-B4, FR-B6). Pure; Indian time, as interviews are everywhere. */
import { lateBy } from "../home/late";
import { istParts, meetingLink, overlaps } from "../interviews";
import { addDays, type Day } from "../people/fields";
import type { DayKind, Half } from "../time/calendar";

export type Win = { start: Date; end: Date };
/** `day`: 1 Monday to 7; the rest in minutes after midnight. */
export type HoursOn = { day: number; from: number; to: number };
/** `until`: their last day here, when known. */
export type Interviewer = { id: string; name: string; hours: HoursOn[]; most: number; taken: Win[]; away: Half[]; until?: Day | null };
export type Slot = { interviewerId: string; startsAt: Date; minutes: number };
/** `taken`: the candidate's other interviews. `days`: the working days where the job is, from today on. */
export type Asked = { people: Interviewer[]; taken: Win[]; days: DayKind[]; minutes: number; now: Date };

const AHEAD = 10, OFFER = 6, HALF = 13 * 60; // a half day ends, or starts, at one
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const dayOf = (d: Date): Day => istParts(d).date;
const at = (day: Day, minute: number) => new Date(Date.parse(day) + (minute - 330) * 60_000);
const weekday = (day: Day) => new Date(day).getUTCDay() || 7;
const during = (from: Day, to: Day): Win => ({ start: at(from, 0), end: at(to, 24 * 60) });

const halfOf = ({ day, part }: Half): Win => (part === 1 ? { start: at(day, 0), end: at(day, HALF) } : { start: at(day, HALF), end: at(day, 24 * 60) });
/** They won't be here then: on leave, or after their last day. */
export const absent = (p: Pick<Interviewer, "away" | "until">, w: Win): boolean => (!!p.until && dayOf(w.start) > p.until) || p.away.some((a) => overlaps(halfOf(a), w));

const ahead = (x: Asked) => x.days.filter((d) => d.day > dayOf(x.now) && d.work > 0).slice(0, AHEAD);

/** What is left of somebody's hours on a day. */
function open(x: Asked, p: Interviewer, { day, work }: DayKind): Win[] {
  if ((p.until && day > p.until) || p.taken.filter((t) => overlaps(t, during(day, day))).length >= p.most) return [];
  const not = [...p.taken, ...x.taken, ...p.away.map(halfOf), ...(work === 1 ? [halfOf({ day, part: 2 })] : [])];
  return not.reduce(
    (free, n) => free.flatMap((f) => (overlaps(f, n) ? [{ start: f.start, end: n.start }, { start: n.end, end: f.end }].filter((w) => w.start < w.end) : [f])),
    p.hours.filter((h) => h.day === weekday(day)).map((h) => ({ start: at(day, h.from), end: at(day, h.to) })),
  );
}

const slots = (x: Asked, p: Interviewer, d: DayKind): Slot[] => open(x, p, d).flatMap((w) =>
  Array.from({ length: Math.floor((+w.end - +w.start) / (x.minutes * 60_000)) }, (_, i) => ({ interviewerId: p.id, startsAt: new Date(+w.start + i * x.minutes * 60_000), minutes: x.minutes })))
  .sort((a, b) => +a.startsAt - +b.startsAt);

export const freeTimes = (x: Asked, most: number): Slot[] =>
  ahead(x).flatMap((d) => x.people.flatMap((p) => slots(x, p, d)).sort((a, b) => +a.startsAt - +b.startsAt)).slice(0, most);

/** On the first day anyone is free: whoever has the fewest interviews that week, then the earliest time, then the name. */
export function pick(x: Asked): Slot | null {
  for (const d of ahead(x)) {
    const monday = addDays(d.day, 1 - weekday(d.day)), week = during(monday, addDays(monday, 6));
    const [best] = x.people.flatMap((p) => slots(x, p, d).slice(0, 1).map((slot) => ({ slot, name: p.name, load: p.taken.filter((t) => overlaps(t, week)).length })))
      .sort((a, b) => a.load - b.load || +a.slot.startsAt - +b.slot.startsAt || a.name.localeCompare(b.name));
    if (best) return best.slot;
  }
  return null;
}

/** Up to six times to choose from, two a day before a third; never the one they have. */
export function offered(x: Asked, except?: Date): Slot[] {
  const all = freeTimes(x, Infinity).filter((s) => +s.startsAt !== +(except ?? 0)), seen = new Map<Day, number>();
  const nth = all.map((s) => { const d = dayOf(s.startsAt), n = seen.get(d) ?? 0; seen.set(d, n + 1); return { s, late: n > 1 }; });
  return [...nth.filter((n) => !n.late), ...nth.filter((n) => n.late)].slice(0, OFFER).map((n) => n.s).sort((a, b) => +a.startsAt - +b.startsAt);
}

/** Is this one of the times there are? Any other minute is refused, so nobody cuts up an interviewer's hours, or feels their way through them. */
export const fits = (x: Asked, when: Date): boolean => freeTimes(x, Infinity).some((s) => +s.startsAt === +when);

/** No answer within so many working days, counted as the dashboard counts "late". */
export const silent = (asked: Date, most: number, days: DayKind[], now: Date): boolean => lateBy(days, dayOf(asked), most, dayOf(now)) > 0;

const minute = (s: unknown) => { const m = typeof s === "string" ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s) : null; return m ? +m[1] * 60 + +m[2] : NaN; };

/** An interviewer's hours as their page sends them. */
export function parseHours(input: { hours: unknown; most: unknown; link: unknown }): { hours: HoursOn[]; most: number; link: string | null } | { error: string } {
  const wrong = { error: "These hours couldn't be read. Reload the page and try again." };
  if (!Array.isArray(input.hours) || input.hours.length > 21) return wrong;
  const hours = input.hours.map((h) => ({ day: Number(h?.day), from: minute(h?.from), to: minute(h?.to) })).sort((a, b) => a.day - b.day || a.from - b.from);
  if (hours.some((h) => !DAYS[h.day - 1] || isNaN(h.from) || isNaN(h.to))) return wrong;
  const short = hours.find((h) => h.to - h.from < 30), twice = hours.find((h, i) => i > 0 && hours[i - 1].day === h.day && hours[i - 1].to > h.from);
  if (short) return { error: `On ${DAYS[short.day - 1]}, the end has to be at least 30 minutes after the start.` };
  if (twice) return { error: `On ${DAYS[twice.day - 1]}, two of your times overlap.` };
  const most = Number(input.most), link = meetingLink(typeof input.link === "string" ? input.link : "");
  if (!Number.isInteger(most) || most < 1 || most > 12) return { error: "Choose 1 to 12 interviews a day." };
  return link !== null && typeof link === "object" ? link : { hours, most, link };
}
