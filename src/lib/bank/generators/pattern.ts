import { Rng, buildOptions, numberDistractors } from "../rng";
import type { GeneratedQuestion } from "../types";

const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const L = (i: number) => A[((i % 26) + 26) % 26];

function letterSeries(r: Rng, d: number): GeneratedQuestion {
  let terms: string[];
  let rule: string;
  const start = r.int(0, 10);
  if (d <= 1) {
    const k = r.int(2, 4);
    terms = Array.from({ length: 6 }, (_, i) => L(start + i * k));
    rule = `skip ${k - 1} letter${k > 2 ? "s" : ""} each time (+${k})`;
  } else if (d === 2) {
    const k = r.int(1, 3);
    let pos = start;
    terms = [];
    for (let i = 0; i < 6; i++) {
      terms.push(L(pos));
      pos += k + i;
    }
    rule = `the gaps grow by one each step (+${k}, +${k + 1}, +${k + 2}, …)`;
  } else if (d === 3) {
    // letter pairs moving in opposite directions
    const a = r.int(0, 6), b = r.int(19, 25), k1 = r.int(1, 3), k2 = r.int(1, 3);
    terms = Array.from({ length: 5 }, (_, i) => L(a + i * k1) + L(b - i * k2));
    rule = `first letter moves +${k1}, second letter moves −${k2}`;
  } else if (d === 4) {
    // triplets: each letter of the group follows its own step
    const s = [r.int(0, 8), r.int(0, 8), r.int(0, 8)];
    const k = [r.int(1, 3), r.int(2, 4), -r.int(1, 2)];
    terms = Array.from({ length: 5 }, (_, i) => s.map((x, j) => L(x + i * k[j] + (j === 2 ? 20 : 0))).join(""));
    rule = `the three letters move by ${k.map((x) => (x > 0 ? `+${x}` : `${x}`)).join(", ")} respectively`;
  } else {
    // interleaved letter series with doubling gaps
    const k = r.int(1, 2);
    let pos = start;
    terms = [];
    let gap = k;
    for (let i = 0; i < 6; i++) {
      terms.push(L(pos) + String(((pos % 26) + 1)));
      pos += gap;
      gap *= 2;
    }
    rule = `the gaps double each time (+${k}, +${2 * k}, +${4 * k}, …) and each letter carries its alphabet position`;
  }
  const len = terms.length - 1;
  const correct = terms[len];
  const shown = terms.slice(0, len);
  const mutate = (s: string, delta: number, at: number) => [...s].map((c, i) => (i === at && /[A-Z]/.test(c) ? L(A.indexOf(c) + delta) : c)).join("");
  const distractors = [
    mutate(correct, 1, 0), mutate(correct, -1, 0), mutate(correct, 1, correct.length > 1 ? 1 : 0), mutate(correct, 2, 0), mutate(correct, -2, 0),
    mutate(mutate(correct, 1, 0), -1, Math.min(1, correct.length - 1)),
  ].map((x) => (d === 5 ? x.replace(/\d+/, String(A.indexOf(x[0]) + 1 + (r.bool() ? 0 : 1))) : x));
  const { options, answer } = buildOptions(r, correct, distractors, (v) => ({ text: v }), (v) => v);
  return {
    category: "PATTERN_RECOGNITION",
    difficulty: d,
    stem: `What comes next in the series?\n${shown.join(",  ")},  ?`,
    options,
    answer,
    explanation: `Rule: ${rule}. The next term is ${correct}.`,
    tags: ["letter-series"],
    signature: `PR|ls|${shown.join(",")}`,
  };
}

const PROPS: { name: string; test: (n: number) => boolean; level: number }[] = [
  { name: "even", test: (n) => n % 2 === 0, level: 1 },
  { name: "multiples of 5", test: (n) => n % 5 === 0, level: 1 },
  { name: "multiples of 3", test: (n) => n % 3 === 0, level: 2 },
  { name: "perfect squares", test: (n) => Number.isInteger(Math.sqrt(n)), level: 2 },
  { name: "multiples of 7", test: (n) => n % 7 === 0, level: 3 },
  { name: "prime numbers", test: (n) => n > 1 && Array.from({ length: Math.floor(Math.sqrt(n)) - 1 }, (_, i) => i + 2).every((p) => n % p !== 0), level: 3 },
  { name: "perfect cubes", test: (n) => Number.isInteger(Math.round(Math.cbrt(n))) && Math.round(Math.cbrt(n)) ** 3 === n, level: 4 },
  { name: "numbers whose digits sum to 9", test: (n) => [...String(n)].reduce((s, c) => s + +c, 0) === 9, level: 4 },
  { name: "triangular numbers", test: (n) => Number.isInteger((Math.sqrt(8 * n + 1) - 1) / 2), level: 5 },
  { name: "multiples of 13", test: (n) => n % 13 === 0, level: 5 },
  { name: "numbers one less than a perfect square", test: (n) => Number.isInteger(Math.sqrt(n + 1)), level: 5 },
];

