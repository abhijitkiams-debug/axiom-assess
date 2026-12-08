import test from "node:test";
import assert from "node:assert/strict";
import { DSA_SECTIONS, DSA_PAPER_SIZE, DSA_POINTS, paperSections, resultSections, variantFromSeq, dsaSubjects, finishDsaScores } from "../../src/lib/engine/dsa";
import { scorePaper } from "../../src/lib/engine/subjects";

test("bank sections keep their order; the paper is 25 × 4 = 100 (dsa-lld-25)", () => {
  assert.deepEqual(DSA_SECTIONS.map((s) => s.key), ["MEDIUM_DSA", "HARD_DSA", "LLD"]);
  assert.equal(DSA_PAPER_SIZE * DSA_POINTS, 100);
});

test("paperSections: DSA first, LLD gets the rest, empty sections dropped", () => {
  assert.deepEqual(paperSections(18), [{ key: "MEDIUM_DSA", n: 18 }, { key: "LLD", n: 7 }]);
  assert.deepEqual(paperSections(25), [{ key: "MEDIUM_DSA", n: 25 }]);
  assert.deepEqual(paperSections(0), [{ key: "LLD", n: 25 }]);
});

test("variantFromSeq: round robin 1,2,3,1,…", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(variantFromSeq), [1, 2, 3, 1, 2, 3, 1, 2, 3, 1]);
});

// A paper split by `dsaCount`; `right` = how many correct per section.
function run(dsaCount: number, right: Record<string, number>, answered = true) {
  const items = paperSections(dsaCount).flatMap((s) => Array.from({ length: s.n }, (_, i) => ({ q: `${s.key}-${i}`, o: ["a", "b", "c", "d"], s: s.key, k: "a" })));
  const answers = Object.fromEntries(items.map((it) => {
    const idx = Number(it.q.split("-").pop());
    return [it.q, { a: answered ? (idx < (right[it.s!] ?? 0) ? "a" : "b") : null }];
  }));
  const qs = items.map((it) => ({ id: it.q, answer: "a", difficulty: 3, timesServed: 0, timesCorrect: 0, options: [], category: null }));
  return finishDsaScores(scorePaper(items, answers, qs, dsaSubjects(items)).subjectScores);
}

test("all 25 correct = 100, sections 4 × count", () => {
  const r = run(18, { MEDIUM_DSA: 18, LLD: 7 });
  assert.deepEqual([r.sections.MEDIUM_DSA.score, r.sections.MEDIUM_DSA.max, r.sections.LLD.score, r.sections.LLD.max, r.total], [72, 72, 28, 28, 100]);
});

test("20 correct = 80; each correct answer is exactly 4 points", () => {
  assert.equal(run(20, { MEDIUM_DSA: 15, LLD: 5 }).total, 80);
  assert.equal(run(20, { MEDIUM_DSA: 1 }).total, 4);
});

test("nothing answered = 0; wrong answers never go below 0", () => {
  assert.equal(run(20, {}, false).total, 0);
  assert.equal(run(20, {}).total, 0);
});

test("an old paper with Hard DSA items scores 4 per correct answer", () => {
  const items = ["MEDIUM_DSA", "HARD_DSA", "LLD"].flatMap((s) => Array.from({ length: 6 }, (_, i) => ({ q: `${s}-${i}`, o: ["a"], s, k: "a" })));
  const qs = items.map((it) => ({ id: it.q, answer: "a", difficulty: 3, timesServed: 0, timesCorrect: 0, options: [], category: null }));
  const r = finishDsaScores(scorePaper(items, Object.fromEntries(items.map((it) => [it.q, { a: "a" }])), qs, dsaSubjects(items)).subjectScores);
  assert.deepEqual([r.sections.HARD_DSA.score, r.total], [24, 72]);
});

test("finishDsaScores caps sections at their max and the total at 100", () => {
  const r = finishDsaScores({ MEDIUM_DSA: { name: "x", correct: 9, wrong: 0, unanswered: 0, score: 99, max: 36, percent: 100, passed: null } });
  assert.equal(r.sections.MEDIUM_DSA.score, 36);
  assert.equal(r.total, 36);
});

test("resultSections: Hard DSA column only when an old result has it", () => {
  const keys = (x: unknown[]) => resultSections(x).map((s) => s.key);
  assert.deepEqual(keys([{ MEDIUM_DSA: {}, LLD: {} }, null, undefined]), ["MEDIUM_DSA", "LLD"]);
  assert.deepEqual(keys([]), ["MEDIUM_DSA", "LLD"]);
  assert.deepEqual(keys([{ MEDIUM_DSA: {} }, { MEDIUM_DSA: {}, HARD_DSA: {}, LLD: {} }]), ["MEDIUM_DSA", "HARD_DSA", "LLD"]);
});
