import test from "node:test";
import assert from "node:assert/strict";
import { scoreSubject, combinedScore, scorePaper, overallSubjectPct, type PaperQ } from "../../src/lib/engine/subjects";

const J = { marksCorrect: 1, marksWrong: 0.25, passPercent: 60 };
const rep = (n: number, correct: boolean | null) => Array.from({ length: n }, () => ({ correct }));

test("14 right / 4 wrong / 2 blank at 1/0.25 -> 13 of 20, 65%, pass at 60", () => {
  const r = scoreSubject([...rep(14, true), ...rep(4, false), ...rep(2, null)], J);
  assert.deepEqual(r, { correct: 14, wrong: 4, unanswered: 2, score: 13, max: 20, percent: 65, passed: true });
});

test("all wrong with negative marking floors at 0; no pass mark -> passed null", () => {
  const r = scoreSubject(rep(10, false), { marksCorrect: 1, marksWrong: 0.25, passPercent: null });
  assert.equal(r.score, 0);
  assert.equal(r.percent, 0);
  assert.equal(r.passed, null);
});

test("combinedScore", () => {
  assert.equal(combinedScore(80, 50, 40), 62);
  assert.equal(combinedScore(80, null, 40), 80); // IQ-only
  assert.equal(combinedScore(null, 50, 40), 50); // subject-only
  assert.equal(combinedScore(null, null, 40), null);
  assert.equal(combinedScore(null, (2 / 3) * 100, 40), 66.7); // rounded in every branch
  assert.equal(combinedScore(66.66666, null, 40), 66.7);
  assert.equal(overallSubjectPct({ a: { score: 13, max: 20 }, b: { score: 5, max: 10 } }), 60);
  assert.equal(overallSubjectPct({}), null);
});

const opts = ["a", "b", "c", "d"];
const iqQs: PaperQ[] = Array.from({ length: 6 }, (_, i) => ({ id: `i${i}`, answer: "a", difficulty: (i % 5) + 1, timesServed: 0, timesCorrect: 0, options: opts, category: "LOGICAL" }));
const subQs: PaperQ[] = Array.from({ length: 4 }, (_, i) => ({ id: `j${i}`, answer: "zzz", difficulty: 2, timesServed: 0, timesCorrect: 0, options: opts, category: null }));
const iqItems = iqQs.map((q) => ({ q: q.id, o: opts }));
const subItems = subQs.map((q) => ({ q: q.id, o: opts, s: "java", k: "c" }));
const subjects = new Map([["java", { name: "Java", ...J }]]);
const iqAnswers = { i0: { a: "a" }, i1: { a: "a" }, i2: { a: "b" }, i3: { a: "a" }, i4: { a: null } };
const subAnswers = { j0: { a: "c" }, j1: { a: "c" }, j2: { a: "a" } };

test("AC-009: IQ from a mixed paper equals IQ from the same IQ answers alone", () => {
  const alone = scorePaper(iqItems, iqAnswers, iqQs, subjects);
  const mixed = scorePaper([...iqItems, ...subItems], { ...iqAnswers, ...subAnswers }, [...iqQs, ...subQs], subjects);
  assert.ok(alone.iq !== null);
  assert.equal(mixed.iq, alone.iq);
  assert.equal(mixed.theta, alone.theta);
  assert.equal(mixed.iqCorrect, alone.iqCorrect);
  assert.equal(mixed.iqTotal, 6);
  assert.deepEqual(mixed.subjectScores.java, { name: "Java", correct: 2, wrong: 1, unanswered: 1, score: 1.75, max: 4, percent: 43.75, passed: false });
});

test("subject-only paper has no IQ, ability or percentile", () => {
  const r = scorePaper(subItems, subAnswers, subQs, subjects);
  assert.equal(r.iq, null);
  assert.equal(r.theta, null);
  assert.equal(r.normPercentile, null);
  assert.equal(r.iqTotal, 0);
  assert.deepEqual(r.categoryScores, {});
});
