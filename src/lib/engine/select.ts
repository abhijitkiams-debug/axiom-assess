import { DSA_POINTS, DSA_SECTION, isDsaSection } from "./dsa";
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
  s?: string; // subjectId, subject items only
  k?: string; // answer-key snapshot, subject items only. Server-side; never sent to the browser.
}

interface PoolQ {
  id: string;
  difficulty: number;
  timesServed: number;
  options: unknown;
  answer?: string;
}

/** Pick questions per difficulty level (exposure-aware, borrowing from adjacent levels, no repeats). */
export function pickFromPool(pool: PoolQ[], perLevel: Record<string, number>): { id: string; options: string[]; answer?: string }[] {
  const byLevel = new Map<number, PoolQ[]>();
  for (const q of pool) byLevel.set(q.difficulty, [...(byLevel.get(q.difficulty) ?? []), q]);
  // exposure-aware ordering: sort by timesServed with random jitter
  for (const [lvl, qs] of byLevel) byLevel.set(lvl, qs.map((q) => ({ q, k: q.timesServed + Math.random() * 3 })).sort((a, b) => a.k - b.k).map((x) => x.q));
  const used = new Set<string>();
  const out: { id: string; options: string[]; answer?: string }[] = [];
  for (const [lvlStr, need] of Object.entries(perLevel)) {
    let remaining = need;
    const lvl = Number(lvlStr);
    for (const tryLvl of [lvl, lvl + 1, lvl - 1, lvl + 2, lvl - 2, lvl + 3, lvl - 3, lvl + 4, lvl - 4]) {
      for (const q of byLevel.get(tryLvl) ?? []) {
        if (remaining <= 0) break;
        if (used.has(q.id)) continue;
        used.add(q.id);
        out.push({ id: q.id, options: (q.options as { id: string }[]).map((o) => o.id), answer: q.answer });
        remaining--;
      }
      if (remaining <= 0) break;
    }
  }
  return out;
}

/** The paper as the candidate sees it. Explicit field list: no answer, key, explanation or subject id. */
export function toClientPaper(
  items: AttemptItem[],
  qs: { id: string; stem: string; figure: unknown; options: unknown; category: string | null }[],
) {
  const byId = new Map(qs.map((q) => [q.id, q]));
  return items.map((it, idx) => {
    const q = byId.get(it.q)!;
    const opts = q.options as { id: string; text?: string; figure?: unknown }[];
    return {
      n: idx + 1,
      id: q.id,
      category: q.category,
      section: isDsaSection(it.s) ? `${DSA_SECTION[it.s].label} · ${DSA_POINTS} points each` : undefined,
      stem: q.stem,
      figure: q.figure,
      options: it.o.map((oid) => opts.find((o) => o.id === oid)).filter(Boolean).map((o) => ({ id: o!.id, text: o!.text, figure: o!.figure })),
    };
  });
}

/** Active subjects with their active-question counts: name, scoring and count only, never question content. */
export async function activeSubjectsForForm(keepIds: string[] = [], tx: Prisma.TransactionClient = prisma) {
  // keepIds: subjects already in the assessment, shown (marked inactive) even if deactivated since.
  const subs = await tx.subject.findMany({ where: { OR: [{ active: true }, { id: { in: keepIds } }] }, orderBy: { name: "asc" }, select: { id: true, name: true, marksCorrect: true, marksWrong: true, passPercent: true, active: true } });
  const counts = await tx.question.groupBy({ by: ["subjectId"], where: { active: true, subjectId: { in: subs.map((s) => s.id) } }, _count: { _all: true } });
  const n = new Map(counts.map((c) => [c.subjectId, c._count._all]));
  return subs.map((s) => ({ ...s, available: n.get(s.id) ?? 0 }));
}

/** Per subject: how many active questions (in an active subject) exist versus requested. Only short subjects are returned. */
export async function subjectShortfall(subjectMix: Record<string, number>, tx: Prisma.TransactionClient = prisma) {
  const out: { subjectId: string; name: string; requested: number; available: number }[] = [];
  for (const [subjectId, requested] of Object.entries(subjectMix)) {
    const s = await tx.subject.findUnique({ where: { id: subjectId }, select: { name: true, active: true } });
    const available = s?.active ? await tx.question.count({ where: { subjectId, active: true } }) : 0;
    if (available < requested) out.push({ subjectId, name: s?.name ?? subjectId, requested, available });
  }
  return out;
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
  subjectMix: Record<string, number> = {},
  tx: Prisma.TransactionClient = prisma,
): Promise<AttemptItem[]> {
  const cats = apportion(questionCount, Object.fromEntries(Object.entries(categoryMix).filter(([c]) => CATEGORIES.includes(c as Category))));
  const chosen: { id: string; options: string[]; s?: string; k?: string }[] = [];
  const iqPicked: typeof chosen = [];
  for (const [cat, n] of Object.entries(cats)) {
    if (!n) continue;
    const pool = await tx.question.findMany({
      where: { category: cat as Category, active: true },
      select: { id: true, difficulty: true, timesServed: true, options: true },
    });
    iqPicked.push(...pickFromPool(pool, apportion(n, difficultyMix)).map(({ id, options }) => ({ id, options })));
  }
  if (iqPicked.length < questionCount) throw new Error(`Question bank too small: needed ${questionCount}, found ${iqPicked.length}`);
  chosen.push(...iqPicked);
  for (const [subjectId, n] of Object.entries(subjectMix)) {
    if (!(n > 0)) continue;
    const pool = await tx.question.findMany({
      where: { subjectId, active: true, subject: { active: true } },
      select: { id: true, difficulty: true, timesServed: true, options: true, answer: true },
    });
    const got = pickFromPool(pool, apportion(n, difficultyMix));
    if (got.length < n) throw new Error(`Question bank too small: subject needed ${n}, found ${got.length}`);
    chosen.push(...got.map((g) => ({ id: g.id, options: g.options, s: subjectId, k: g.answer })));
  }
  return shuffle(chosen).map((c) => ({ q: c.id, o: shuffle(c.options), ...(c.s ? { s: c.s, k: c.k } : {}) }));
}
