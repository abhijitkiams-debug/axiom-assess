import test from "node:test";
import assert from "node:assert/strict";
import { DSA_SECTIONS, variantFromSeq, dsaSubjects, finishDsaScores } from "../../src/lib/engine/dsa";
import { scorePaper } from "../../src/lib/engine/subjects";

test("sections: order and points 35/45/20 = 100", () => {
  assert.deepEqual(DSA_SECTIONS.map((s) => [s.key, s.points]), [["MEDIUM_DSA", 35], ["HARD_DSA", 45], ["LLD", 20]]);
});

test("variantFromSeq: round robin 1,2,3,1,…", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(variantFromSeq), [1, 2, 3, 1, 2, 3, 1, 2, 3, 1]);
});

// A paper of n questions per section; `right` = how many correct per section.
function run(n: number, right: Record<string, number>, answered = true) {
  const items = DSA_SECTIONS.flatMap((s) => Array.from({ length: n }, (_, i) => ({ q: `${s.key}-${i}`, o: ["a", "b", "c", "d"], s: s.key, k: "a" })));
  const answers = Object.fromEntries(items.map((it) => {
    const idx = Number(it.q.split("-").pop());
    return [it.q, { a: answered ? (idx < (right[it.s!] ?? 0) ? "a" : "b") : null }];
  }));
  const qs = items.map((it) => ({ id: it.q, answer: "a", difficulty: 3, timesServed: 0, timesCorrect: 0, options: [], category: null }));
  return finishDsaScores(scorePaper(items, answers, qs, dsaSubjects(items)).subjectScores);
}

test("all correct = 35 / 45 / 20 / 100", () => {
  const r = run(6, { MEDIUM_DSA: 6, HARD_DSA: 6, LLD: 6 });
  assert.deepEqual([r.sections.MEDIUM_DSA.score, r.sections.HARD_DSA.score, r.sections.LLD.score, r.total], [35, 45, 20, 100]);
  assert.equal(r.sections.MEDIUM_DSA.max, 35);
});

test("half of Hard DSA only = 0 / 22.5 / 0 / 22.5", () => {
  const r = run(6, { HARD_DSA: 3 });
  assert.deepEqual([r.sections.MEDIUM_DSA.score, r.sections.HARD_DSA.score, r.sections.LLD.score, r.total], [0, 22.5, 0, 22.5]);
});

test("nothing answered = 0; wrong answers never go below 0", () => {
  assert.equal(run(6, {}, false).total, 0);
  assert.equal(run(6, {}).total, 0);
});

test("fewer questions per section keeps the section points", () => {
  const r = run(4, { MEDIUM_DSA: 4, HARD_DSA: 2, LLD: 1 });
  assert.deepEqual([r.sections.MEDIUM_DSA.score, r.sections.HARD_DSA.score, r.sections.LLD.score, r.total], [35, 22.5, 5, 62.5]);
});

test("one correct of six rounds to 2 decimals", () => {
  const r = run(6, { MEDIUM_DSA: 1 });
  assert.equal(r.sections.MEDIUM_DSA.score, 5.83);
});

test("finishDsaScores caps sections and total", () => {
  const r = finishDsaScores({ MEDIUM_DSA: { name: "x", correct: 9, wrong: 0, unanswered: 0, score: 99, max: 35, percent: 100, passed: null } });
  assert.equal(r.sections.MEDIUM_DSA.score, 35);
  assert.equal(r.total, 35);
});
