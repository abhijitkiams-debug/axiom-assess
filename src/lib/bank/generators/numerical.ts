import { Rng, buildOptions, numberDistractors } from "../rng";
import type { GeneratedQuestion } from "../types";

interface Series {
  terms: number[];
  rule: string;
  /** a plausible-but-wrong continuation */
  trap?: number;
}

const MAX_ABS = 100000;

function arithmetic(r: Rng): Series {
  const a = r.int(-20, 60);
  const d = r.pick([-1, 1]) * r.int(3, 19);
  const terms = Array.from({ length: 7 }, (_, i) => a + i * d);
  return { terms, rule: `add ${d} each time`, trap: terms[5] + d + (d > 0 ? 1 : -1) };
}

function geometric(r: Rng): Series {
  const a = r.int(1, 9);
  const k = r.pick([2, 3, -2, 4]);
  const terms = Array.from({ length: 6 }, (_, i) => a * k ** i);
  return { terms, rule: `multiply by ${k} each time`, trap: terms[4] * k + a };
}

function alternatingOps(r: Rng): Series {
  const a = r.int(2, 15);
  const p = r.int(2, 9);
  const m = r.pick([2, 3]);
  const terms = [a];
  for (let i = 1; i < 8; i++) terms.push(i % 2 ? terms[i - 1] + p : terms[i - 1] * m);
  return { terms, rule: `alternately add ${p} and multiply by ${m}`, trap: terms[6] * m };
}

function secondOrder(r: Rng): Series {
  const a = r.int(1, 30);
  let d = r.int(1, 8);
  const dd = r.int(2, 6);
  const terms = [a];
  for (let i = 1; i < 7; i++) {
    terms.push(terms[i - 1] + d);
    d += dd;
  }
  return { terms, rule: `the differences increase by ${dd} each time`, trap: terms[5] + (d - dd) };
}

function powersShift(r: Rng): Series {
  const pow = r.pick([2, 2, 3]);
  const start = r.int(1, pow === 2 ? 9 : 4);
  const c = r.pick([-3, -2, -1, 1, 2, 3, 5]);
  const terms = Array.from({ length: 6 }, (_, i) => (start + i) ** pow + c);
  const desc = pow === 2 ? "n²" : "n³";
  return {
    terms,
    rule: `each term is ${desc} ${c > 0 ? "+" : "−"} ${Math.abs(c)} for consecutive n starting at ${start}`,
    trap: (start + 5) ** pow,
  };
}

function fibonacciLike(r: Rng): Series {
  const a = r.int(1, 9);
  const b = r.int(a, 14);
  const terms = [a, b];
  for (let i = 2; i < 8; i++) terms.push(terms[i - 1] + terms[i - 2]);
  return { terms, rule: "each term is the sum of the two before it", trap: terms[6] + terms[4] };
}

function interleaved(r: Rng): Series {
  const a = r.int(1, 20);
  const d1 = r.int(2, 9);
  const b = r.int(20, 90);
  const d2 = -r.int(2, 9);
  const terms: number[] = [];
  for (let i = 0; i < 9; i++) terms.push(i % 2 === 0 ? a + (i / 2) * d1 : b + ((i - 1) / 2) * d2);
  return {
    terms,
    rule: `two interleaved series: odd positions add ${d1}, even positions subtract ${-d2}`,
    trap: terms[7] + d2,
  };
}

function linearRecurrence(r: Rng): Series {
  const a = r.int(1, 6);
  const k = r.pick([2, 3]);
  const c = r.pick([-2, -1, 1, 2, 3]);
  const terms = [a];
  for (let i = 1; i < 6; i++) terms.push(terms[i - 1] * k + c);
  return { terms, rule: `multiply by ${k} then ${c > 0 ? "add" : "subtract"} ${Math.abs(c)}`, trap: terms[4] * k };
}

function positionalProduct(r: Rng): Series {
  const a = r.int(1, 4);
  const c = r.pick([0, 1, -1]);
  const terms = [a];
  for (let i = 1; i < 6; i++) terms.push(terms[i - 1] * (i + 1) + c);
  const extra = c === 0 ? "" : c > 0 ? ` then add ${c}` : ` then subtract ${-c}`;
  return { terms, rule: `multiply by 2, 3, 4, 5, …${extra}`, trap: terms[4] * 5 + c };
}