function numberOdd(r: Rng, d: number): GeneratedQuestion {
  const prop = r.pick(PROPS.filter((p) => Math.abs(p.level - d) <= 1));
  const lo = 10, hi = d >= 4 ? 400 : 150;
  const members: number[] = [];
  for (let n = lo; n <= hi; n++) if (prop.test(n)) members.push(n);
  const nonMembers: number[] = [];
  for (let n = lo; n <= hi; n++) if (!prop.test(n)) nonMembers.push(n);
  const four = r.sample(members, 4);
  // A good odd item resembles the members (same parity / size) to avoid giveaways.
  const odd = r.pick(nonMembers.filter((n) => n % 2 === four[0] % 2 || prop.name === "even"));
  // Ensure no other simple property singles out a different option (reduces ambiguity).
  const options5 = [...four, odd];
  for (const other of PROPS) {
    if (other === prop) continue;
    const outs = options5.filter((n) => !other.test(n));
    if (outs.length === 1 && outs[0] !== odd) throw new Error("ambiguous");
    const ins = options5.filter((n) => other.test(n));
    if (ins.length === 1 && ins[0] !== odd) throw new Error("ambiguous");
  }
  const { options, answer } = buildOptions(r, odd, four, (v) => ({ text: String(v) }));
  return {
    category: "PATTERN_RECOGNITION",
    difficulty: d,
    stem: "Which number is the odd one out?",
    options,
    answer,
    explanation: `All the others are ${prop.name}; ${odd} is not.`,
    tags: ["odd-one-out"],
    signature: `PR|odd|${[...four].sort((a, b) => a - b).join(",")}|${odd}`,
  };
}

function numberGrid(r: Rng, d: number): GeneratedQuestion {
  // Rows: [a, b, f(a, b)]
  const rules = [
    { f: (a: number, b: number) => a + b, desc: "the third number is the sum of the first two", level: 1 },
    { f: (a: number, b: number) => a * b, desc: "the third number is the product of the first two", level: 2 },
    { f: (a: number, b: number) => a * b - a, desc: "the third number is (first × second) − first", level: 3 },
    { f: (a: number, b: number) => a * a + b, desc: "the third number is first² + second", level: 3 },
    { f: (a: number, b: number) => (a + b) * 2 - 1, desc: "the third number is 2 × (first + second) − 1", level: 4 },
    { f: (a: number, b: number) => a * a - b * b, desc: "the third number is first² − second²", level: 4 },
    { f: (a: number, b: number) => a * b + a + b, desc: "the third number is first × second + first + second", level: 5 },
    { f: (a: number, b: number) => (a - b) ** 2 + a, desc: "the third number is (first − second)² + first", level: 5 },
  ];
  const rule = r.pick(rules.filter((x) => Math.abs(x.level - d) <= (d === 5 ? 0 : 1)));
  const rows = Array.from({ length: 3 }, () => {
    const a = r.int(3, 12), b = r.int(2, a - 1);
    return [a, b, rule.f(a, b)];
  });
  // other rules must not also explain the first two rows (uniqueness)
  for (const other of rules) if (other !== rule && rows.slice(0, 2).every(([a, b, c]) => other.f(a, b) === c)) throw new Error("ambiguous");
  const correct = rows[2][2];
  const [a, b] = rows[2];
  const hints = rules.filter((x) => x !== rule).map((x) => x.f(a, b));
  const { options, answer } = buildOptions(r, correct, numberDistractors(r, correct, hints), (v) => ({ text: String(v) }));
  const grid = rows.map((row, i) => (i === 2 ? `${row[0]}   ${row[1]}   ?` : row.join("   "))).join("\n");
  return {
    category: "PATTERN_RECOGNITION",
    difficulty: d,
    stem: `Each row follows the same rule. Which number replaces the question mark?\n\n${grid}`,
    options,
    answer,
    explanation: `In every row ${rule.desc}. So ? = ${correct}.`,
    tags: ["number-grid"],
    signature: `PR|grid|${grid}`,
  };
}

export function generatePattern(r: Rng, difficulty: number): GeneratedQuestion {
  const roll = r.next();
  if (roll < 0.42) return letterSeries(r, difficulty);
  if (roll < 0.7) return numberGrid(r, difficulty);
  return numberOdd(r, difficulty);
}
