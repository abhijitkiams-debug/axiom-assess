// hr-home task 3: when something on the dashboard is late (FR-B1, AC-B2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lateBy, pastBy, soonBy } from "../../src/lib/home/late";
import { calendar, OFFICE_WEEK } from "../../src/lib/time/calendar";
import { todayIn } from "../../src/lib/people/fields";

const days = (holidays: string[] = []) => calendar(() => OFFICE_WEEK, (d) => (holidays.includes(d) ? "Holiday" : undefined), "2027-01-01", "2027-03-31");
// 2027-01-13 is a Wednesday

test("two working days to answer: the weekend doesn't count", () => {
  const late = (today: string) => lateBy(days(), "2027-01-13", 2, today);
  assert.deepEqual(["2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16", "2027-01-17", "2027-01-18", "2027-01-19"].map(late), [0, 0, 0, 0, 0, 1, 2]);
  assert.equal(lateBy(days(), "2027-01-15", 2, "2027-01-19"), 0, "asked on Friday, due on Tuesday");
  assert.equal(lateBy(days(), "2027-01-16", 2, "2027-01-20"), 1, "asked on Saturday counts from Monday");
});

test("a holiday doesn't count, also one that is added later", () => {
  assert.equal(lateBy(days(), "2027-01-13", 2, "2027-01-18"), 1);
  assert.equal(lateBy(days(["2027-01-14"]), "2027-01-13", 2, "2027-01-18"), 0);
});

test("a limit of 0 is late from the next working day", () => {
  assert.equal(lateBy(days(), "2027-01-15", 0, "2027-01-15"), 0);
  assert.equal(lateBy(days(), "2027-01-15", 0, "2027-01-17"), 0);
  assert.equal(lateBy(days(), "2027-01-15", 0, "2027-01-18"), 1);
});

test("a day begins at the company's own midnight", () => {
  const at = new Date("2027-01-13T19:00:00Z"); // already Thursday in India, still Wednesday in London
  assert.equal(lateBy(days(), todayIn("Asia/Kolkata", at), 2, "2027-01-18"), 0);
  assert.equal(lateBy(days(), todayIn("Europe/London", at), 2, "2027-01-18"), 1);
});

test("a fixed date is late the day after it, weekend or not", () => {
  assert.deepEqual(["2027-01-14", "2027-01-15", "2027-01-16", "2027-01-18"].map((t) => pastBy("2027-01-15", t)), [0, 0, 1, 3]);
});

test("joining soon counts working days ahead", () => {
  const soon = (today: string) => soonBy(days(), "2027-01-20", 3, today); // a Wednesday: Friday, Monday and Tuesday are the last three
  assert.deepEqual(["2027-01-14", "2027-01-15", "2027-01-16", "2027-01-19", "2027-01-20", "2027-01-22"].map(soon), [false, true, true, true, true, true]);
});
