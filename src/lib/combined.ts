/** combined-ranking: one list across several tests, ranked by each student's percentile in their own test. Pure. */
export const MAX_TESTS = 50;

/** `?tests=a,b` or `?tests=a&tests=b` -> unique ids, at most MAX_TESTS. */
export function parseTestIds(v: string | string[] | undefined): string[] {
  const all = (Array.isArray(v) ? v : v ? [v] : []).flatMap((s) => s.split(",")).map((s) => s.trim()).filter((s) => s && s.length <= 64);
  return [...new Set(all)].slice(0, MAX_TESTS);
}

type Row = { userId: string; name: string; percentile: number; score: number | null };
const better = (a: Row, b: Row) => b.percentile - a.percentile || (b.score ?? -Infinity) - (a.score ?? -Infinity) || a.name.localeCompare(b.name);

/** Keeps each student's best row, orders by percentile, score, name; equal percentile and score share a rank. */
export function combineRows<T extends Row>(rows: T[]): (T & { rank: number })[] {
  const best = new Map<string, T>();
  for (const r of rows) { const b = best.get(r.userId); if (!b || better(r, b) < 0) best.set(r.userId, r); }
  const sorted = [...best.values()].sort(better);
  let rank = 0;
  return sorted.map((r, i) => {
    const p = sorted[i - 1];
    if (!p || p.percentile !== r.percentile || p.score !== r.score) rank = i + 1;
    return { ...r, rank };
  });
}
