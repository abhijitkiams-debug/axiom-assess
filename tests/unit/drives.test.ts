import test from "node:test";
import assert from "node:assert/strict";
import { openRoundTests, progress, rankLeaderboard, collegeComparison, decisionsFor } from "../../src/lib/drives";

const rounds = [
  { id: "r1", order: 1, kind: "TEST" as const, assessmentId: "apt" },
  { id: "r2", order: 2, kind: "TEST" as const, assessmentId: "dsa" },
  { id: "r3", order: 3, kind: "INTERVIEW" as const, assessmentId: null },
];

test("openRoundTests: round 1 by college+role, later rounds only after SHORTLISTED/PASS (hiring-drives AC-2.1)", () => {
  assert.deepEqual(openRoundTests(rounds, true, new Map()), ["apt"]);
  assert.deepEqual(openRoundTests(rounds, true, new Map([["r1", "SHORTLISTED"]])), ["apt", "dsa"]);
  assert.deepEqual(openRoundTests(rounds, true, new Map([["r1", "NOT_SHORTLISTED"]])), ["apt"]);
  assert.deepEqual(openRoundTests(rounds, false, new Map()), []);
  // lost the role later but was shortlisted: still admitted to round 2
  assert.deepEqual(openRoundTests(rounds, false, new Map([["r1", "SHORTLISTED"]])), ["apt", "dsa"]); // history keeps round 1; one attempt per test still applies
  // unsorted input is handled
  assert.deepEqual(openRoundTests([rounds[1], rounds[0]], true, new Map([["r1", "SHORTLISTED"]])), ["apt", "dsa"]);
});

test("progress: furthest round admitted and selected", () => {
  assert.deepEqual(progress(rounds, true, new Map()), { reached: 0, selected: false });
  assert.deepEqual(progress(rounds, true, new Map([["r1", "SHORTLISTED"], ["r2", "SHORTLISTED"]])), { reached: 2, selected: false });
  assert.deepEqual(progress(rounds, true, new Map([["r1", "SHORTLISTED"], ["r2", "SHORTLISTED"], ["r3", "PASS"]])), { reached: 2, selected: true });
  assert.deepEqual(progress(rounds, false, new Map()), { reached: -1, selected: false });
});

test("decisionsFor: tests shortlist, interviews pass/fail (AC-3.1)", () => {
  assert.deepEqual(decisionsFor("TEST"), ["SHORTLISTED", "NOT_SHORTLISTED"]);
  assert.deepEqual(decisionsFor("INTERVIEW"), ["PASS", "FAIL"]);
});

test("rankLeaderboard: selected, then furthest round, then stopped last, then avg percentile, then name (AC-4.1)", () => {
  const base = { college: "X", percentiles: [] as number[] };
  const out = rankLeaderboard([
    { ...base, userId: "a", name: "Asha", reached: 1, selected: false, stopped: false, percentiles: [50] },
    { ...base, userId: "b", name: "Bala", reached: 2, selected: true, stopped: false },
    { ...base, userId: "c", name: "Chitra", reached: 1, selected: false, stopped: false, percentiles: [90] },
    { ...base, userId: "d", name: "Dev", reached: 1, selected: false, stopped: true, percentiles: [99] },
    { ...base, userId: "e", name: "Esha", reached: 0, selected: false, stopped: false, percentiles: [99, 10] },
    { ...base, userId: "f", name: "Farah", reached: 1, selected: false, stopped: false, percentiles: [50] },
  ]);
  assert.deepEqual(out.map((r) => [r.userId, r.rank]), [["b", 1], ["c", 2], ["a", 3], ["f", 3], ["d", 5], ["e", 6]]);
  assert.equal(out.find((r) => r.userId === "e")!.avgPercentile, 54.5);
});

test("collegeComparison: counts per round and average round-1 score (AC-4.2)", () => {
  const rows = collegeComparison([
    { collegeName: "NIT W", inRound1: true, sat1: true, cleared: [true, false], selected: false, r1Score: 70 },
    { collegeName: "NIT W", inRound1: true, sat1: true, cleared: [true, true], selected: true, r1Score: 80 },
    { collegeName: "NIT W", inRound1: true, sat1: false, cleared: [false, false], selected: false },
    { collegeName: "RVU", inRound1: true, sat1: true, cleared: [false, false], selected: false, r1Score: 40 },
  ], 2);
  assert.deepEqual(rows, [
    { college: "NIT W", eligible: 3, sat1: 2, cleared: [2, 1], selected: 1, avgR1: 75 },
    { college: "RVU", eligible: 1, sat1: 1, cleared: [0, 0], selected: 0, avgR1: 40 },
  ]);
});

test("admission is chained: reversing an earlier decision closes later rounds (review finding 1)", () => {
  const r = [
    { id: "r1", order: 1, kind: "TEST" as const, assessmentId: "apt" },
    { id: "r2", order: 2, kind: "INTERVIEW" as const, assessmentId: null },
    { id: "r3", order: 3, kind: "TEST" as const, assessmentId: "dsa" },
  ];
  const mine = new Map<string, "SHORTLISTED" | "NOT_SHORTLISTED" | "PASS" | "FAIL">([["r1", "NOT_SHORTLISTED"], ["r2", "PASS"]]);
  assert.deepEqual(openRoundTests(r, true, mine), ["apt"]);
  assert.deepEqual(progress(r, true, mine), { reached: 0, selected: false });
});
