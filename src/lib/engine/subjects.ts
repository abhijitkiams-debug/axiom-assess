import type { AttemptItem } from "./select";
import { categoryBreakdown, estimateAbility, normCdf, thetaToIq, type ScoredItem } from "./scoring";

export interface SubjectResult {
  correct: number;
  wrong: number;
  unanswered: number;
  score: number;
  max: number;
  percent: number; // 0..100
  passed: boolean | null;
}
export type SubjectScores = Record<string, SubjectResult & { name: string }>;

/** FR-029. `correct: null` = unanswered (counts as neither right nor wrong). */
export function scoreSubject(
  items: { correct: boolean | null }[],
  s: { marksCorrect: number; marksWrong: number; passPercent: number | null },
): SubjectResult {
  const correct = items.filter((i) => i.correct === true).length;
  const wrong = items.filter((i) => i.correct === false).length;
  const max = items.length * s.marksCorrect;
  const score = Math.max(0, correct * s.marksCorrect - wrong * s.marksWrong);
  const percent = max ? (score / max) * 100 : 0;
  return { correct, wrong, unanswered: items.length - correct - wrong, score, max, percent, passed: s.passPercent === null ? null : percent >= s.passPercent };
}

/** Total subject score over total subject max, as a percentage; null when the test has no subjects. */
export function overallSubjectPct(scores: Record<string, { score: number; max: number }> | null | undefined): number | null {
  const v = Object.values(scores ?? {});
  const max = v.reduce((a, x) => a + x.max, 0);
  return max ? (v.reduce((a, x) => a + x.score, 0) / max) * 100 : null;
}

/** FR-031a. A missing side falls back to the other, so IQ-only and subject-only tests need no special case. */
export function combinedScore(iqPct: number | null, subjectPct: number | null, iqWeight: number): number | null {
  const v = iqPct === null ? subjectPct : subjectPct === null ? iqPct : (iqWeight / 100) * iqPct + ((100 - iqWeight) / 100) * subjectPct;
  return v === null ? null : Math.round(v * 10) / 10;
}

/** Ties share a rank; rows must already be sorted best-first. */
export function rankRows<T>(rows: T[], key: (r: T) => number): (T & { rank: number })[] {
  let rank = 0;
  let prev: number | null = null;
  return rows.map((r, i) => {
    const k = key(r);
    if (k !== prev) rank = i + 1;
    prev = k;
    return { ...r, rank };
  });
}

/** Percentile of a rank within a group of n (one decimal); a group of one is 100. */
export const cohortPercentile = (rank: number, n: number) => (n > 1 ? Math.round(((n - rank) / (n - 1)) * 1000) / 10 : 100);

export interface PaperQ {
  id: string;
  answer: string;
  difficulty: number;
  timesServed: number;
  timesCorrect: number;
  options: unknown[];
  category: string | null;
}

export type SubjectRule = { name: string; marksCorrect: number; marksWrong: number; passPercent: number | null };

/** Rules to score with: those saved when the attempt started win over the live row (specs/bugs/subject-marks-live). */
export function subjectRulesFor(saved: Record<string, SubjectRule> | null | undefined, live: ({ id: string } & SubjectRule)[]) {
  return new Map(live.map((s) => [s.id, saved?.[s.id] ?? { name: s.name, marksCorrect: s.marksCorrect, marksWrong: s.marksWrong, passPercent: s.passPercent }] as const));
}

/** Score one paper. IQ items (no `s`) feed IRT against the live key; subject items score against their `k` snapshot (FR-030). */
export function scorePaper(
  items: AttemptItem[],
  answers: Record<string, { a: string | null }>,
  qs: PaperQ[],
  subjects: Map<string, { name: string; marksCorrect: number; marksWrong: number; passPercent: number | null }>,
) {
  const subj = new Map(items.filter((i) => i.s).map((i) => [i.q, i] as const));
  const iqQs = qs.filter((q) => !subj.has(q.id));
  const scored: ScoredItem[] = iqQs.map((q) => ({
    difficulty: q.difficulty,
    timesServed: q.timesServed,
    timesCorrect: q.timesCorrect,
    nOptions: q.options.length,
    correct: answers[q.id]?.a === q.answer,
    category: q.category,
  }));
  const iqCorrectIds = iqQs.filter((q) => answers[q.id]?.a === q.answer).map((q) => q.id);

  const bySubject: Record<string, { correct: boolean | null }[]> = {};
  const subjectCorrectIds: string[] = [];
  for (const it of subj.values()) {
    const a = answers[it.q]?.a ?? null;
    (bySubject[it.s!] ??= []).push({ correct: a === null ? null : a === it.k });
    if (a !== null && a === it.k) subjectCorrectIds.push(it.q);
  }
  const subjectScores: SubjectScores = {};
  for (const [id, list] of Object.entries(bySubject)) {
    const s = subjects.get(id);
    if (s) subjectScores[id] = { name: s.name, ...scoreSubject(list, s) };
  }

  const hasIq = iqQs.length > 0;
  const theta = hasIq ? estimateAbility(scored).theta : null;
  const iq = theta === null ? null : thetaToIq(theta);
  return {
    theta,
    iq,
    normPercentile: iq === null ? null : Math.round(normCdf((iq - 100) / 15) * 1000) / 10,
    iqCorrect: iqCorrectIds.length,
    iqTotal: iqQs.length,
    // Intentional: subject questions' timesCorrect is bumped too (stats only). Subject items never feed IRT.
    correctIds: [...iqCorrectIds, ...subjectCorrectIds],
    categoryScores: categoryBreakdown(scored),
    subjectScores,
  };
}
