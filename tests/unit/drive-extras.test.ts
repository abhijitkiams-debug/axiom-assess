import { test } from "node:test";
import assert from "node:assert/strict";
import { filterBoardRows, noteFor, resultChanged, sortComparison, type CmpRow } from "../../src/lib/drives";

const t0 = new Date("2026-12-10T10:00:00Z");
const later = new Date("2026-12-10T12:00:00Z");
const earlier = new Date("2026-12-10T08:00:00Z");

test("result changed: decision on a test round whose current attempt is not the one decided on", () => {
  assert.equal(resultChanged({ decision: "SHORTLISTED", decidedAt: t0, status: "SUBMITTED", submittedAt: earlier }), false);
  assert.equal(resultChanged({ decision: "SHORTLISTED", decidedAt: t0, status: "INVALIDATED", submittedAt: earlier }), true);
  assert.equal(resultChanged({ decision: "SHORTLISTED", decidedAt: t0, status: "SUBMITTED", submittedAt: later }), true); // re-test finished after
  assert.equal(resultChanged({ decision: "SHORTLISTED", decidedAt: t0 }), true); // attempt replaced, no new one yet
  assert.equal(resultChanged({ decision: "NOT_SHORTLISTED", decidedAt: t0 }), false); // no-show
  assert.equal(resultChanged({ decision: "NOT_SHORTLISTED", decidedAt: t0, status: "IN_PROGRESS" }), true); // re-test under way
  assert.equal(resultChanged({ status: "INVALIDATED" }), false); // no decision, nothing to warn about
});

const row = (college: string, eligible: number, selected: number, avgR1: number | null, cleared: number[] = []): CmpRow => ({ college, eligible, sat1: eligible, cleared, selected, avgR1 });

test("comparison sorts by a column: names A-Z, numbers high to low, blanks last", () => {
  const rows = [row("NIT W", 10, 2, 61), row("IIT B", 30, 5, null), row("NIT D", 20, 5, 70)];
  assert.deepEqual(sortComparison(rows, "college").map((r) => r.college), ["IIT B", "NIT D", "NIT W"]);
  assert.deepEqual(sortComparison(rows, "selected").map((r) => r.college), ["IIT B", "NIT D", "NIT W"]);
  assert.deepEqual(sortComparison(rows, "avgR1").map((r) => r.college), ["NIT D", "NIT W", "IIT B"]);
  const two = [row("A", 1, 0, 1, [3, 1]), row("B", 1, 0, 1, [5, 0])];
  assert.deepEqual(sortComparison(two, "cleared1").map((r) => r.college), ["B", "A"]);
  assert.deepEqual(sortComparison(two, "cleared2").map((r) => r.college), ["A", "B"]);
  assert.deepEqual(sortComparison(rows, "bogus").map((r) => r.college), ["IIT B", "NIT D", "NIT W"]);
});

test("leaderboard filter by college, branch, batch (case-insensitive)", () => {
  const rows = [
    { collegeId: "c1", department: "CSE", batch: "2027" },
    { collegeId: "c1", department: "ECE", batch: "2026" },
    { collegeId: "c2", department: "cse", batch: "2027" },
  ];
  assert.equal(filterBoardRows(rows, {}).length, 3);
  assert.equal(filterBoardRows(rows, { dept: "CSE" }).length, 2);
  assert.equal(filterBoardRows(rows, { college: "c1", batch: "2027" }).length, 1);
});

test("interview notes: HR sees them, a College Admin (scoped to a college) never does", () => {
  assert.equal(noteFor("Strong problem solving", undefined), "Strong problem solving");
  assert.equal(noteFor("Strong problem solving", "college1"), undefined);
});
