import test from "node:test";
import assert from "node:assert/strict";
import { nextVariant, parseRetestUntil, retestEndsAt, RETEST_RANGE_ERROR } from "../../src/lib/retest";

const now = new Date("2026-12-10T10:00:00Z");

test("parseRetestUntil: future, at most 30 days (retest edge cases)", () => {
  assert.deepEqual(parseRetestUntil("2026-12-11T10:00:00Z", now), { ok: new Date("2026-12-11T10:00:00Z") });
  assert.deepEqual(parseRetestUntil("2027-01-09T10:00:00Z", now), { ok: new Date("2027-01-09T10:00:00Z") });
  for (const bad of ["2026-12-10T09:59:00Z", "2027-01-09T10:01:00Z", "not a date", ""]) assert.deepEqual(parseRetestUntil(bad, now), { error: RETEST_RANGE_ERROR });
});

test("nextVariant cycles 1→2→3→1 (FR-007)", () => {
  assert.deepEqual([1, 2, 3].map(nextVariant), [2, 3, 1]);
});

test("retestEndsAt: the later of the test end and the re-test deadline (FR-004, BR-004)", () => {
  const end = new Date("2026-12-09T00:00:00Z");
  assert.equal(retestEndsAt(end, null), end);
  assert.deepEqual(retestEndsAt(end, new Date("2026-12-12T00:00:00Z")), new Date("2026-12-12T00:00:00Z"));
  assert.deepEqual(retestEndsAt(new Date("2026-12-20T00:00:00Z"), new Date("2026-12-12T00:00:00Z")), new Date("2026-12-20T00:00:00Z"));
});
