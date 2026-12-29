// time-and-exit task 23: one state a day, from marks, shift, leave, holidays and corrections (FR-C6, FR-C8, AC-C2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { byDay, dayState, instant, isOver, nextWay, wallClock, type MarkAt, type ShiftOf, type Way } from "../../src/lib/attendance/day";
import type { DayKind, Half } from "../../src/lib/time/calendar";

const DAY: ShiftOf = { startsAt: 540, endsAt: 1080, breakMinutes: 60, grace: 10 }; // 9 to 6, 8 hours
const NIGHT: ShiftOf = { startsAt: 1320, endsAt: 360, breakMinutes: 0, grace: 10 }; // 10 at night to 6
const at = (when: string, way: Way = null): MarkAt => ({ at: Date.parse(`${when.replace(" ", "T")}:00Z`) / 60_000, way });
const pair = (day: string, from: string, to: string) => [at(`${day} ${from}`, "IN"), at(`${day} ${to}`, "OUT")];
const D = "2027-06-01"; // a Tuesday
const work: DayKind = { day: D, work: 2 };
const state = (x: Partial<Parameters<typeof dayState>[0]>) => dayState({ kind: work, marks: [], leave: [], shift: DAY, over: true, ...x });
const half = (part: 1 | 2): Half => ({ day: D, part });
const parts = (s: ReturnType<typeof dayState>) => [s.present, s.absent, s.onLeave, s.off, s.holiday];

test("a whole day, half a day and almost nothing, rounded to the nearest half", () => {
  const full = state({ marks: pair(D, "09:00", "18:00") });
  assert.deepEqual([full.state, full.minutes, full.why, full.odd], ["PRESENT", 480, "In 09:00, out 18:00", []]);
  assert.equal(state({ marks: pair(D, "09:00", "16:00") }).state, "PRESENT"); // 6 of 8 hours
  const short = state({ marks: pair(D, "09:00", "13:00") });
  assert.deepEqual([short.state, short.minutes, parts(short)], ["HALF", 240, [50, 50, 0, 0, 0]]);
  assert.deepEqual([state({ marks: pair(D, "09:00", "10:30") }).state, parts(state({ marks: pair(D, "09:00", "10:30") }))], ["ABSENT", [0, 100, 0, 0, 0]]);
});

test("the break is taken off once, however it was marked", () => {
  const lunch = [...pair(D, "09:00", "13:00"), ...pair(D, "14:00", "18:00")];
  assert.equal(state({ marks: lunch }).minutes, 480, "they marked out for it");
  assert.equal(state({ marks: [...pair(D, "09:00", "13:00"), ...pair(D, "13:20", "18:00")] }).minutes, 480, "a shorter one still counts as the break");
  assert.equal(state({ marks: [...pair(D, "09:00", "12:00"), ...pair(D, "14:00", "18:00")] }).minutes, 420);
});

test("late and early are said beyond the minutes of grace, and don't change the day by themselves", () => {
  assert.deepEqual(state({ marks: pair(D, "09:10", "17:50") }).odd, []);
  const s = state({ marks: pair(D, "09:25", "17:20") });
  assert.deepEqual([s.state, s.odd], ["PRESENT", ["Came 25 min late", "Left 40 min early"]]);
  assert.deepEqual(state({ marks: pair(D, "13:30", "18:00"), leave: [half(1)] }).odd, [], "not on a day with half a day’s leave");
});

test("anything unclear is incomplete, never a guess", () => {
  for (const [marks, why] of [
    [[at(`${D} 09:00`, "IN")], "In 09:00, and no Out"], [[at(`${D} 18:00`, "OUT")], "Out 18:00, and no In"],
    [[at(`${D} 09:00`, "IN"), at(`${D} 12:00`, "IN"), at(`${D} 18:00`, "OUT")], "Two Ins in a row, at 09:00 and 12:00"],
    [[...pair(D, "09:00", "17:00"), at(`${D} 18:00`, "OUT")], "Two Outs in a row, at 17:00 and 18:00"],
    [[at(`${D} 09:00`)], "Only one mark, at 09:00"],
    [[at(`${D} 09:00`), at(`${D} 09:01`)], "Only one mark, at 09:00"], // pressed twice at the door
  ] as [MarkAt[], string][]) {
    const s = state({ marks });
    assert.deepEqual([s.state, s.why, parts(s)], ["INCOMPLETE", why, [0, 0, 0, 0, 0]]);
  }
});

test("a file without In and Out counts from the first mark to the last", () => {
  const s = state({ marks: [at(`${D} 18:05`), at(`${D} 08:55`), at(`${D} 13:00`)] });
  assert.deepEqual([s.state, s.minutes], ["PRESENT", 490]);
});

