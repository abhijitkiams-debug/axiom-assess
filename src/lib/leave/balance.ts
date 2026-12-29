/**
 * What leave someone is given, when, and what is left on any date (time-and-exit, DESIGN section 5, ADR-010). Pure.
 * A balance is the sum of entries. `project` adds to the entries that exist those still to come, up to a date: the hourly job writes them
 * when their day arrives, and a page asks for a later date. Both use this, so what is promised and what is given cannot differ.
 * Amounts are whole hundredths of a day.
 */
import { addDays, type Day } from "../people/fields";
import { daysBetween, type Half } from "../time/calendar";

export type Give = "YEARLY" | "MONTHLY" | "WORKED" | "HAND" | "NONE";
export type EntryKind = "OPENING" | "EARNED" | "LEAVING" | "GIVEN" | "TAKEN" | "RETURNED" | "CARRIED" | "LAPSED" | "ENCASH" | "CORRECTED";
export type Rule = {
  id: string; typeId: string; startsOn: Day; offered: boolean; give: Give; days: number; workedPer: number | null; workedAfter: number | null;
  carry: number | null; rest: "LAPSE" | "ENCASH"; lapseDays: number | null; forWorking: boolean;
};
export type Policy = { id: string; yearMonth: number; rules: Rule[] };
/** `made`: not in the database yet. "write" when its day comes; "confirm" when HR confirms the year end. */
export type Entry = { typeId: string; year: Day; amount: number; kind: EntryKind; on: Day; lapsesOn: Day | null; key: string | null; made?: "write" | "confirm" };
export type Person = {
  joinedOn: Day; lastDay: Day | null;
  spell: number; // 1, or more for someone who came back
  spans: { from: Day; policy: Policy | null }[]; // in order, each until the next, none before they joined
  worked: (from: Day, to: Day) => number; // halves worked
};
export type Year = { from: Day; to: Day };

