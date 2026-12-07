import test from "node:test";
import assert from "node:assert/strict";
import { DSA_LLD_QUESTIONS as Q } from "../../src/lib/bank/dsa-lld-questions";
import { DSA_SECTIONS, DSA_VARIANTS } from "../../src/lib/engine/dsa";

test("bank: 54 questions, 6 in every variant x section pool (AC-4)", () => {
  assert.equal(Q.length, 54);
  for (const v of DSA_VARIANTS) for (const s of DSA_SECTIONS) assert.equal(Q.filter((q) => q.variant === v && q.section === s.key).length, 6, `Test ${v} ${s.key}`);
});

test("bank: codes unique; four options a-d; answer is one of them", () => {
  assert.equal(new Set(Q.map((q) => q.code)).size, Q.length);
  for (const q of Q) {
    assert.deepEqual(q.options.map((o) => o.id), ["a", "b", "c", "d"], q.code);
    assert.equal(new Set(q.options.map((o) => o.text)).size, 4, q.code);
    assert.ok(q.options.some((o) => o.id === q.answer), q.code);
    assert.ok(q.stem.trim() && q.explanation.trim(), q.code);
  }
});
