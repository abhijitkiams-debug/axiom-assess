// DSA + LLD rules (specs/features/dsa-lld). Pure: no db.
import type { AttemptItem } from "./select";
import type { SubjectScores } from "./subjects";

export const DSA_VARIANTS = [1, 2, 3] as const;
/** The bank's sections. Papers draw only Medium DSA and LLD (dsa-lld-25); Hard DSA stays for old results. */
export const DSA_SECTIONS = [
  { key: "MEDIUM_DSA", label: "Medium DSA" },
  { key: "HARD_DSA", label: "Hard DSA" },
  { key: "LLD", label: "Low-Level Design" },
] as const;
export type DsaSectionKey = (typeof DSA_SECTIONS)[number]["key"];
export const DSA_SECTION = Object.fromEntries(DSA_SECTIONS.map((s) => [s.key, s])) as Record<DsaSectionKey, (typeof DSA_SECTIONS)[number]>;
export const isDsaSection = (k: unknown): k is DsaSectionKey => typeof k === "string" && k in DSA_SECTION;

export const DSA_PAPER_SIZE = 25;
export const DSA_POINTS = 4;

/** A paper's sections: `dsaCount` medium DSA first, then LLD for the rest; empty sections dropped. */
export const paperSections = (dsaCount: number) =>
  ([{ key: "MEDIUM_DSA", n: dsaCount }, { key: "LLD", n: DSA_PAPER_SIZE - dsaCount }] as { key: DsaSectionKey; n: number }[]).filter((s) => s.n > 0);

/** Result columns: Medium DSA and LLD, plus Hard DSA only when an old result in `scores` has it. */
export const resultSections = (scores: unknown[]) =>
  DSA_SECTIONS.filter((s) => s.key !== "HARD_DSA" || scores.some((x) => !!x && typeof x === "object" && "HARD_DSA" in x));

/** Round robin from a 1-based database sequence value. */
export const variantFromSeq = (n: number) => ((n - 1) % DSA_VARIANTS.length) + 1;

/**
 * Runs `create` until it succeeds once. Postgres' CREATE ... IF NOT EXISTS can still fail with
 * 23505 / 42P07 when two sessions race; that means it exists, so it counts as success (dsa-variant-seq-race).
 */
export function sequenceCreator(create: () => Promise<unknown>) {
  let ready = false;
  return async () => {
    if (ready) return;
    try {
      await create();
    } catch (e) {
      const pg = (e as { meta?: { code?: unknown } }).meta?.code;
      if (pg !== "23505" && pg !== "42P07") throw e;
    }
    ready = true;
  };
}

/** Each section scored like a subject: 4 points per correct answer, no negative marking. */
export function dsaSubjects(items: AttemptItem[]) {
  const counts: Record<string, number> = {};
  for (const it of items) if (isDsaSection(it.s)) counts[it.s] = (counts[it.s] ?? 0) + 1;
  return new Map(
    Object.keys(counts).map((k) => [k, { name: DSA_SECTION[k as DsaSectionKey].label, marksCorrect: DSA_POINTS, marksWrong: 0, passPercent: null }] as const),
  );
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Rounds to 2 decimals and caps each section at its max and the total at 100. */
export function finishDsaScores(s: SubjectScores) {
  const sections: SubjectScores = {};
  for (const [k, v] of Object.entries(s)) {
    const max = r2(v.max);
    const score = r2(Math.min(Math.max(0, v.score), max));
    sections[k] = { ...v, max, score, percent: max ? r2((score / max) * 100) : 0 };
  }
  const total = r2(Math.min(100, Object.values(sections).reduce((a, x) => a + x.score, 0)));
  return { sections, total };
}