function primeGaps(r: Rng): Series {
  const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31];
  const offset = r.int(0, 3);
  const a = r.int(1, 40);
  const terms = [a];
  for (let i = 0; i < 6; i++) terms.push(terms[i] + primes[offset + i]);
  return { terms, rule: "the differences are consecutive prime numbers", trap: terms[5] + primes[offset + 5] + 1 };
}

function cyclicOps(r: Rng): Series {
  const a = r.int(3, 12);
  const add = r.int(2, 7);
  const mul = r.pick([2, 3]);
  const sub = r.int(1, 6);
  const ops = [(x: number) => x + add, (x: number) => x * mul, (x: number) => x - sub];
  const terms = [a];
  for (let i = 0; i < 7; i++) terms.push(ops[i % 3](terms[i]));
  return { terms, rule: `repeating cycle: +${add}, ×${mul}, −${sub}`, trap: terms[6] * mul };
}

function squaresOfDiffs(r: Rng): Series {
  const a = r.int(1, 25);
  const s = r.int(1, 4);
  const terms = [a];
  for (let i = 0; i < 6; i++) terms.push(terms[i] + (s + i) ** 2);
  return { terms, rule: `the differences are consecutive squares (${s}², ${s + 1}², …)`, trap: terms[5] + (s + 5) ** 2 - 1 };
}

function multiplyIncreasing(r: Rng): Series {
  const a = r.int(1, 5);
  const terms = [a];
  for (let i = 0; i < 5; i++) terms.push(terms[i] * 2 + i);
  return { terms, rule: "double the previous term then add 0, 1, 2, 3, …", trap: terms[4] * 2 + 3 };
}

const BY_LEVEL: Record<number, ((r: Rng) => Series)[]> = {
  1: [arithmetic, geometric],
  2: [alternatingOps, secondOrder, geometric, arithmetic],
  3: [powersShift, fibonacciLike, secondOrder, linearRecurrence],
  4: [interleaved, linearRecurrence, primeGaps, squaresOfDiffs, positionalProduct],
  5: [cyclicOps, positionalProduct, multiplyIncreasing, primeGaps, interleaved],
};

export function generateNumerical(r: Rng, difficulty: number): GeneratedQuestion {
  const s = r.pick(BY_LEVEL[difficulty])(r);
  if (s.terms.some((t) => Math.abs(t) > MAX_ABS)) throw new Error("too large");
  const len = difficulty <= 2 ? 5 : difficulty === 3 ? 6 : Math.min(s.terms.length - 1, 7);
  const terms = s.terms.slice(0, len + 1);
  // For higher difficulty, sometimes hide a middle term rather than the last.
  const hideIndex = difficulty >= 3 && r.bool(0.35) ? r.int(2, len - 1) : len;
  const correct = terms[hideIndex];
  const shown = terms.map((t, i) => (i === hideIndex ? "?" : String(t)));
  const visible = hideIndex === len ? shown : shown.slice(0, len + 1);
  const prev = terms[hideIndex - 1];
  const hints = [
    s.trap ?? correct + 1,
    correct + (prev - terms[hideIndex - 2]),
    prev + (prev - terms[hideIndex - 2]),
    correct - 1,
    correct + 2,
    -correct,
  ];
  const { options, answer } = buildOptions(r, correct, numberDistractors(r, correct, hints), (v) => ({
    text: String(v),
  }));
  const stem =
    hideIndex === len
      ? `What number comes next in the series?\n${visible.join(",  ")}`
      : `Which number replaces the question mark?\n${visible.join(",  ")}`;
  return {
    category: "NUMERICAL_SERIES",
    difficulty,
    stem,
    options,
    answer,
    explanation: `Rule: ${s.rule}. The missing term is ${correct}.`,
    tags: ["series", s.rule.split(" ")[0]],
    signature: `NS|${visible.join(",")}`,
  };
}