test("no marks on a working day is absent; before the day is over it is still open", () => {
  assert.deepEqual([state({}).state, state({}).why], ["ABSENT", "No marks and no leave"]);
  assert.equal(state({ over: false }).state, "OPEN");
  assert.deepEqual([state({ over: false, marks: [at(`${D} 09:00`, "IN")] }).state, state({ over: false, marks: [at(`${D} 09:00`, "IN")] }).why], ["OPEN", "In since 09:00"]);
  assert.equal(state({ over: false, marks: pair(D, "09:00", "18:00") }).state, "PRESENT");
});

test("whoever doesn't mark is present unless on leave (D9)", () => {
  assert.deepEqual([state({ marks: null }).state, state({ marks: null }).why], ["PRESENT", "Doesn’t mark attendance"]);
  assert.deepEqual(parts(state({ marks: null, leave: [half(2)] })), [50, 0, 50, 0, 0]);
  assert.equal(state({ marks: null, over: false }).state, "PRESENT");
});

test("leave and holidays come first (AC-C2)", () => {
  const all = state({ leave: [half(1), half(2)] });
  assert.deepEqual([all.state, parts(all), all.odd], ["LEAVE", [0, 0, 100, 0, 0], []]);
  const am = state({ leave: [half(1)], marks: pair(D, "13:30", "18:00") });
  assert.deepEqual([am.state, parts(am), am.why], ["HALF", [50, 0, 50, 0, 0], "Half a day’s leave. In 13:30, out 18:00"]);
  const gone = state({ leave: [half(1)] });
  assert.deepEqual([gone.state, parts(gone), gone.why], ["HALF", [0, 50, 50, 0, 0], "Half a day’s leave. No marks for the rest"]);
  assert.equal(state({ leave: [half(1)], marks: [at(`${D} 13:30`, "IN")] }).state, "INCOMPLETE");
  const holiday = { day: D, work: 0, holiday: "Founders’ day" };
  assert.deepEqual([state({ kind: holiday }).state, state({ kind: holiday }).why, parts(state({ kind: holiday }))], ["HOLIDAY", "Founders’ day", [0, 0, 0, 0, 100]]);
  assert.equal(state({ kind: holiday, leave: [half(1), half(2)] }).state, "LEAVE", "leave that counts days off");
  assert.deepEqual([state({ kind: { day: D, work: 0 } }).state, parts(state({ kind: { day: D, work: 0 } }))], ["OFF", [0, 0, 0, 100, 0]]);
});

test("work on a day off, a holiday or a day of leave is said, with its hours", () => {
  const s = state({ kind: { day: D, work: 0 }, marks: pair(D, "09:00", "18:00") });
  assert.deepEqual([s.state, s.minutes, s.odd], ["OFF", 480, ["Worked on a day off"]]);
  assert.deepEqual(state({ kind: { day: D, work: 0, holiday: "x" }, marks: pair(D, "09:00", "18:00") }).odd, ["Worked on a holiday"]);
  assert.deepEqual(state({ leave: [half(1), half(2)], marks: pair(D, "09:00", "18:00") }).odd, ["Marked while on leave"]);
  assert.deepEqual([state({ kind: { day: D, work: 0 }, marks: [at(`${D} 09:00`, "IN")] }).state, state({ kind: { day: D, work: 0 }, marks: [at(`${D} 09:00`, "IN")] }).minutes], ["OFF", null]);
});

test("a day that is half working needs half", () => {
  const sat: DayKind = { day: D, work: 1 };
  assert.deepEqual([state({ kind: sat, marks: pair(D, "09:00", "13:00") }).state, parts(state({ kind: sat, marks: pair(D, "09:00", "13:00") }))], ["PRESENT", [50, 0, 0, 50, 0]]);
  assert.deepEqual([state({ kind: sat, leave: [half(1)] }).state, parts(state({ kind: sat, leave: [half(1)] }))], ["LEAVE", [0, 0, 50, 50, 0]]);
  assert.deepEqual(parts(state({ kind: sat })), [0, 50, 0, 50, 0]);
});

test("an approved correction decides, and the day says so", () => {
  const s = state({ marks: [at(`${D} 09:00`, "IN")], fix: { inAt: 540, outAt: 1080 } });
  assert.deepEqual([s.state, s.minutes, s.why], ["PRESENT", 480, "Corrected: in 09:00, out 18:00"]);
  assert.deepEqual([state({ fix: { amount: 50 } }).state, state({ fix: { amount: 0 } }).state, state({ fix: { amount: 100 } }).why], ["HALF", "ABSENT", "Counted as present by HR"]);
  assert.deepEqual(parts(state({ fix: { amount: 100 }, leave: [half(1)] })), [50, 0, 50, 0, 0], "leave still counts first");
  assert.equal(state({ kind: { day: D, work: 0 }, fix: { inAt: 540, outAt: 1080 } }).minutes, 480);
});

