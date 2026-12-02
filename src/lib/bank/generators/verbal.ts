import { Rng, buildOptions } from "../rng";
import type { GeneratedQuestion } from "../types";
import { CLASSES, RELATIONS, VOCAB } from "./verbal-data";

function near(level: number, d: number) {
  return Math.abs(level - d) <= 1;
}

function analogy(r: Rng, d: number): GeneratedQuestion {
  const rel = r.pick(RELATIONS.filter((x) => near(x.level, d) || (d === 5 && x.level >= 4)));
  const [p1, p2] = r.sample(rel.pairs, 2);
  const reversed = d >= 3 && r.bool(0.35);
  const [A, B] = reversed ? [p1[1], p1[0]] : p1;
  const [C, D] = reversed ? [p2[1], p2[0]] : p2;
  // Reject if C maps to more than one answer within this relation (e.g. two young animals of the same parent).
  const answers = rel.pairs.filter((p) => (reversed ? p[1] : p[0]) === C).map((p) => (reversed ? p[0] : p[1]));
  if (new Set(answers).size > 1) throw new Error("ambiguous");
  const sameRel = rel.pairs.map((p) => (reversed ? p[0] : p[1])).filter((w) => w !== D && w !== B);
  // traps: words associated with C through a *different* relation
  const traps: string[] = [];
  for (const other of RELATIONS) {
    if (other === rel) continue;
    for (const [x, y] of other.pairs) {
      if (x === C && y !== D) traps.push(y);
      if (y === C && x !== D) traps.push(x);
    }
  }
  const distractors = [...r.shuffle(traps), ...r.shuffle(sameRel)];
  const { options, answer } = buildOptions(r, D, distractors, (v) => ({ text: v }), (v) => v.toLowerCase());
  const stem = `${A} is to ${B} as ${C} is to …?`;
  return {
    category: "VERBAL_REASONING",
    difficulty: d,
    stem: `Complete the analogy.\n\n${stem}`,
    options,
    answer,
    explanation: reversed
      ? `${B} ${rel.phrase} ${A}; likewise ${D} ${rel.phrase} ${C}.`
      : `${A} ${rel.phrase} ${B}; likewise ${C} ${rel.phrase} ${D}.`,
    tags: ["analogy", rel.name],
    signature: `VR|an|${A}|${B}|${C}`,
  };
}

function vocab(r: Rng, d: number, mode: "syn" | "ant"): GeneratedQuestion {
  const pool = VOCAB.filter((v) => v[3] === d || (d === 1 && v[3] <= 2));
  const [word, syn, ant] = r.pick(pool);
  const others = VOCAB.filter((v) => v[0] !== word && Math.abs(v[3] - d) <= 1);
  const correct = mode === "syn" ? syn : ant;
  const trap = mode === "syn" ? ant : syn;
  const fill = r.shuffle(others).flatMap((v) => (mode === "syn" ? [v[1]] : [v[2]]));
  const { options, answer } = buildOptions(r, correct, [trap, ...fill], (v) => ({ text: v }), (v) => v);
  const stem = mode === "syn" ? `Which word is closest in meaning to ${word.toUpperCase()}?` : `Which word is most nearly OPPOSITE in meaning to ${word.toUpperCase()}?`;
  return {
    category: "VERBAL_REASONING",
    difficulty: d,
    stem,
    options,
    answer,
    explanation: `${word} means roughly “${syn}”; its opposite is “${ant}”.`,
    tags: [mode === "syn" ? "synonym" : "antonym"],
    signature: `VR|${mode}|${word}`,
  };
}

function oddOneOut(r: Rng, d: number): GeneratedQuestion {
  const cls = r.pick(CLASSES.filter((c) => near(c.level, d)));
  const other = r.pick(CLASSES.filter((c) => c !== cls && Math.abs(c.level - cls.level) <= 2 && !(/^\d+$/.test(c.members[0]) !== /^\d+$/.test(cls.members[0]))));
  const four = r.sample(cls.members, 4);
  const odd = r.pick(other.members.filter((m) => !cls.members.includes(m)));
  const { options, answer } = buildOptions(r, odd, four, (v) => ({ text: v }), (v) => v);
  return {
    category: "VERBAL_REASONING",
    difficulty: d,
    stem: "Which word does NOT belong with the others?",
    options,
    answer,
    explanation: `The others are all ${cls.name}; “${odd}” belongs to ${other.name}.`,
    tags: ["classification"],
    signature: `VR|odd|${[...four].sort().join(",")}|${odd}`,
  };
}

export function generateVerbal(r: Rng, difficulty: number): GeneratedQuestion {
  const roll = r.next();
  if (roll < 0.5) return analogy(r, difficulty);
  if (roll < 0.68) return vocab(r, difficulty, "syn");
  if (roll < 0.84) return vocab(r, difficulty, "ant");
  return oddOneOut(r, difficulty);
}
