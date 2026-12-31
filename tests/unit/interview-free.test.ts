// hiring-plan task 12 (FR-B1, FR-B2, FR-B4, FR-B6): when an interviewer is free, whom the plan picks, and an interviewer's hours. Indian time throughout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fits, freeTimes, offered, parseHours, pick, silent, type Interviewer } from "../../src/lib/interview-times/free";
import type { DayKind } from "../../src/lib/time/calendar";

// Monday 4 to Sunday 31 January 2027.
const D = (n: number) => `2027-01-${String(n).padStart(2, "0")}`;
const days = (...free: number[]): DayKind[] => Array.from({ length: 28 }, (_, i) => i + 4).map((n) => ({ day: D(n), work: [9, 10, 16, 17, 23, 24, 30, 31, ...free].includes(n) ? 0 : 2 }));
const at = (n: number, time: string) => new Date(`${D(n)}T${time}:00+05:30`);
const win = (n: number, from: string, to: string) => ({ start: at(n, from), end: at(n, to) });
const H = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const who = (id: string, { on = [[2, "14:00", "17:00"], [4, "14:00", "17:00"]], ...x }: Partial<Interviewer> & { on?: [number, string, string][] } = {}): Interviewer => ({
  id, name: id, hours: on.map(([day, from, to]) => ({ day, from: H(from), to: H(to) })), most: 3, taken: [], away: [], ...x });
const NOW = at(4, "11:00"); // a Monday
const base = { taken: [], days: days(), minutes: 45, now: NOW };
const says = (s: { interviewerId: string; startsAt: Date }[]) => s.map((x) => `${x.interviewerId} ${new Date(x.startsAt.getTime() + 330 * 60_000).toISOString().slice(8, 16)}`);
const picks = (x: Parameters<typeof pick>[0]) => { const p = pick(x); return p && says([p])[0]; };

test("the first free time from the next working day on, inside the hours", () => {
  assert.deepEqual(says(freeTimes({ ...base, people: [who("neha")] }, 5)), ["neha 05T14:00", "neha 05T14:45", "neha 05T15:30", "neha 05T16:15", "neha 07T14:00"]);
  assert.equal(picks({ ...base, people: [who("neha", { on: [[1, "09:00", "18:00"]] })] }), "neha 11T09:00", "never today, however early it is");
  assert.equal(picks({ ...base, minutes: 200, people: [who("neha")] }), null, "longer than the hours");
});

test("weekends, holidays, days off, whole or half, and another interview are not free", () => {
  assert.equal(picks({ ...base, days: days(5), people: [who("neha")] }), "neha 07T14:00", "a holiday where the job is");
  assert.equal(picks({ ...base, people: [who("neha", { on: [[6, "10:00", "12:00"], [1, "10:00", "12:00"]] })] }), "neha 11T10:00", "a Saturday off");
  assert.equal(picks({ ...base, people: [who("neha", { away: [{ day: D(5), part: 1 }, { day: D(5), part: 2 }] })] }), "neha 07T14:00");
  const on: [number, string, string][] = [[2, "10:00", "17:00"]];
  assert.deepEqual(says(freeTimes({ ...base, minutes: 90, people: [who("neha", { on, away: [{ day: D(5), part: 1 }] })] }, 2)), ["neha 05T13:00", "neha 05T14:30"], "away in the first half");
  assert.deepEqual(says(freeTimes({ ...base, minutes: 90, people: [who("neha", { on, away: [{ day: D(5), part: 2 }] })] }, 3)), ["neha 05T10:00", "neha 05T11:30", "neha 12T10:00"], "away in the second");
  assert.deepEqual(says(freeTimes({ ...base, people: [who("neha", { taken: [win(5, "14:20", "14:50")] })] }, 2)), ["neha 05T14:50", "neha 05T15:35"], "right after it is fine");
  assert.deepEqual(says(freeTimes({ ...base, taken: [win(5, "14:00", "16:30")], people: [who("neha")] }, 1)), ["neha 07T14:00"], "the candidate is busy elsewhere");
  assert.equal(picks({ ...base, people: [who("neha", { until: D(6) })], taken: [win(5, "14:00", "17:00")] }), null, "past their last day");
});

test("a half working day ends at one", () => {
  const half = days().map((d) => (d.day === D(5) ? { ...d, work: 1 } : d));
  assert.deepEqual(says(freeTimes({ ...base, days: half, minutes: 90, people: [who("neha", { on: [[2, "10:00", "17:00"]] })] }, 3)), ["neha 05T10:00", "neha 05T11:30", "neha 12T10:00"]);
});

test("no more than their most a day", () => {
  assert.equal(picks({ ...base, people: [who("neha", { most: 1, taken: [win(5, "09:00", "09:30")] })] }), "neha 07T14:00");
});

