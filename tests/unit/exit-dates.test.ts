// time-and-exit tasks 13 to 15: the dates of probation, notice and final wages (FR-B1, FR-B6, FR-B11, AC-B4). Pure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lastDayFor, probationEnd, termFor, wagesDue, type Term } from "../../src/lib/exit/dates";
import { calendar, nthWorkingDayAfter, OFFICE_WEEK, type Pattern } from "../../src/lib/time/calendar";

const days = (from: string, to: string, holidays: string[] = [], pattern: Pattern = OFFICE_WEEK) => calendar(() => pattern, (d) => (holidays.includes(d) ? "Holiday" : undefined), from, to);

test("probation ends the day before the same date, months later, also from the end of a long month", () => {
  assert.equal(probationEnd("2027-01-01", 6), "2027-06-30");
  assert.equal(probationEnd("2027-03-15", 6), "2027-09-14");
  assert.equal(probationEnd("2027-08-31", 6), "2028-02-29");
  assert.equal(probationEnd("2027-01-29", 1), "2027-02-28");
});

test("the entry that names the most wins, whatever the order", () => {
  const term = (id: string, entityId: string | null, employmentType: Term["employmentType"]): Term => ({ id, entityId, employmentType, months: 6, noticeDuring: 30, noticeAfter: 60 });
  const all = [term("rest", null, null), term("intern", null, "INTERN"), term("acme", "acme", null), term("both", "acme", "INTERN")];
  const pick = (e: string | null, t: Term["employmentType"]) => [termFor(all, e, t).id, termFor([...all].reverse(), e, t).id];
  assert.deepEqual(pick("acme", "INTERN"), ["both", "both"]);
  assert.deepEqual(pick("acme", "PERMANENT"), ["acme", "acme"]);
  assert.deepEqual(pick("beta", "INTERN"), ["intern", "intern"]);
  assert.deepEqual(pick("beta", null), ["rest", "rest"]);
});

test("notice counts from the day after it is given; staying longer keeps the day they asked for", () => {
  assert.equal(lastDayFor("2027-01-25", 60, null), "2027-03-26");
  assert.equal(lastDayFor("2027-01-25", 60, "2027-02-10"), "2027-03-26", "sooner is HR's to allow");
  assert.equal(lastDayFor("2027-01-25", 60, "2027-04-30"), "2027-04-30");
});

test("final wages are due on the second working day after the last day", () => {
  assert.equal(wagesDue("RESIGNED", "2027-03-26", days("2027-03-27", "2027-04-30")), "2027-03-30", "Friday to Tuesday");
  assert.equal(wagesDue("DISMISSED", "2027-03-26", days("2027-03-27", "2027-04-30", ["2027-03-29"])), "2027-03-31", "a holiday on Monday");
  assert.equal(wagesDue("RESIGNED", "2027-03-28", days("2027-03-29", "2027-04-30")), "2027-03-30", "a last day on a Sunday");
  assert.equal(wagesDue("RESIGNED", "2027-03-26", days("2027-03-27", "2027-04-30", [], { startsOn: "2024-01-01", days: [2, 2, 2, 2, 2, 1, 0] })), "2027-03-29", "half a Saturday is a working day");
  assert.equal(wagesDue("RETIRED", "2027-12-31", []), "2028-02-29", "two months, to the end of a short one");
  assert.equal(wagesDue("DIED", "2027-03-26", []), "2027-05-26");
});

test("a calendar too short to answer says so", () => {
  assert.equal(nthWorkingDayAfter(days("2027-03-27", "2027-04-30"), "2027-03-26", 1), "2027-03-29");
  assert.throws(() => nthWorkingDayAfter(days("2027-03-27", "2027-03-29"), "2027-03-26", 2), /not enough days/);
});
