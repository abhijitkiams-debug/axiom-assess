import test from "node:test";
import assert from "node:assert/strict";
import { balancedLetters, buildSection, slotFamily, slotVariant } from "../../src/lib/bank/dsa/build";
import { Rng } from "../../src/lib/bank/rng";
import type { DsaFamily } from "../../src/lib/bank/dsa/types";

// Stub families: unique per call until `cap`, then only repeats.
const fam = (id: string, cap = 1e9): DsaFamily => {
  let n = 0;
  return { id, make: () => { const k = Math.min(n++, cap); return { stem: `${id} ${k}`, correct: `ok${k}`, distractors: ["x", "y", "z"], explanation: "because", tags: ["dsa"], signature: `${id}:${k}` }; } };
};

test("slots: variants cycle 1,2,3; each family takes three slots in a row", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(slotVariant), [1, 2, 3, 1, 2, 3]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((i) => slotFamily(i, 2)), [0, 0, 0, 1, 1, 1, 0]);
});

test("letters: 1000 split 250 each", () => {
  const l = balancedLetters(new Rng(1), 1000);
  for (const c of "abcd") assert.equal(l.filter((x) => x === c).length, 250);
});

test("section: 1000 questions, 334/333/333 per variant, every family in every variant, answer text at the answer letter", () => {
  const out = buildSection([fam("a"), fam("b"), fam("c"), fam("d")], 7);
  assert.equal(out.length, 1000);
  assert.deepEqual([1, 2, 3].map((v) => out.filter((q) => q.variant === v).length), [334, 333, 333]);
  for (const f of "abcd") for (const v of [1, 2, 3]) assert.ok(out.some((q) => q.family === f && q.variant === v), `${f} in ${v}`);
  for (const q of out) {
    assert.deepEqual(q.options.map((o) => o.id), ["a", "b", "c", "d"]);
    assert.equal(q.options.find((o) => o.id === q.answer)!.text, q.correct);
  }
  assert.equal(new Set(out.map((q) => q.signature)).size, 1000);
});

test("section: a family that runs out of unique questions fails loudly", () => {
  assert.throws(() => buildSection([fam("a"), fam("b", 5)], 1, 100), /ran out of unique questions/);
});

test("section: drafts with duplicate options are skipped", () => {
  let n = 0;
  const bad: DsaFamily = { id: "bad", make: () => ({ stem: `s${n}`, correct: n % 2 ? "x" : `ok${n}`, distractors: ["x", "y", "z"], explanation: "e", tags: [], signature: `bad:${n++}` }) };
  const out = buildSection([bad], 3, 20);
  assert.ok(out.every((q) => q.correct !== "x"));
});
