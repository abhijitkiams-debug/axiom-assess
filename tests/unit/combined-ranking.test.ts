import { test } from "node:test";
import assert from "node:assert/strict";
import { combineRows, parseTestIds } from "../../src/lib/combined";

const r = (userId: string, name: string, percentile: number, score: number | null, testId = "t1") => ({ userId, name, percentile, score, testId });

test("orders by percentile, then score, then name; ties share a rank", () => {
  const out = combineRows([r("a", "Asha", 80, 60), r("b", "Bala", 95, 50), r("c", "Chen", 80, 70), r("d", "Dev", 80, 70), r("e", "Ezra", 10, null)]);
  assert.deepEqual(out.map((x) => [x.userId, x.rank]), [["b", 1], ["c", 2], ["d", 2], ["a", 4], ["e", 5]]);
});

test("a student in two tests appears once, with the better percentile", () => {
  const out = combineRows([r("a", "Asha", 40, 90, "t1"), r("a", "Asha", 85, 55, "t2"), r("b", "Bala", 60, 70, "t1")]);
  assert.deepEqual(out.map((x) => [x.userId, x.testId, x.rank]), [["a", "t2", 1], ["b", "t1", 2]]);
});

test("null score sorts after any score at the same percentile", () => {
  const out = combineRows([r("a", "Asha", 50, null), r("b", "Bala", 50, 0)]);
  assert.deepEqual(out.map((x) => x.userId), ["b", "a"]);
});

test("test ids: commas or repeats, de-duplicated, capped at 50", () => {
  assert.deepEqual(parseTestIds("a,b, a"), ["a", "b"]);
  assert.deepEqual(parseTestIds(["a", "b,c"]), ["a", "b", "c"]);
  assert.deepEqual(parseTestIds(undefined), []);
  assert.equal(parseTestIds(Array.from({ length: 60 }, (_, i) => `t${i}`).join(",")).length, 50);
});
