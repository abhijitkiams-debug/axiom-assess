// hiring-plan task 2: when the plan is sure, and the one score it and HR both go by (D3, FR-A5, AC-1, AC-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { rangeOf, scoreOf } from "../../src/lib/engine/subjects";
import { held, interviewSays, verdict, willHappen, type Sat } from "../../src/lib/plan/rules";

const sat = (x: Partial<Sat> = {}): Sat => ({ status: "SUBMITTED", score: 72, warnings: [], purged: false, ...x });
const says = (x: Partial<Sat>, mark = 60) => verdict(sat(x), mark);

test("at the mark moves on, a tenth below doesn't", () => {
  assert.deepEqual([says({ score: 60 }), says({ score: 59.9 }), says({ score: 60.1 }), says({ score: 0 }, 0)], ["move", "below", "move", "move"]);
  assert.equal(says({ score: null }), "unfinished", "a finished test without a score is for HR to look at");
});

test("time that ran out counts as finished; anything else that ended doesn't", () => {
  assert.equal(says({ status: "AUTO_SUBMITTED" }), "move");
  for (const status of ["IN_PROGRESS", "TERMINATED", "INVALIDATED"]) assert.equal(says({ status }), "unfinished", status);
  assert.equal(verdict(null, 60), "unfinished", "nothing taken yet, or a re-test they may still take: allowing one sets the old result aside");
});

test("a warning stops the move until someone looked and dismissed it", () => {
  assert.equal(says({ warnings: ["PENDING"] }), "warning");
  assert.equal(says({ warnings: ["CONFIRMED"] }), "warning");
  assert.equal(says({ warnings: ["DISMISSED", "DISMISSED"] }), "move");
  assert.equal(says({ warnings: ["DISMISSED", "PENDING"] }), "warning");
  assert.equal(says({ purged: true }), "warning", "what was seen is deleted, so nobody can say");
  assert.equal(says({ score: 10, warnings: ["PENDING"] }), "below", "below the mark is said first: a warning changes nothing for them");
});

test("held: whoever the plan moved and wouldn't move now; deleted recordings hold nobody", () => {
  assert.equal(held(sat(), 60), false);
  assert.equal(held(sat({ score: 50 }), 60), true);
  assert.equal(held(sat({ warnings: ["CONFIRMED"] }), 60), true);
  assert.equal(held(sat({ status: "INVALIDATED" }), 60), true);
  assert.equal(held(null, 60), true);
  assert.equal(held(sat({ purged: true }), 60), false, "recordings are deleted for everyone after a while");
});

test("an interview moves on only for Hire with every rating 3 or more", () => {
  const s = (recommendation: "HIRE" | "HOLD" | "NO_HIRE", ...r: number[]) => interviewSays({ recommendation, ratings: Object.fromEntries(r.map((n, i) => [`c${i}`, n])) });
  assert.deepEqual([s("HIRE", 3, 5), s("HIRE", 5, 2), s("HOLD", 5, 5), s("NO_HIRE", 5, 5), s("HIRE"), interviewSays(null)], ["move", "ask", "ask", "ask", "ask", "none"]);
});

test("one score: the total for coding tests, the mix for tests with subjects, the IQ number for reasoning", () => {
  const at = { iq: 110, normPercentile: 75, combinedScore: 41, subjectScores: { s: { score: 5, max: 10 } } };
  assert.equal(scoreOf(at, { kind: "DSA_LLD", subjectMix: {}, iqWeight: 50 }), 41);
  assert.equal(scoreOf(at, { kind: "APTITUDE", subjectMix: { s: 5 }, iqWeight: 50 }), 62.5);
  assert.equal(scoreOf(at, { kind: "APTITUDE", subjectMix: { s: 5 }, iqWeight: 0 }), 50, "by the weight set now, as on the results page");
  assert.equal(scoreOf({ ...at, subjectScores: null }, { kind: "APTITUDE", subjectMix: {}, iqWeight: 50 }), 110);
  assert.equal(scoreOf({ iq: null, normPercentile: null, combinedScore: null, subjectScores: null }, { kind: "APTITUDE", subjectMix: {}, iqWeight: 50 }), null);
});

test("what a mark can be depends on the test", () => {
  assert.deepEqual([rangeOf({ kind: "APTITUDE", subjectMix: {} }), rangeOf({ kind: "APTITUDE", subjectMix: { s: 5 } }), rangeOf({ kind: "DSA_LLD", subjectMix: {} })], [{ iq: true, min: 55, max: 160 }, { iq: false, min: 0, max: 100 }, { iq: false, min: 0, max: 100 }]);
});

test("each round says in a sentence what will happen", () => {
  const t = { kind: "TEST" as const, mark: 60, moves: "PLAN" as const };
  assert.equal(willHappen(t, false), "At 60 or more, people go to the next round by themselves.");
  assert.equal(willHappen(t, false, true), "Whoever applies enters this round by themselves. At 60 or more, people go to the next round by themselves.");
  assert.equal(willHappen(t, true), "At 60 or more, people are selected by themselves.");
  assert.equal(willHappen({ ...t, moves: null }, false), "HR decides who goes on.");
  assert.equal(willHappen({ kind: "INTERVIEW", mark: null, moves: "PLAN" }, false), "If the interviewer says Hire and no rating is under 3, people go to the next round by themselves.");
});
