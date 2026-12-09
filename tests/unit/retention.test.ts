import test from "node:test";
import assert from "node:assert/strict";
import { RETENTION_DAYS, parseRetentionDays, purgeCutoff, confirmMatches } from "../../src/lib/retention";

test("parseRetentionDays: off and the listed choices only", () => {
  assert.equal(parseRetentionDays("off"), null);
  assert.equal(parseRetentionDays(""), null);
  for (const d of RETENTION_DAYS) assert.equal(parseRetentionDays(String(d)), d);
  for (const bad of ["0", "-5", "3", "abc", "30.5", "99999"]) assert.equal(parseRetentionDays(bad), undefined);
});

test("purgeCutoff: N days before now", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  assert.equal(purgeCutoff(30, now).toISOString(), "2026-11-05T12:00:00.000Z");
});

test("confirmMatches: exact text after trimming, case-sensitive", () => {
  assert.equal(confirmMatches(" Campus Drive 2026 ", "Campus Drive 2026"), true);
  assert.equal(confirmMatches("campus drive 2026", "Campus Drive 2026"), false);
  assert.equal(confirmMatches("", ""), false);
});

test("bulk delete confirm: DELETE <count>, exact (bulk-student-delete FR-003)", async () => {
  const { bulkDeleteWord, confirmMatches } = await import("../../src/lib/retention");
  assert.equal(bulkDeleteWord(73), "DELETE 73");
  assert.ok(confirmMatches(" DELETE 73 ", bulkDeleteWord(73)));
  assert.ok(!confirmMatches("DELETE 72", bulkDeleteWord(73)));
  assert.ok(!confirmMatches("delete 73", bulkDeleteWord(73)));
  assert.ok(!confirmMatches("", bulkDeleteWord(73)));
});
