import test from "node:test";
import assert from "node:assert/strict";
import { buildDsaBank, DSA_GEN_TOTAL } from "../../src/lib/bank/dsa";
import { DSA_SECTIONS } from "../../src/lib/engine/dsa";

// dsa-lld-bank AC-2. Built once; deterministic from the default seed.
const bank = buildDsaBank();

// Medium DSA has two blocks of 1,000: the original and strings + graphs (dsa-lld-25).
const blocks: Record<string, number> = { MEDIUM_DSA: 2, HARD_DSA: 1, LLD: 1 };

test("generated bank: 4,000 questions, 1,000 per block, 334/333/333 per variant per block", () => {
  assert.equal(bank.length, 4000);
  assert.equal(DSA_GEN_TOTAL, 4000);
  for (const s of DSA_SECTIONS) {
    const sec = bank.filter((q) => q.section === s.key);
    const k = blocks[s.key];
    assert.equal(sec.length, 1000 * k, s.key);
    assert.deepEqual([1, 2, 3].map((v) => sec.filter((q) => q.variant === v).length), [334 * k, 333 * k, 333 * k], s.key);
  }
});

test("generated bank: strings and graphs in medium DSA for every variant (dsa-lld-25 AC-006)", () => {
  const extra = bank.filter((q) => q.code.startsWith("DSAG-MEDX-"));
  assert.equal(extra.length, 1000);
  for (const topic of ["strings", "graphs"]) for (const v of [1, 2, 3]) assert.ok(extra.some((q) => q.tags.includes(topic) && q.variant === v && q.section === "MEDIUM_DSA"), `${topic} v${v}`);
});

test("generated bank: codes, signatures and stems are unique; codes never clash with the 54 hand-written", () => {
  assert.equal(new Set(bank.map((q) => q.code)).size, 4000);
  assert.equal(new Set(bank.map((q) => q.signature)).size, 4000);
  // Some templates keep one stem and vary only the options (e.g. "which sequence is NOT a BST pre-order"), so a question is stem + options.
  assert.equal(new Set(bank.map((q) => q.stem + JSON.stringify(q.options.map((o) => o.text).sort()))).size, 4000);
  assert.ok(bank.every((q) => q.code.startsWith("DSAG-")));
});

test("generated bank: four options a-d, distinct, one correct answer, explanation present", () => {
  for (const q of bank) {
    assert.deepEqual(q.options.map((o) => o.id), ["a", "b", "c", "d"], q.code);
    assert.equal(new Set(q.options.map((o) => o.text.trim())).size, 4, q.code);
    assert.ok(q.options.some((o) => o.id === q.answer), q.code);
    assert.ok(q.stem.trim() && q.explanation.trim(), q.code);
  }
});

test("generated bank: answer letters 250 each per block", () => {
  for (const s of DSA_SECTIONS) for (const l of "abcd") assert.equal(bank.filter((q) => q.section === s.key && q.answer === l).length, 250 * blocks[s.key], `${s.key} ${l}`);
});

test("generated bank: every family appears in every variant; DSA questions all carry a Python check", () => {
  for (const s of DSA_SECTIONS) {
    const sec = bank.filter((q) => q.section === s.key);
    for (const f of new Set(sec.map((q) => q.family))) for (const v of [1, 2, 3]) assert.ok(sec.some((q) => q.family === f && q.variant === v), `${s.key} ${f} v${v}`);
  }
  assert.ok(bank.filter((q) => q.section !== "LLD").every((q) => q.py && q.py.trim()));
});

test("generated bank: same seed, same bank", () => {
  const again = buildDsaBank();
  assert.deepEqual(again.slice(0, 50).map((q) => [q.code, q.stem, q.answer]), bank.slice(0, 50).map((q) => [q.code, q.stem, q.answer]));
});
