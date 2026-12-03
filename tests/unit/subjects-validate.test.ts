import test from "node:test";
import assert from "node:assert/strict";
import { SubjectInput } from "../../src/lib/subjects";

const ok = { name: "Java", description: "", marksCorrect: 1, marksWrong: 0, passPercent: null };

test("defaults 1 / 0 / no pass mark are accepted", () => {
  assert.equal(SubjectInput.safeParse(ok).success, true);
  assert.equal(SubjectInput.safeParse({ ...ok, marksWrong: 0.25, passPercent: 60 }).success, true);
});
test("marksCorrect 0 is rejected", () => {
  assert.equal(SubjectInput.safeParse({ ...ok, marksCorrect: 0 }).success, false);
});
test("passPercent 120 is rejected", () => {
  assert.equal(SubjectInput.safeParse({ ...ok, passPercent: 120 }).success, false);
});
test("other bounds", () => {
  assert.equal(SubjectInput.safeParse({ ...ok, name: "" }).success, false);
  assert.equal(SubjectInput.safeParse({ ...ok, name: "x".repeat(81) }).success, false);
  assert.equal(SubjectInput.safeParse({ ...ok, description: "x".repeat(501) }).success, false);
  assert.equal(SubjectInput.safeParse({ ...ok, marksCorrect: 101 }).success, false);
  assert.equal(SubjectInput.safeParse({ ...ok, marksWrong: -1 }).success, false);
});
