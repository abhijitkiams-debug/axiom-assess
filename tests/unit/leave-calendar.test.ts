// time-and-exit task 2 (AC-A1): which days someone works, and how many a request uses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calendar, cost, OFFICE_WEEK, type Pattern } from "../../src/lib/time/calendar";

const SATURDAYS: Pattern = { startsOn: "2027-01-04", days: [2, 2, 2, 2, 2, 1, 0] }; // Saturday mornings
const CREW: Pattern = { startsOn: "2027-01-04", days: [0, 0, 2, 2, 2, 2, 2] }; // Monday and Tuesday off
const ROTATING: Pattern = { startsOn: "2027-01-04", days: [2, 2, 2, 2, 2, 0, 0, 0, 2, 2, 2, 2, 2, 0] };
const HOLIDAYS: Record<string, string> = { "2027-01-15": "Pongal", "2027-01-26": "Republic Day" };
const days = (p: Pattern | ((d: string) => Pattern), from: string, to: string) => calendar(typeof p === "function" ? p : () => p, (d) => HOLIDAYS[d], from, to);
const whole = { fromHalf: false, toHalf: false };
const used = (p: Parameters<typeof days>[0], from: string, to: string, x = whole, countsOff = false) => cost(days(p, from, to), x, countsOff).half.length / 2;

test("a pattern repeats both ways from its first Monday", () => {
  assert.deepEqual(days(ROTATING, "2027-01-04", "2027-01-17").map((d) => d.work), ROTATING.days.map((w, i) => (i === 11 ? 0 : w)), "the 15th is a holiday");
  assert.deepEqual(days(ROTATING, "2026-12-21", "2027-01-03").map((d) => d.work), ROTATING.days, "the two weeks before it starts");
  assert.deepEqual(days(OFFICE_WEEK, "2027-01-04", "2027-01-10").map((d) => d.work), [2, 2, 2, 2, 2, 0, 0]);
});

test("the same request, Thursday to Monday over a holiday, uses each person's own working days", () => {
  assert.equal(used(OFFICE_WEEK, "2027-01-14", "2027-01-18"), 2);
  assert.equal(used(SATURDAYS, "2027-01-14", "2027-01-18"), 2.5);
  assert.equal(used(CREW, "2027-01-14", "2027-01-18"), 3);
  assert.equal(used(ROTATING, "2027-01-14", "2027-01-18"), 3, "Friday is the holiday, Sunday is off");
});

test("the free days inside it are named", () => {
  const { free } = cost(days(OFFICE_WEEK, "2027-01-14", "2027-01-18"), whole, false);
  assert.deepEqual(free.map((d) => [d.day, d.holiday]), [["2027-01-15", "Pongal"], ["2027-01-16", undefined], ["2027-01-17", undefined]]);
});

test("half days: only the halves worked count", () => {
  const half = { fromHalf: true, toHalf: true };
  assert.deepEqual(cost(days(OFFICE_WEEK, "2027-01-22", "2027-01-25"), half, false).half, [{ day: "2027-01-22", part: 2 }, { day: "2027-01-25", part: 1 }]);
  assert.equal(used(OFFICE_WEEK, "2027-01-20", "2027-01-20", { fromHalf: false, toHalf: true }), 0.5);
  assert.equal(used(OFFICE_WEEK, "2027-01-20", "2027-01-20", half), 0, "from the second half to the first is nothing");
  assert.equal(used(SATURDAYS, "2027-01-23", "2027-01-23"), 0.5);
  assert.equal(used(SATURDAYS, "2027-01-23", "2027-01-23", { fromHalf: true, toHalf: false }), 0, "Saturday afternoon is free anyway");
});

test("a rule that counts days off counts every day", () => {
  assert.equal(used(OFFICE_WEEK, "2027-01-14", "2027-01-18", whole, true), 5);
  assert.deepEqual(cost(days(OFFICE_WEEK, "2027-01-14", "2027-01-18"), whole, true).free, []);
});

test("a pattern that changes midway counts each day by its own", () => {
  assert.equal(used((d) => (d < "2027-01-11" ? OFFICE_WEEK : CREW), "2027-01-08", "2027-01-13"), 2, "Friday, then Wednesday");
});
