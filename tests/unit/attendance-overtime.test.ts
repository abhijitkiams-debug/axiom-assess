// time-and-exit task 29: hours past the shift, and the limits of the law HR is warned at (FR-C10).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pastShift, saysExtra, type ShiftOf } from "../../src/lib/attendance/day";
import { quarterOf, strain, weekOf } from "../../src/lib/attendance/limits";
import { calendar, OFFICE_WEEK } from "../../src/lib/time/calendar";

const DAY: ShiftOf = { startsAt: 540, endsAt: 1080, breakMinutes: 60, grace: 10 }; // 8 hours

test("hours past the shift count from half an hour; on a day off all of them do", () => {
  assert.equal(pastShift(480 + 90, 2, DAY), 90);
  assert.equal(pastShift(480 + 29, 2, DAY), 0, "a few minutes at the door are not overtime");
  assert.equal(pastShift(480 + 30, 2, DAY), 30);
  assert.equal(pastShift(300, 1, DAY), 60, "a half day owes half the shift");
  assert.equal(pastShift(300, 0, DAY), 300);
  assert.equal(pastShift(400, 2, DAY), 0);
  assert.equal(pastShift(null, 2, DAY), 0);
  assert.equal(pastShift(900, 2, null), 0, "without a shift there is nothing to be past");
});

test("hours on a day off are not called hours past a shift", () => {
  assert.equal(saysExtra({ extra: 150, minutes: 630 }), "2 h 30 min past the shift");
  assert.equal(saysExtra({ extra: 480, minutes: 480 }), "8 h on a day off");
});

test("a week over 48 hours, or without a day of rest, is said", () => {
  const week = (minutes: (number | null)[], present: number[] = []) => minutes.map((m, i) => ({ minutes: m, present: present[i] ?? 0 }));
  assert.deepEqual(strain(week([480, 480, 480, 480, 480, 480, null])), [], "exactly 48 hours is within it");
  assert.deepEqual(strain(week([480, 480, 480, 480, 480, 481, null])), ["48 h 1 min in the week"]);
  assert.deepEqual(strain(week([60, 60, 60, 60, 60, 60, 60])), ["No day of rest"]);
  assert.deepEqual(strain(week([null, 60, 60, 60, 60, 60, 60], [100])), ["No day of rest"], "HR counted the first as present");
  assert.deepEqual(strain(week([60, 60, 60, 60, 60, 60])), [], "six days are not a week");
});

test("weeks start on Monday, quarters in January, April, July and October", () => {
  assert.deepEqual(["2027-05-31", "2027-06-01", "2027-06-06"].map(weekOf), ["2027-05-31", "2027-05-31", "2027-05-31"]);
  assert.deepEqual(quarterOf("2027-06-01"), { from: "2027-04-01", to: "2027-06-30" });
  assert.deepEqual(quarterOf("2026-12-29"), { from: "2026-10-01", to: "2026-12-31" });
});

test("a rostered day replaces the pattern's; a holiday stays one", () => {
  const roster: Record<string, number> = { "2027-06-01": 0, "2027-06-05": 2, "2027-06-03": 2 };
  const days = calendar(() => OFFICE_WEEK, (d) => (d === "2027-06-03" ? "Festival" : undefined), "2027-06-01", "2027-06-06", (d) => roster[d]);
  assert.deepEqual(days.map((d) => [d.work, d.holiday]), [[0, undefined], [2, undefined], [0, "Festival"], [2, undefined], [2, undefined], [0, undefined]]);
});
