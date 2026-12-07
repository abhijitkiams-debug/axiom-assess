// Contract for generated DSA + LLD questions (specs/features/dsa-lld-bank). Pure: no db.
import type { Rng } from "../rng";

/** One question as a template produces it, before the builder assigns code, variant and option letters. */
export interface DsaDraft {
  /** Question text. Code goes in a ```python fenced block (rendered by Stem). */
  stem: string;
  /** The correct option's text. */
  correct: string;
  /** At least 3 wrong options, distinct from `correct` and each other; the builder takes the first 3. */
  distractors: string[];
  /** One or two sentences: why the answer is right. */
  explanation: string;
  /** e.g. ["dsa", "sliding-window"] or ["lld", "solid", "srp"]. */
  tags: string[];
  /** Unique per distinct question: family id + the inputs that make it. Used to drop duplicates. */
  signature: string;
  /**
   * DSA only: a self-contained Python 3 program whose stdout, trimmed, equals `correct` exactly.
   * For "what does this print" questions it is the snippet itself. Omit for LLD.
   */
  py?: string;
}

/** A template: deterministic for a given Rng state; may throw to ask for a retry. */
export interface DsaFamily {
  /** Short kebab-case id, unique within its section, e.g. "two-sum-output". */
  id: string;
  make(r: Rng): DsaDraft;
}
