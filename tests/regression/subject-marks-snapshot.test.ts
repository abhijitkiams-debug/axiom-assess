// Regression for specs/bugs/subject-marks-live: subject marks were read at submit, so a mid-test edit split the cohort.
import { test } from "node:test";
import assert from "node:assert/strict";
import { subjectRulesFor } from "../../src/lib/engine/subjects";

const live = [{ id: "s1", name: "Aptitude", marksCorrect: 4, marksWrong: 1, passPercent: 60 }];

test("an attempt with saved rules is scored on them, not on a later edit", () => {
  const saved = { s1: { name: "Aptitude", marksCorrect: 1, marksWrong: 0, passPercent: null } };
  assert.deepEqual(subjectRulesFor(saved, live).get("s1"), saved.s1);
});

test("an attempt started before the change (no saved rules) uses the live row", () => {
  assert.equal(subjectRulesFor(null, live).get("s1")?.marksCorrect, 4);
});

test("a subject missing from the saved rules falls back to live", () => {
  assert.equal(subjectRulesFor({}, live).get("s1")?.marksWrong, 1);
});