const DAY = 100;
const toHalfDay = (n: number) => Math.round(n / 50) * 50;
/** The first of the month, so many months on. */
const month = (day: Day, plus = 0): Day => {
  const n = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + plus;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}-01`;
};
const later = (a: Day, b: Day) => (a > b ? a : b);
const earlier = (a: Day, b: Day) => (a < b ? a : b);

export const policyOn = (p: Pick<Person, "spans">, day: Day) => p.spans.findLast((s) => s.from <= day)?.policy ?? null;
/** What the policy says about a type on a day; null when it doesn't offer it. */
export function ruleOn(policy: Policy | null, typeId: string, day: Day): Rule | null {
  const r = policy?.rules.filter((x) => x.typeId === typeId && x.startsOn <= day).reduce<Rule | null>((a, b) => (a && a.startsOn > b.startsOn ? a : b), null);
  return r?.offered ? r : null;
}

/** Their leave years, from the first day a policy covers them until the one that holds `upTo`. After a move to a policy whose year starts in another month, one year is short. */
export function leaveYears(p: Person, upTo: Day): Year[] {
  const first = p.spans.find((s) => s.policy);
  if (!first) return [];
  let start = first.policy!.yearMonth, at = later(first.from, p.joinedOn);
  let from = `${at.slice(0, 4)}-${String(start).padStart(2, "0")}-01`;
  if (from > at) from = month(from, -12);
  const years: Year[] = [];
  const end = p.lastDay ? earlier(upTo, later(p.lastDay, at)) : upTo;
  do {
    start = policyOn(p, later(from, at))?.yearMonth ?? start;
    let next = month(from, 1);
    while (Number(next.slice(5, 7)) !== start) next = month(next, 1);
    years.push({ from, to: addDays(next, -1) });
    from = at = next;
  } while (from <= end);
  return years;
}
export const yearOf = (years: Year[], day: Day): Year | null => years.find((y) => y.from <= day && day <= y.to) ?? null;

/** A share of an amount for part of a stretch, to half a day; all of it for the whole. */
const share = (amount: number, from: Day, to: Day, whole: Year) =>
  from > to ? 0 : from <= whole.from && to >= whole.to ? amount : toHalfDay((amount * (daysBetween(from, to) + 1)) / (daysBetween(whole.from, whole.to) + 1));

type Window = { key: string; from: Day; to: Day; whole: Year; amount: (r: Rule) => number };
/** The stretches a rule gives for: the year, or each month of it. A year that doesn't divide by twelve still adds up. */
const known = new Map<string, Window[]>(); // the same for everyone with that year, and there are few
function windows(y: Year, give: Give): Window[] {
  const key = `${y.from} ${y.to} ${give}`;
  if (!known.has(key)) known.set(key, cut(y, give));
  return known.get(key)!;
}
function cut(y: Year, give: Give): Window[] {
  const full = { from: month(y.to, -11), to: y.to };
  if (give === "YEARLY") return [{ key: y.from, ...y, whole: full, amount: (r) => r.days }];
  const list: Window[] = [];
  for (let from = y.from; from < y.to; from = month(from, 1)) {
    const k = (Number(from.slice(0, 4)) - Number(full.from.slice(0, 4))) * 12 + Number(from.slice(5, 7)) - Number(full.from.slice(5, 7));
    const w = { from, to: addDays(month(from, 1), -1) };
    list.push({ key: from.slice(0, 7), ...w, whole: w, amount: (r) => Math.round((r.days * (k + 1)) / 12) - Math.round((r.days * k) / 12) });
  }
  return list;
}

/** The parts of a window under one policy each, and the day in it from which the type is given. */
function parts(p: Person, w: Year, typeId: string, give: Give) {
  return p.spans.flatMap((s, i) => {
    const from = later(s.from, w.from), to = earlier(p.spans[i + 1] ? addDays(p.spans[i + 1].from, -1) : w.to, w.to);
    return s.policy && from <= to ? [{ policy: s.policy, from, to }] : [];
  }).flatMap((s, i) => {
    const starts = ruleOn(s.policy, typeId, s.from) ? s.from : s.policy.rules.filter((r) => r.typeId === typeId && r.offered && r.startsOn > s.from && r.startsOn <= s.to).map((r) => r.startsOn).sort()[0];
    const rule = starts ? ruleOn(s.policy, typeId, starts) : null;
    return rule?.give === give ? [{ rule, from: starts, to: s.to, n: i }] : [];
  });
}

const typesOf = (p: Person) => [...new Set(p.spans.flatMap((s) => s.policy?.rules.map((r) => r.typeId) ?? []))];

/** Everything the policies give in a year, each with the day it counts from and a key that makes it count once. Worked out once for a person as loaded: asking and confirming go over it many times. */
const given = new WeakMap<Person, Map<string, Entry[]>>();
function grants(p: Person, y: Year): Entry[] {
  const mine = given.get(p) ?? new Map<string, Entry[]>(), key = `${y.from} ${y.to}`;
  given.set(p, mine);
  if (!mine.has(key)) mine.set(key, granted(p, y));
  return mine.get(key)!;
}
function granted(p: Person, y: Year): Entry[] {
  const out: Entry[] = [];
  const put = (typeId: string, key: string, amount: number, on: Day) => {
    if (amount) out.push({ typeId, year: y.from, amount, kind: "EARNED", on, lapsesOn: null, key: `${p.spell > 1 ? `${p.spell}:` : ""}${key}` });
  };
  for (const typeId of typesOf(p)) {
    for (const give of ["YEARLY", "MONTHLY"] as const) for (const w of windows(y, give)) for (const s of parts(p, w, typeId, give)) {
      const key = s.n ? `${w.key}:${s.n + 1}` : w.key;
      put(typeId, key, share(w.amount(s.rule), s.from, w.to, w.whole), s.from);
      if (s.to < w.to) put(typeId, `${key}:moved`, -share(w.amount(s.rule), addDays(s.to, 1), w.to, w.whole), addDays(s.to, 1));
    }
    for (const w of windows(y, "WORKED")) {
      const on = p.lastDay ? earlier(w.to, p.lastDay) : w.to;
      const s = parts(p, w, typeId, "WORKED").find((x) => x.from <= on && on <= x.to);
      if (!s || on < w.from) continue;
      const earned = (to: Day) => {
        const days = to < y.from ? 0 : p.worked(y.from, to) / 2;
        return days >= s.rule.workedAfter! ? Math.floor(days / s.rule.workedPer!) * DAY : 0;
      };
      put(typeId, w.key, earned(on) - earned(addDays(w.from, -1)), on);
    }
  }
  return p.lastDay ? out.filter((e) => e.on <= p.lastDay!) : out;
}

/** What leaving takes back: the share after the last day, and months given after it. */
function unearned(p: Person, y: Year, typeId: string, have: Entry[]): number {
  const L = p.lastDay!;
  const late = have.filter((e) => e.kind === "EARNED" && e.on > L).reduce((n, e) => n + e.amount, 0);
  const part = (["YEARLY", "MONTHLY"] as const).flatMap((give) => windows(y, give).filter((w) => w.from <= L && L < w.to).flatMap((w) =>
    parts(p, w, typeId, give).filter((s) => s.from <= L && L <= s.to).map((s) => share(w.amount(s.rule), addDays(L, 1), w.to, w.whole))));
  return late + part.reduce((a, b) => a + b, 0);
}

const sum = (l: Entry[]) => l.reduce((n, e) => n + e.amount, 0);
const MOVED = /-\d\d:/; // a grant's key with more after its date: the part after a move, or what a move took back

/** The entries that exist, and those still to come up to a date. */
export function project(p: Person, entries: Entry[], upTo: Day): Entry[] {
  const all = entries.filter((e) => p.spell === 1 || e.on >= p.joinedOn);
  const years = leaveYears(p, upTo);
  const keys = new Set(all.map((e) => `${e.typeId} ${e.key}`));
  const opened = new Map<string, Day>();
  for (const e of all) if (e.kind === "OPENING") opened.set(e.typeId, later(opened.get(e.typeId) ?? e.on, e.on));
  // What a move or an ended policy gave and took back is a difference too: either can be changed or taken back later.
  const moves = Map.groupBy(all.filter((e) => e.kind === "EARNED" && MOVED.test(e.key ?? "")), (e) => `${e.year} ${e.typeId} ${e.key!.split("~")[0]}`);
  const closed = (typeId: string, on: Day) => on <= (opened.get(typeId) ?? "") || (p.lastDay !== null && on > p.lastDay);
  for (const y of years) {
    for (const e of grants(p, y)) {
      if (e.on > upTo || closed(e.typeId, e.on)) continue;
      const id = `${y.from} ${e.typeId} ${e.key}`, was = moves.get(id);
      moves.delete(id);
      const amount = e.amount - sum(was ?? []);
      if (was ? amount : !keys.has(`${e.typeId} ${e.key}`)) all.push({ ...e, amount, key: was ? `${e.key}~${was.length + 1}` : e.key, made: "write" });
    }
    for (const [id, was] of moves) {
      const [e] = was;
      if (id.startsWith(y.from) && sum(was) && !closed(e.typeId, e.on)) all.push({ ...e, amount: -sum(was), key: `${e.key!.split("~")[0]}~${was.length + 1}`, made: "write" });
    }
  }
  // Leaving is a difference: it can be set, moved and taken back.
  const gone = p.lastDay !== null && p.lastDay <= upTo;
  for (const year of new Set([...years.map((y) => y.from), ...all.filter((e) => e.kind === "LEAVING" || (gone && e.on > p.lastDay!)).map((e) => e.year)])) {
    const y = years.find((x) => x.from === year);
    for (const typeId of new Set([...typesOf(p), ...all.map((e) => e.typeId)])) {
      const mine = all.filter((e) => e.typeId === typeId && e.year === year), done = mine.filter((e) => e.kind === "LEAVING");
      const amount = -(gone ? (y ? unearned(p, y, typeId, mine) : sum(mine.filter((e) => e.kind === "EARNED" && e.on > p.lastDay!))) : 0) - sum(done);
      if (amount) all.push({ typeId, year, amount, kind: "LEAVING", on: gone ? p.lastDay! : done.at(-1)!.on, lapsesOn: null, key: `${p.spell > 1 ? `${p.spell}:` : ""}leaving:${year}:${done.length + 1}`, made: "write" });
    }
  }
  // Year by year: days with an end date lapse on it, and what is left at the end carries, lapses or is marked.
  years.forEach((y, i) => {
    const next = years[i + 1], over = y.to < upTo && !!next;
    for (const typeId of new Set(all.filter((e) => e.year === y.from).map((e) => e.typeId))) {
      const lots = Map.groupBy(all.filter((e) => e.year === y.from && e.typeId === typeId), (e) => e.lapsesOn);
      const put = (x: Pick<Entry, "amount" | "kind" | "on" | "lapsesOn"> & { year?: Day; made: "write" | "confirm" }) => { if (x.amount) all.push({ typeId, year: y.from, key: null, ...x }); };
      const carry = (amount: number, lapsesOn: Day | null) => {
        put({ amount: -amount, kind: "CARRIED", on: y.to, lapsesOn, made: "confirm" });
        put({ amount, kind: "CARRIED", on: next!.from, lapsesOn, year: next!.from, made: "confirm" });
      };
      for (const [lapsesOn, lot] of lots) {
        const left = sum(lot);
        if (lapsesOn !== null) {
          if (left > 0 && lapsesOn <= y.to && lapsesOn < upTo) put({ amount: -left, kind: "LAPSED", on: addDays(lapsesOn, 1), lapsesOn, made: "write" });
          else if (left > 0 && lapsesOn > y.to && over) carry(left, lapsesOn);
        } else if (left && over) {
          const rule = ruleOn(policyOn(p, y.to), typeId, y.to);
          const gone = -sum(lot.filter((e) => e.kind === "CARRIED" && e.on === y.to)); // confirmed before, and days came back since
          const keep = rule ? Math.min(left, Math.max(0, (rule.carry ?? Infinity) - gone)) : left; // a type their policy lacks goes along whole
          carry(keep, null);
          put({ amount: keep - left, kind: rule?.rest === "ENCASH" ? "ENCASH" : "LAPSED", on: y.to, lapsesOn: null, made: "confirm" });
        }
      }
    }
  });
  return all.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : b.amount - a.amount));
}

/** What is left of each type at the end of a day. */
export function balanceOn(p: Person, entries: Entry[], day: Day): Map<string, number> {
  const years = leaveYears(p, day), y = yearOf(years, day) ?? years.at(-1);
  const left = new Map<string, number>();
  if (y) for (const e of project(p, entries, day)) if (e.year === y.from && e.on <= day) left.set(e.typeId, (left.get(e.typeId) ?? 0) + e.amount);
  return left;
}

/** The entries for taking these halves, each from its own year and from the days that lapse soonest. `short`: what the balance doesn't cover: in each year, from the first half that would leave it, leave already booked, or their last day's balance, below nothing. */
export function take(p: Person, entries: Entry[], typeId: string, halves: Half[]): { entries: Entry[]; short: Half[] } {
  const taken: Entry[] = [], over: Half[] = [];
  let last = [...halves.map((h) => h.day), ...entries.map((e) => e.on)].reduce(later, "");
  if (p.lastDay && p.lastDay <= addDays(last, 366)) last = later(last, p.lastDay); // a later year has days of its own
  const years = leaveYears(p, last);
  let dry: Year | null = null;
  for (const h of halves) {
    const y = yearOf(years, h.day);
    if (!y || y === dry) { over.push(h); continue; }
    const now = project(p, [...entries, ...taken], last).filter((e) => e.typeId === typeId);
    const lots = Map.groupBy(now.filter((e) => e.year === y.from && e.lapsesOn !== null && e.lapsesOn >= h.day && e.kind !== "LAPSED"), (e) => e.lapsesOn!);
    // Counting everything already booked from it, also later.
    const lot = [...lots].filter(([, l]) => sum(l.filter((e) => e.on <= h.day || e.amount < 0)) >= DAY / 2).map(([d]) => d).sort()[0] ?? null;
    const one: Entry = { typeId, year: y.from, amount: -DAY / 2, kind: "TAKEN", on: h.day, lapsesOn: lot, key: null };
    let run = 0, at = "";
    // A year below nothing would hand that on to the next on its last day, which doesn't cover it.
    const short = project(p, [...entries, ...taken, one], last).filter((e) => e.typeId === typeId && !(e.made === "confirm" && e.amount > 0 && e.year !== e.on)).sort((a, b) => (a.year < b.year ? -1 : a.year > b.year ? 1 : 0)).some((e) => {
      if (e.year !== at) { run = 0; at = e.year; }
      run += e.amount;
      return run < 0 && e.on >= h.day;
    });
    if (short) { dry = y; over.push(h); continue; }
    const same = taken.at(-1);
    if (same && same.on === one.on && same.lapsesOn === one.lapsesOn) same.amount += one.amount;
    else taken.push(one);
  }
  return { entries: taken, short: over };
}