test("without a shift, In and Out make a whole day", () => {
  assert.equal(state({ shift: null, marks: pair(D, "11:00", "12:00") }).state, "PRESENT");
  assert.equal(state({ shift: null, marks: [at(`${D} 11:00`, "IN")] }).state, "INCOMPLETE");
});

test("every day adds up to one, whatever is on it", () => {
  for (const kind of [work, { day: D, work: 1 }, { day: D, work: 0 }, { day: D, work: 0, holiday: "x" }]) {
    for (const leave of [[], [half(1)], [half(2)], [half(1), half(2)]]) for (const marks of [null, [], pair(D, "09:00", "13:00"), pair(D, "09:00", "18:00")]) {
      const s = state({ kind, leave, marks });
      assert.equal(parts(s).reduce((a, b) => a + b, 0), 100, JSON.stringify({ kind, leave, marks, s }));
    }
  }
});

test("a mark belongs to the nearest shift, so a night's hours belong to the day it started, also over a month end", () => {
  const night = byDay([at("2027-06-30 21:50", "IN"), at("2027-07-01 06:05", "OUT")], () => NIGHT);
  assert.deepEqual([...night.keys()], ["2027-06-30"]);
  const s = dayState({ kind: { day: "2027-06-30", work: 2 }, marks: night.get("2027-06-30")!, leave: [], shift: NIGHT, over: true });
  assert.deepEqual([s.state, s.minutes, s.why], ["PRESENT", 495, "In 21:50, out 06:05 the next day"]);
  assert.deepEqual([...byDay([at("2027-06-02 18:10", "IN"), at("2027-06-03 01:30", "OUT")], () => DAY).keys()], ["2027-06-02"], "up to eight hours after the end");
  assert.deepEqual([...byDay([at("2027-06-03 05:10", "IN")], () => DAY).keys()], ["2027-06-03"], "from four hours before the start");
  assert.deepEqual([...byDay([at("2027-06-03 03:30", "IN")], () => DAY).keys()], ["2027-06-03"], "near no shift: the date it was made");
  assert.deepEqual([...byDay([at("2027-06-03 01:00", "OUT")], () => null).keys()], ["2027-06-03"], "nor without a shift");
  // From nights to days: Out at 6 ends the night, In at 8:55 starts the day.
  const turn = byDay([at("2027-06-02 22:00", "IN"), at("2027-06-03 06:00", "OUT"), at("2027-06-03 08:55", "IN"), at("2027-06-03 18:00", "OUT")], (d) => (d <= "2027-06-02" ? NIGHT : DAY));
  assert.deepEqual([...turn].map(([d, m]) => [d, m.length]), [["2027-06-02", 2], ["2027-06-03", 2]]);
});

test("a day is over eight hours after its shift; the button says what comes next", () => {
  const now = (s: string) => at(s).at;
  assert.equal(isOver(D, DAY, now("2027-06-02 01:59")), false);
  assert.equal(isOver(D, DAY, now("2027-06-02 02:00")), true);
  assert.equal(isOver(D, NIGHT, now("2027-06-02 13:59")), false);
  assert.equal(isOver(D, null, now("2027-06-02 00:00")), true);
  const next = (marks: MarkAt[], when: string, shift: ShiftOf | null = DAY) => nextWay(marks, now(when), () => shift);
  assert.equal(next([], `${D} 09:00`), "IN");
  assert.equal(next([at(`${D} 09:00`, "IN")], `${D} 18:00`), "OUT");
  assert.equal(next(pair(D, "09:00", "13:00"), `${D} 14:00`), "IN");
  assert.equal(next([at(`${D} 09:00`, "IN")], "2027-06-02 09:00"), "IN", "yesterday's Out was forgotten");
  assert.equal(next([at(`${D} 22:00`, "IN")], "2027-06-02 06:00", NIGHT), "OUT");
});

test("times are read in the company's own zone", () => {
  assert.equal(wallClock("Asia/Kolkata")(new Date("2027-05-31T20:00:30Z")), at(`${D} 01:30`).at);
  const london = wallClock("Europe/London");
  assert.equal(london(new Date("2027-03-28T00:59:00Z")), at("2027-03-28 00:59").at);
  assert.equal(london(new Date("2027-03-28T01:00:00Z")), at("2027-03-28 02:00").at);
});

test("a time on the company's clock becomes the right moment, also around a change of the clocks", () => {
  const at = (s: string) => Date.parse(`${s}:00Z`) / 60_000;
  assert.equal(instant(at("2027-06-02T09:05"), wallClock("Asia/Kolkata")).toISOString(), "2027-06-02T03:35:00.000Z");
  assert.equal(instant(at("2027-03-28T09:00"), wallClock("Europe/London")).toISOString(), "2027-03-28T08:00:00.000Z");
  assert.equal(instant(at("2027-03-28T00:30"), wallClock("Europe/London")).toISOString(), "2027-03-28T00:30:00.000Z");
});