test("of those free that day, whoever has the fewest interviews that week; then the earliest time; then the name", () => {
  const busy = who("asha", { taken: [win(4, "09:00", "09:30"), win(8, "09:00", "09:30")] }), calm = who("neha", { on: [[2, "16:00", "17:00"]], taken: [win(15, "09:00", "09:30")] });
  assert.equal(picks({ ...base, people: [busy, calm] }), "neha 05T16:00", "next week's don't count");
  assert.equal(picks({ ...base, people: [who("omar", { on: [[2, "15:00", "17:00"]] }), who("neha")] }), "neha 05T14:00");
  assert.equal(picks({ ...base, people: [who("zoya"), who("neha")] }), "neha 05T14:00");
  assert.equal(picks({ ...base, people: [who("omar", { on: [[4, "09:00", "17:00"]] }), busy] }), "asha 05T14:00", "an earlier day comes first");
});

test("nobody within ten working days, without hours, or without anyone", () => {
  const off = [5, 6, 7, 8, 11, 12, 13, 14, 15, 18].flatMap((n) => ([1, 2] as const).map((part) => ({ day: D(n), part })));
  assert.equal(picks({ ...base, people: [who("neha", { away: off })] }), null, "free on the eleventh is too late");
  assert.equal(picks({ ...base, people: [who("neha", { on: [[1, "14:00", "17:00"]], away: off.filter((a) => a.day !== D(18)) })] }), "neha 18T14:00", "the tenth counts");
  assert.equal(picks({ ...base, people: [who("neha", { on: [] })] }), null);
  assert.equal(picks({ ...base, people: [] }), null);
});

test("up to six to choose from, two a day before a third", () => {
  assert.deepEqual(says(offered({ ...base, people: [who("neha")] })), ["neha 05T14:00", "neha 05T14:45", "neha 07T14:00", "neha 07T14:45", "neha 12T14:00", "neha 12T14:45"]);
  const oneDay = { ...base, people: [who("neha", { until: D(6) })] };
  assert.deepEqual(says(offered(oneDay)), ["neha 05T14:00", "neha 05T14:45", "neha 05T15:30", "neha 05T16:15"], "one day only: all of it");
  assert.deepEqual(says(offered(oneDay, at(5, "14:00"))), ["neha 05T14:45", "neha 05T15:30", "neha 05T16:15"], "never the time they have");
});

test("a chosen time is one of those there are, and free", () => {
  const x = { ...base, people: [who("neha")] };
  for (const [when, ok] of [[at(5, "14:00"), true], [at(5, "16:15"), true], [at(5, "16:16"), false], [at(5, "13:59"), false], [at(5, "14:01"), false], [at(6, "14:00"), false], [at(4, "14:00"), false], [new Date(NaN), false], [at(26, "14:00"), false]] as const) assert.equal(fits(x, when), ok, String(when));
  assert.equal(fits({ ...x, people: [who("neha", { taken: [win(5, "14:30", "15:00")] })] }, at(5, "14:00")), false);
});

test("silence counts in working days: asked on Friday, one day is over after Monday", () => {
  const asked = at(8, "18:00");
  assert.equal(silent(asked, 1, days(), at(9, "10:00")), false, "Saturday");
  assert.equal(silent(asked, 1, days(), at(11, "23:59")), false, "still Monday");
  assert.equal(silent(asked, 1, days(), at(12, "00:00")), true);
  assert.equal(silent(asked, 2, days(), at(12, "23:59")), false);
  assert.equal(silent(asked, 2, days(), at(13, "00:00")), true);
  assert.equal(silent(asked, 1, days(11), at(12, "10:00")), false, "Monday was a holiday");
});

test("hours are read as typed, and refused with a reason", () => {
  const ok = parseHours({ hours: [{ day: 4, from: "14:00", to: "17:00" }, { day: 2, from: "14:00", to: "15:00" }, { day: 2, from: "09:30", to: "11:00" }], most: 3, link: " https://meet.example.test/neha " });
  assert.deepEqual(ok, { hours: [{ day: 2, from: 570, to: 660 }, { day: 2, from: 840, to: 900 }, { day: 4, from: 840, to: 1020 }], most: 3, link: "https://meet.example.test/neha" });
  assert.deepEqual(parseHours({ hours: [], most: 2, link: "" }), { hours: [], most: 2, link: null }, "none: they take no interviews");
  const no = (x: object, why: RegExp) => { const r = parseHours({ hours: [{ day: 2, from: "14:00", to: "17:00" }], most: 2, link: "", ...x }); assert.ok("error" in r, JSON.stringify(x)); assert.match(r.error, why); };
  no({ hours: [{ day: 2, from: "17:00", to: "14:00" }] }, /Tuesday.*30 minutes/);
  no({ hours: [{ day: 2, from: "14:00", to: "14:20" }] }, /Tuesday.*30 minutes/);
  no({ hours: [{ day: 2, from: "14:00", to: "17:00" }, { day: 2, from: "16:00", to: "18:00" }] }, /Tuesday.*overlap/);
  no({ hours: [{ day: 8, from: "14:00", to: "17:00" }] }, /Reload/);
  no({ hours: [{ day: 2, from: "25:00", to: "26:00" }] }, /Reload/);
  no({ hours: "x" }, /Reload/);
  no({ hours: [null] }, /Reload/);
  no({ most: 0 }, /1 to 12/);
  no({ most: 13 }, /1 to 12/);
  no({ link: "http://x.example" }, /https/);
});
