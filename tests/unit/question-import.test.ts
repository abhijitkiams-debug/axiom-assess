import test from "node:test";
import assert from "node:assert/strict";
import { validateQuestionRows } from "../../src/lib/question-import";

const base = { question: "What is 2+2?", "option a": "3", "option b": "4", "option c": "", "option d": "", "option e": "", "correct answer": "B", difficulty: "", explanation: "" };
const r = (cells: Partial<typeof base>, row = 2) => ({ row, cells: { ...base, ...cells } as Record<string, string> });
const run = (rows: ReturnType<typeof r>[], stems: string[] = []) => validateQuestionRows(rows, new Set(stems));

test("valid row: blank difficulty becomes null, options keep letters", () => {
  const { valid, rejected } = run([r({})]);
  assert.equal(rejected.length, 0);
  assert.deepEqual(valid[0].options, [{ id: "A", text: "3" }, { id: "B", text: "4" }]);
  assert.equal(valid[0].answer, "B");
  assert.equal(valid[0].difficulty, null);
});
test("difficulty given is kept; 7, 0 and 2.5 are rejected", () => {
  assert.equal(run([r({ difficulty: "4" })]).valid[0].difficulty, 4);
  for (const d of ["7", "0", "2.5", "abc"]) assert.equal(run([r({ difficulty: d })]).rejected.length, 1, d);
});
test("gap in options (A,B,D) is rejected", () => {
  assert.match(run([r({ "option d": "5" })]).rejected[0].reason, /gap|from A/i);
});
test("fewer than 2 options is rejected", () => {
  assert.equal(run([r({ "option b": "", "correct answer": "A" })]).rejected.length, 1);
});
test("answer E with empty E is rejected; bad letter rejected; lowercase accepted", () => {
  assert.equal(run([r({ "correct answer": "E" })]).rejected.length, 1);
  assert.equal(run([r({ "correct answer": "F" })]).rejected.length, 1);
  assert.equal(run([r({ "correct answer": "b" })]).valid.length, 1);
});
test("duplicate options are rejected (case/space-insensitive)", () => {
  assert.equal(run([r({ "option b": " 3 " })]).rejected.length, 1);
});
test("duplicate stem vs DB and within file is skipped", () => {
  const out = run([r({ question: "  what IS   2+2? " }), r({ question: "Other" }, 3), r({ question: "other" }, 4)], ["What is 2+2?"]);
  assert.deepEqual(out.valid.map((q) => q.row), [3]);
  assert.deepEqual(out.rejected.map((x) => x.row), [2, 4]);
});
test("empty question and over-long fields are rejected", () => {
  assert.equal(run([r({ question: "" })]).rejected.length, 1);
  assert.equal(run([r({ question: "x".repeat(2001) })]).rejected.length, 1);
  assert.equal(run([r({ "option a": "x".repeat(501) })]).rejected.length, 1);
});
