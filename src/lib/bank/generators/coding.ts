import { Rng, buildOptions } from "../rng";
import type { GeneratedQuestion } from "../types";

const WORDS = [
  "CODE", "LOGIC", "BRAIN", "SMART", "PLANET", "GARDEN", "MARKET", "SILVER", "FOREST", "BRIDGE", "CASTLE", "WINTER", "MOTHER",
  "PENCIL", "ORANGE", "PUZZLE", "RIDDLE", "SCHOOL", "STREAM", "THRONE", "VOYAGE", "WISDOM", "ZENITH", "ANCHOR", "BLOSSOM",
  "CAPTAIN", "DIAMOND", "EMPEROR", "FICTION", "GALLERY", "HARMONY", "JOURNEY", "KINGDOM", "LANTERN", "MACHINE", "NATURAL",
  "OCTAGON", "PYRAMID", "QUARTER", "RAINBOW", "SPHINX", "TRUMPET", "UNICORN", "VILLAGE", "WEATHER", "CRYSTAL", "FALCON",
  "GLACIER", "HORIZON", "ISLAND", "JUNGLE", "KERNEL", "LADDER", "MIRROR", "NECTAR", "OXYGEN", "PARROT", "QUIVER", "ROCKET",
  "SADDLE", "TEMPLE", "UPLIFT", "VELVET", "WALNUT", "YONDER", "ZEPHYR", "COLD", "WARM", "FISH", "BIRD", "LAMP", "DESK", "TRAIN",
  "CLOUD", "STONE", "LIGHT", "NIGHT", "MAGIC", "OCEAN", "TIGER", "EAGLE", "MANGO", "LEMON", "PIANO", "RADIO", "TOWER", "CROWN",
];
const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const shiftCh = (c: string, k: number) => A[(((A.indexOf(c) + k) % 26) + 26) % 26];

interface Scheme {
  name: string;
  explain: string;
  enc: (w: string) => string;
  level: number;
}

function schemes(r: Rng): Scheme[] {
  const k = r.pick([1, 2, 3, 4, 5, -1, -2, -3]);
  const a = r.int(1, 4), b = r.int(1, 4);
  return [
    { name: "shift", level: 1, explain: `each letter is shifted ${Math.abs(k)} place${Math.abs(k) > 1 ? "s" : ""} ${k > 0 ? "forward" : "backward"} in the alphabet`, enc: (w) => [...w].map((c) => shiftCh(c, k)).join("") },
    { name: "reverse", level: 2, explain: "the letters are written in reverse order", enc: (w) => [...w].reverse().join("") },
    { name: "alt-shift", level: 3, explain: `letters alternately move ${a} forward and ${b} backward`, enc: (w) => [...w].map((c, i) => shiftCh(c, i % 2 ? -b : a)).join("") },
    { name: "reverse-shift", level: 3, explain: `the word is reversed and then every letter is shifted ${Math.abs(k)} ${k > 0 ? "forward" : "backward"}`, enc: (w) => [...w].reverse().map((c) => shiftCh(c, k)).join("") },
    { name: "mirror", level: 4, explain: "each letter is replaced by its mirror letter (A↔Z, B↔Y, C↔X, …)", enc: (w) => [...w].map((c) => A[25 - A.indexOf(c)]).join("") },
    { name: "positional", level: 4, explain: "the n-th letter is shifted forward by n places", enc: (w) => [...w].map((c, i) => shiftCh(c, i + 1)).join("") },
    { name: "halves", level: 5, explain: `the two halves of the word are swapped and every letter is shifted ${Math.abs(k)} ${k > 0 ? "forward" : "backward"}`, enc: (w) => { const h = Math.floor(w.length / 2); return [...(w.slice(h) + w.slice(0, h))].map((c) => shiftCh(c, k)).join(""); } },
    { name: "mirror-reverse", level: 5, explain: "the word is reversed and each letter is replaced by its mirror letter (A↔Z, B↔Y, …)", enc: (w) => [...w].reverse().map((c) => A[25 - A.indexOf(c)]).join("") },
  ];
}

function letterValue(w: string) {
  return [...w].reduce((s, c) => s + A.indexOf(c) + 1, 0);
}

function numericCode(r: Rng, d: number): GeneratedQuestion {
  const [w1, w2] = r.sample(WORDS.filter((w) => w.length <= 6), 2);
  const mult = d >= 4 ? r.pick([2, 3]) : 1;
  const add = d >= 3 ? r.int(1, 9) : 0;
  const f = (w: string) => letterValue(w) * mult + add;
  const correct = f(w2);
  const hints = [letterValue(w2), letterValue(w2) * mult, correct + mult, correct - add, correct + 1, correct - 1, correct + 26];
  const { options, answer } = buildOptions(r, correct, hints.filter((h) => h !== correct), (v) => ({ text: String(v) }));
  const ruleTxt = `sum of alphabet positions (A=1 … Z=26)${mult > 1 ? ` × ${mult}` : ""}${add ? ` + ${add}` : ""}`;
  return {
    category: "CODING_DECODING",
    difficulty: d,
    stem: `In a certain code, ${w1} is written as ${f(w1)}${d >= 3 ? ` and ${[...w1].reverse().join("")} is also written as ${f(w1)}` : ""}. Using the same rule, how is ${w2} written?`,
    options,
    answer,
    explanation: `The code is the ${ruleTxt}. For ${w2}: ${correct}.`,
    tags: ["numeric-code"],
    signature: `CD|num|${w1}|${w2}|${mult}|${add}`,
  };
}

export function generateCoding(r: Rng, d: number): GeneratedQuestion {
  if (r.bool(0.22)) return numericCode(r, d);
  const all = schemes(r);
  const pool = all.filter((s) => s.level === d || (d >= 2 && s.level === d - 1));
  const s = r.pick(pool);
  const [w1, w2] = r.sample(WORDS, 2);
  const e1 = s.enc(w1), correct = s.enc(w2);
  if (e1 === w1 || correct === w2) throw new Error("identity");
  // A second example for harder items makes the rule learnable but demands more induction.
  const [w0] = r.sample(WORDS.filter((w) => w !== w1 && w !== w2), 1);
  const showTwo = d >= 3;
  // distractors: the same word encoded by other plausible schemes
  const others = all.filter((x) => x.name !== s.name).map((x) => x.enc(w2));
  const nearMiss = [...correct].map((c, i) => (i === Math.floor(correct.length / 2) ? shiftCh(c, 1) : c)).join("");
  const nearMiss2 = [...correct].map((c, i) => (i === correct.length - 1 ? shiftCh(c, -1) : c)).join("");
  const plain = [...w2].map((c) => shiftCh(c, 1)).join("");
  const { options, answer } = buildOptions(r, correct, [nearMiss, ...r.shuffle(others), nearMiss2, plain], (v) => ({ text: v }), (v) => v);
  const stem = showTwo
    ? `In a certain code, ${w0} is written as ${s.enc(w0)} and ${w1} is written as ${e1}. How is ${w2} written in that code?`
    : `In a certain code, ${w1} is written as ${e1}. How is ${w2} written in that code?`;
  return {
    category: "CODING_DECODING",
    difficulty: d,
    stem,
    options,
    answer,
    explanation: `Rule: ${s.explain}. Applying it to ${w2} gives ${correct}.`,
    tags: ["letter-code", s.name],
    signature: `CD|${s.name}|${stem}`,
  };
}
