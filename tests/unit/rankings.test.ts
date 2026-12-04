import test from "node:test";
import assert from "node:assert/strict";
import { cohortPercentile, rankRows } from "../../src/lib/engine/subjects";

test("rankRows: ties share a rank, next rank skips", () => {
  const rows = [{ k: 90 }, { k: 80 }, { k: 80 }, { k: 70 }];
  assert.deepEqual(rankRows(rows, (r) => r.k).map((r) => r.rank), [1, 2, 2, 4]);
});

test("rankRows: empty", () => {
  assert.deepEqual(rankRows([], () => 0), []);
});

// AC-009: ranks and percentiles inside a filtered group, as rankings() computes them.
const groupRanks = (keys: number[]) => rankRows(keys.map((k) => ({ k })), (r) => r.k).map((r) => ({ rank: r.rank, pct: cohortPercentile(r.rank, keys.length) }));

test("cohortPercentile: a filtered group ranks 1..n with percentiles 100..0", () => {
  assert.deepEqual(groupRanks([9, 7, 5, 3, 1]), [
    { rank: 1, pct: 100 }, { rank: 2, pct: 75 }, { rank: 3, pct: 50 }, { rank: 4, pct: 25 }, { rank: 5, pct: 0 },
  ]);
});

test("cohortPercentile: ties share rank and percentile", () => {
  assert.deepEqual(groupRanks([9, 7, 7, 1]), [
    { rank: 1, pct: 100 }, { rank: 2, pct: 66.7 }, { rank: 2, pct: 66.7 }, { rank: 4, pct: 0 },
  ]);
});

test("cohortPercentile: a group of one is rank 1, percentile 100", () => {
  assert.deepEqual(groupRanks([42]), [{ rank: 1, pct: 100 }]);
});
