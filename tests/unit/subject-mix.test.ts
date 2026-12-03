import test from "node:test";
import assert from "node:assert/strict";
import { totalQuestions, questionBreakdown, sameMix, iqCountOk } from "../../src/lib/subjects";

test("totalQuestions adds subject counts; IQ-only unchanged", () => {
  assert.equal(totalQuestions(30, {}), 30);
  assert.equal(totalQuestions(30, null), 30);
  assert.equal(totalQuestions(10, { a: 10, b: 5 }), 25);
  assert.equal(questionBreakdown(30, {}), "30");
  assert.equal(questionBreakdown(10, { a: 10 }), "10 IQ + 10 subject");
});

test("sameMix ignores key order", () => {
  assert.equal(sameMix({ LOGICAL: 2, VERBAL: 1 }, { VERBAL: 1, LOGICAL: 2 }), true);
  assert.equal(sameMix({ a: 1 }, { a: 2 }), false);
  assert.equal(sameMix({}, null), true);
});

test("iqCountOk", () => {
  assert.equal(iqCountOk(0, true), true);
  assert.equal(iqCountOk(0, false), false);
  assert.equal(iqCountOk(-5, true), false);
  assert.equal(iqCountOk(4, true), false);
  assert.equal(iqCountOk(5, false), true);
  assert.equal(iqCountOk(200, false), true);
  assert.equal(iqCountOk(201, true), false);
  assert.equal(iqCountOk(10.5, true), false);
});
