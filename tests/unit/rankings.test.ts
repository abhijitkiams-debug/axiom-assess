import test from "node:test";
import assert from "node:assert/strict";
import { rankRows } from "../../src/lib/engine/subjects";

test("rankRows: ties share a rank, next rank skips", () => {
  const rows = [{ k: 90 }, { k: 80 }, { k: 80 }, { k: 70 }];
  assert.deepEqual(rankRows(rows, (r) => r.k).map((r) => r.rank), [1, 2, 2, 4]);
});

test("rankRows: empty", () => {
  assert.deepEqual(rankRows([], () => 0), []);
});
