/**
 * Psychometric scoring.
 *
 * Ability is estimated with an Expected-A-Posteriori (EAP) estimator under a
 * three-parameter logistic IRT model with a fixed guessing floor (c = 1/options)
 * and discrimination a = 1.2. Item difficulty `b` starts from the authored
 * level (−2 … +2 logits) and is blended with an empirical estimate once an
 * item has enough exposures. EAP is robust for all-correct / all-wrong patterns
 * where maximum likelihood diverges.
 *
 * IQ = 100 + 15·θ (θ on a N(0,1) population scale), clamped to 55–160.
 */

export interface ScoredItem {
  difficulty: number; // 1..5
  timesServed: number;
  timesCorrect: number;
  nOptions: number;
  correct: boolean;
  category: string | null; // null = subject question (not part of the IQ breakdown)
}

const A_DISC = 1.2;

export function itemB(level: number, served: number, correct: number): number {
  const prior = (level - 3) * 1.0;
  if (served < 40) return prior;
  const p = (correct + 1) / (served + 2);
  // invert the 3PL at θ = 0 for a population-centred empirical difficulty
  const c = 0.2;
  const q = Math.min(0.98, Math.max(0.02, (p - c) / (1 - c)));
  const emp = -Math.log(q / (1 - q)) / A_DISC;
  const w = Math.min(0.7, served / 400);
  return (1 - w) * prior + w * Math.max(-3, Math.min(3, emp));
}

function pCorrect(theta: number, b: number, c: number) {
  return c + (1 - c) / (1 + Math.exp(-A_DISC * (theta - b)));
}

export function estimateAbility(items: ScoredItem[]): { theta: number; se: number } {
  const grid: number[] = [];
  for (let t = -4; t <= 4.0001; t += 0.05) grid.push(t);
  const logPost = grid.map((t) => {
    let lp = -0.5 * t * t; // N(0,1) prior
    for (const it of items) {
      const p = pCorrect(t, itemB(it.difficulty, it.timesServed, it.timesCorrect), 1 / Math.max(2, it.nOptions));
      lp += it.correct ? Math.log(p) : Math.log(1 - p);
    }
    return lp;
  });
  const max = Math.max(...logPost);
  const w = logPost.map((l) => Math.exp(l - max));
  const z = w.reduce((a, b) => a + b, 0);
  const theta = grid.reduce((a, t, i) => a + t * w[i], 0) / z;
  const varr = grid.reduce((a, t, i) => a + (t - theta) ** 2 * w[i], 0) / z;
  return { theta, se: Math.sqrt(varr) };
}

export const IQ_MIN = 55, IQ_MAX = 160;
export function thetaToIq(theta: number) {
  return Math.max(IQ_MIN, Math.min(IQ_MAX, Math.round(100 + 15 * theta)));
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26). */
export function normCdf(x: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

export function iqBand(iq: number): { label: string; tone: string } {
  if (iq >= 130) return { label: "Very Superior", tone: "violet" };
  if (iq >= 120) return { label: "Superior", tone: "indigo" };
  if (iq >= 110) return { label: "High Average", tone: "sky" };
  if (iq >= 90) return { label: "Average", tone: "emerald" };
  if (iq >= 80) return { label: "Low Average", tone: "amber" };
  return { label: "Below Average", tone: "rose" };
}

export function categoryBreakdown(items: ScoredItem[]) {
  const out: Record<string, { correct: number; total: number; accuracy: number }> = {};
  for (const it of items) {
    if (!it.category) continue;
    const c = (out[it.category] ??= { correct: 0, total: 0, accuracy: 0 });
    c.total++;
    if (it.correct) c.correct++;
  }
  for (const v of Object.values(out)) v.accuracy = v.total ? v.correct / v.total : 0;
  return out;
}
