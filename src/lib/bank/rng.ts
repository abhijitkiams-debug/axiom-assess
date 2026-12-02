/** Deterministic PRNG (mulberry32) so the bank is reproducible from a seed. */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  bool(p = 0.5): boolean {
    return this.next() < p;
  }
  shuffle<T>(arr: readonly T[]): T[] {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  sample<T>(arr: readonly T[], k: number): T[] {
    return this.shuffle(arr).slice(0, k);
  }
}

export const OPTION_IDS = ["a", "b", "c", "d", "e"] as const;

/**
 * Builds a shuffled option list from the correct value and distractors.
 * Throws if values are not pairwise distinct (generators retry on throw).
 */
export function buildOptions<T>(
  rng: Rng,
  correct: T,
  distractors: T[],
  toOption: (v: T) => { text?: string; figure?: import("./types").Figure },
  key: (v: T) => string = (v) => JSON.stringify(v),
  total = 5,
): { options: import("./types").QOption[]; answer: string } {
  const seen = new Set<string>([key(correct)]);
  const uniq: T[] = [];
  for (const d of distractors) {
    const k = key(d);
    if (!seen.has(k)) {
      seen.add(k);
      uniq.push(d);
    }
    if (uniq.length === total - 1) break;
  }
  if (uniq.length < total - 1) throw new Error("not enough distinct distractors");
  const all = rng.shuffle([correct, ...uniq]);
  const options = all.map((v, i) => ({ id: OPTION_IDS[i], ...toOption(v) }));
  const answer = OPTION_IDS[all.findIndex((v) => key(v) === key(correct))];
  return { options, answer };
}

export function numberDistractors(rng: Rng, correct: number, hints: number[]): number[] {
  const out = hints.filter((h) => Number.isFinite(h) && h !== correct && Number.isInteger(h));
  const spread = Math.max(2, Math.round(Math.abs(correct) * 0.08));
  let guard = 0;
  while (out.length < 8 && guard++ < 100) {
    const d = correct + rng.pick([-1, 1]) * rng.int(1, spread);
    if (d !== correct && !out.includes(d)) out.push(d);
  }
  return out;
}
