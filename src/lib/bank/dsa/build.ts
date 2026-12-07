// Section builder for generated DSA + LLD questions (specs/features/dsa-lld-bank). Pure; no family imports.
import { Rng } from "../rng";
import type { DsaDraft, DsaFamily } from "./types";

export const DSA_GEN_PER_SECTION = 1000;
export const DSA_GEN_PREFIX = "DSAG-";
const LETTERS = ["a", "b", "c", "d"] as const;
/** Slot i of a section: variants cycle 1,2,3 and each family takes three slots in a row, so every family lands in every variant. */
export const slotVariant = (i: number) => (i % 3) + 1;
export const slotFamily = (i: number, families: number) => Math.floor(i / 3) % families;

/** n letters, a-d as even as possible, shuffled. */
export function balancedLetters(r: Rng, n: number): string[] {
  return r.shuffle(Array.from({ length: n }, (_, i) => LETTERS[i % 4]));
}

export function checkDraft(d: DsaDraft): string | null {
  const opts = [d.correct, ...d.distractors.slice(0, 3)];
  if (d.distractors.length < 3) return "fewer than 3 distractors";
  if (opts.some((o) => !o || !o.trim())) return "empty option";
  if (new Set(opts.map((o) => o.trim())).size !== 4) return "duplicate options";
  if (!d.stem.trim() || !d.explanation.trim() || !d.signature) return "missing stem, explanation or signature";
  return null;
}

export function buildSection(families: DsaFamily[], seed: number, n = DSA_GEN_PER_SECTION) {
  if (!families.length) throw new Error("no families");
  const r = new Rng(seed);
  const letters = balancedLetters(r, n);
  const seen = new Set<string>();
  const out: (DsaDraft & { variant: number; family: string; answer: string; options: { id: string; text: string }[] })[] = [];
  for (let i = 0; i < n; i++) {
    const fam = families[slotFamily(i, families.length)];
    let d: DsaDraft | null = null;
    for (let tries = 0; tries < 200 && !d; tries++) {
      let x: DsaDraft;
      try { x = fam.make(r); } catch { continue; }
      if (seen.has(x.signature) || checkDraft(x)) continue;
      d = x;
    }
    if (!d) throw new Error(`DSA family ${fam.id} ran out of unique questions at slot ${i}`);
    seen.add(d.signature);
    // Place the correct option at this slot's letter; distractors keep their relative order, shuffled once.
    const at = LETTERS.indexOf(letters[i] as (typeof LETTERS)[number]);
    const wrong = r.shuffle(d.distractors.slice(0, 3));
    const texts = [...wrong.slice(0, at), d.correct, ...wrong.slice(at)];
    out.push({ ...d, variant: slotVariant(i), family: fam.id, answer: letters[i], options: texts.map((text, k) => ({ id: LETTERS[k], text })) });
  }
  return out;
}

