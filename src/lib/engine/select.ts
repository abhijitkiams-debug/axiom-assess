import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { CATEGORIES, type Category } from "../bank/types";

/** Largest-remainder apportionment of `total` across weighted keys. */
export function apportion<K extends string>(total: number, weights: Partial<Record<K, number>>): Record<K, number> {
  const entries = Object.entries(weights).filter(([, w]) => (w as number) > 0) as [K, number][];
  const sum = entries.reduce((a, [, w]) => a + w, 0) || 1;
  const raw = entries.map(([k, w]) => ({ k, exact: (total * w) / sum }));
  const out = Object.fromEntries(raw.map((x) => [x.k, Math.floor(x.exact)])) as Record<K, number>;
  let left = total - raw.reduce((a, x) => a + Math.floor(x.exact), 0);
  raw.sort((a, b) => (b.exact % 1) - (a.exact % 1));
  for (const x of raw) {
    if (left <= 0) break;
    out[x.k]++;
    left--;
  }
  return out;
}

function shuffle<T>(a: T[]): T[] {
  const arr = a.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface AttemptItem {
  q: string; // question id
  o: string[]; // option ids in display order
}

/**
 * Assemble a unique, stratified paper for one candidate:
 *  1. split questionCount across categories by the category mix,
 *  2. split each category's share across difficulty levels by the difficulty mix,
 *  3. within each cell prefer the least-exposed items (exposure control) with randomness,
 *  4. borrow from adjacent difficulty levels if a cell runs short,
 *  5. shuffle question order and each question's option order.
 */
export async function assemblePaper(
  questionCount: number,
  categoryMix: Record<string, number>,
  difficultyMix: Record<string, number>,
  tx: Prisma.TransactionClient = prisma,
): Promise<AttemptItem[]> {
  const cats = apportion(questionCount, Object.fromEntries(Object.entries(categoryMix).filter(([c]) => CATEGORIES.includes(c as Category))));
  const chosen: { id: string; options: string[] }[] = [];
  for (const [cat, n] of Object.entries(cats)) {
    if (!n) continue;
    const perLevel = apportion(n, difficultyMix);
    const pool = await tx.question.findMany({
      where: { category: cat as Category, active: true },
      select: { id: true, difficulty: true, timesServed: true, options: true },
    });
    const byLevel = new Map<number, typeof pool>();
    for (const q of pool) byLevel.set(q.difficulty, [...(byLevel.get(q.difficulty) ?? []), q]);
    // exposure-aware ordering: sort by timesServed with random jitter
    for (const [lvl, qs] of byLevel) byLevel.set(lvl, qs.map((q) => ({ q, k: q.timesServed + Math.random() * 3 })).sort((a, b) => a.k - b.k).map((x) => x.q));
    const used = new Set<string>();
    for (const [lvlStr, need] of Object.entries(perLevel)) {
      let remaining = need as number;
      const lvl = Number(lvlStr);
      for (const tryLvl of [lvl, lvl + 1, lvl - 1, lvl + 2, lvl - 2, lvl + 3, lvl - 3, lvl + 4, lvl - 4]) {
        const qs = byLevel.get(tryLvl) ?? [];
        for (const q of qs) {
          if (remaining <= 0) break;
          if (used.has(q.id)) continue;
          used.add(q.id);
          chosen.push({ id: q.id, options: (q.options as { id: string }[]).map((o) => o.id) });
          remaining--;
        }
        if (remaining <= 0) break;
      }
    }
  }
  if (chosen.length < questionCount) throw new Error(`Question bank too small: needed ${questionCount}, found ${chosen.length}`);
  return shuffle(chosen).map((c) => ({ q: c.id, o: shuffle(c.options) }));
}
