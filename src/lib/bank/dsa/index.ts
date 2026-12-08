// Builds the 4,000 generated DSA + LLD questions (specs/features/dsa-lld-bank). Pure and deterministic.
import type { DsaSectionKey } from "../../engine/dsa";
import { buildSection, DSA_GEN_PER_SECTION, DSA_GEN_PREFIX } from "./build";
import { MEDIUM_FAMILIES } from "./medium";
import { MEDIUM_EXTRA_FAMILIES } from "./medium-extra";
import { HARD_FAMILIES } from "./hard";
import { LLD_FAMILIES } from "./lld";
import type { DsaFamily } from "./types";

export type { DsaDraft, DsaFamily } from "./types";
export * from "./build";

const SECTIONS: { key: DsaSectionKey; tag: string; difficulty: number; families: DsaFamily[] }[] = [
  { key: "MEDIUM_DSA", tag: "MED", difficulty: 3, families: MEDIUM_FAMILIES },
  { key: "HARD_DSA", tag: "HARD", difficulty: 5, families: HARD_FAMILIES },
  { key: "LLD", tag: "LLD", difficulty: 2, families: LLD_FAMILIES },
  // Strings and graphs (dsa-lld-25): appended last so the first three blocks keep their seeds and codes.
  { key: "MEDIUM_DSA", tag: "MEDX", difficulty: 3, families: MEDIUM_EXTRA_FAMILIES },
];

export interface DsaGenQuestion {
  code: string;
  variant: number;
  section: DsaSectionKey;
  family: string;
  difficulty: number;
  stem: string;
  options: { id: string; text: string }[];
  answer: string;
  explanation: string;
  tags: string[];
  signature: string;
  py?: string;
}

export function buildDsaBank(seed = 20261207): DsaGenQuestion[] {
  return SECTIONS.flatMap((s, si) =>
    buildSection(s.families, seed ^ ((si + 1) * 0x9e3779b1)).map((q, i) => ({
      code: `${DSA_GEN_PREFIX}${s.tag}-${String(i + 1).padStart(4, "0")}`,
      variant: q.variant,
      section: s.key,
      family: q.family,
      difficulty: s.difficulty,
      stem: q.stem,
      options: q.options,
      answer: q.answer,
      explanation: q.explanation,
      tags: q.tags,
      signature: q.signature,
      py: q.py,
    })),
  );
}

/** How many generated questions the bank holds; the seed tops up until it has them all. */
export const DSA_GEN_TOTAL = SECTIONS.length * DSA_GEN_PER_SECTION;
