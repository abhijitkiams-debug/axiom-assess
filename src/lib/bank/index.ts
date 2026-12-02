import { Rng } from "./rng";
import { CATEGORIES, type Category, type GeneratedQuestion } from "./types";
import { generateNumerical } from "./generators/numerical";
import { generateArithmetic } from "./generators/arithmetic";
import { generateLogic } from "./generators/logic";
import { generateMatrix } from "./generators/matrix";
import { generateVerbal } from "./generators/verbal";
import { generateCoding } from "./generators/coding";
import { generateSpatial } from "./generators/spatial";
import { generatePattern } from "./generators/pattern";

export * from "./types";

export const GENERATORS: Record<Category, (r: Rng, d: number) => GeneratedQuestion> = {
  NUMERICAL_SERIES: generateNumerical,
  ARITHMETIC_REASONING: generateArithmetic,
  LOGICAL_DEDUCTION: generateLogic,
  ABSTRACT_MATRIX: generateMatrix,
  VERBAL_REASONING: generateVerbal,
  CODING_DECODING: generateCoding,
  SPATIAL_REASONING: generateSpatial,
  PATTERN_RECOGNITION: generatePattern,
};

export const CODE_PREFIX: Record<Category, string> = {
  NUMERICAL_SERIES: "NS",
  ARITHMETIC_REASONING: "QR",
  LOGICAL_DEDUCTION: "LD",
  ABSTRACT_MATRIX: "AM",
  VERBAL_REASONING: "VR",
  CODING_DECODING: "CD",
  SPATIAL_REASONING: "SR",
  PATTERN_RECOGNITION: "PR",
};

/** Per-category difficulty distribution (sums to 375 → 8 × 375 = 3,000). */
export const DIFFICULTY_TARGETS: Record<number, number> = { 1: 56, 2: 75, 3: 113, 4: 75, 5: 56 };
export const BANK_SIZE = CATEGORIES.length * Object.values(DIFFICULTY_TARGETS).reduce((a, b) => a + b, 0);

export interface BankQuestion extends GeneratedQuestion {
  code: string;
}

/**
 * Builds the full, de-duplicated bank deterministically from a seed.
 * Each generator verifies its own answer (uniqueness by brute force / construction);
 * `validateQuestion` re-checks structural invariants.
 */
export function buildBank(seed = 20261202, onProgress?: (cat: Category, n: number) => void): BankQuestion[] {
  const out: BankQuestion[] = [];
  for (const cat of CATEGORIES) {
    const r = new Rng(seed ^ (CATEGORIES.indexOf(cat) * 0x9e3779b1));
    const seen = new Set<string>();
    let idx = 0;
    for (const [lvl, target] of Object.entries(DIFFICULTY_TARGETS)) {
      const d = Number(lvl);
      let made = 0;
      let attempts = 0;
      while (made < target) {
        if (++attempts > target * 400) throw new Error(`Generator ${cat} d${d} exhausted after ${made}/${target}`);
        let q: GeneratedQuestion;
        try {
          q = GENERATORS[cat](r, d);
        } catch {
          continue;
        }
        if (seen.has(q.signature) || validateQuestion(q).length) continue;
        seen.add(q.signature);
        idx++;
        made++;
        out.push({ ...q, code: `${CODE_PREFIX[cat]}-${String(idx).padStart(4, "0")}` });
      }
    }
    onProgress?.(cat, idx);
  }
  return out;
}

export function validateQuestion(q: Pick<GeneratedQuestion, "options" | "answer" | "stem" | "difficulty">): string[] {
  const errs: string[] = [];
  if (!q.stem?.trim()) errs.push("empty stem");
  if (q.difficulty < 1 || q.difficulty > 5) errs.push("difficulty out of range");
  if (q.options.length < 2) errs.push("fewer than 2 options");
  const ids = new Set(q.options.map((o) => o.id));
  if (ids.size !== q.options.length) errs.push("duplicate option ids");
  if (!ids.has(q.answer)) errs.push("answer not among options");
  const bodies = q.options.map((o) => JSON.stringify(o.text ?? o.figure));
  if (new Set(bodies).size !== bodies.length) errs.push("duplicate option content");
  if (q.options.some((o) => !o.text && !o.figure)) errs.push("empty option");
  return errs;
}
