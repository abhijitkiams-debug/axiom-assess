import { Rng, buildOptions, numberDistractors } from "../rng";
import type { GeneratedQuestion } from "../types";

const NAMES = ["Asha", "Ravi", "Meera", "Kabir", "Nisha", "Arjun", "Leena", "Vikram", "Tara", "Imran", "Sara", "Dev", "Priya", "Rohan", "Zoya", "Omar"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

interface Problem {
  stem: string;
  answer: number;
  unit?: string;
  explanation: string;
  hints: number[];
  tag: string;
  textAnswer?: string[]; // for non-numeric option sets: [correct, ...distractors]
}

function two(r: Rng): [string, string] {
  const [a, b] = r.sample(NAMES, 2);
  return [a, b];
}

/** A and B finish a job together. Chosen so the combined time is an integer. */
function workTogether(r: Rng): Problem {
  const t = r.int(2, 24);
  const xs = Array.from({ length: 3 * t }, (_, i) => t + 1 + i).filter((x) => Number.isInteger((x * t) / (x - t)) && (x * t) / (x - t) !== x && (x * t) / (x - t) <= 150);
  if (!xs.length) throw new Error("retry");
  const x = r.pick(xs);
  const y = (x * t) / (x - t);
  const [a, b] = two(r);
  return {
    stem: `${a} can finish a project in ${x} days and ${b} can finish it in ${y} days. Working together at the same rates, how many days will they take?`,
    answer: t,
    unit: "days",
    explanation: `Combined rate = 1/${x} + 1/${y} = 1/${t}, so together they need ${t} days.`,
    hints: [(x + y) / 2, Math.abs(x - y), t + 1, t - 1, Math.min(x, y)],
    tag: "work-rate",
  };
}

function workLeftover(r: Rng): Problem {
  // A alone x days, B alone y days, work together d days, then B leaves; how long A needs to finish
  const x = r.int(8, 48), d = r.int(2, 8);
  const ys = Array.from({ length: 90 }, (_, i) => i + 6).filter((y) => y !== x && (d * x) % y === 0 && x - d - (d * x) / y >= 2);
  if (!ys.length) throw new Error("retry");
  const y = r.pick(ys);
  const rest = x - d - (d * x) / y;
  const [a, b] = two(r);
  return {
    stem: `${a} alone can complete a task in ${x} days and ${b} alone in ${y} days. They work together for ${d} days, after which ${b} leaves. How many more days does ${a} need to finish the remaining work?`,
    answer: rest,
    unit: "days",
    explanation: `In ${d} days together they finish ${d}(1/${x} + 1/${y}) of the work. The remainder at ${a}'s rate of 1/${x} per day takes ${rest} days.`,
    hints: [rest + d, x - d, rest - 1, rest + 2],
    tag: "work-rate",
  };
}

function trains(r: Rng): Problem {
  const v1 = r.int(4, 15) * 6; // km/h (multiples of 6 so m/s are clean when summed? use 18 multiples)
  const v2 = r.int(3, 12) * 6;
  const same = r.bool(0.4) && v1 !== v2;
  const rel = same ? Math.abs(v1 - v2) : v1 + v2; // km/h
  // choose time so total length integer meters: rel*5/18 * t
  if ((rel * 5) % 18 !== 0) throw new Error("retry");
  const ms = (rel * 5) / 18;
  const t = r.int(6, 30);
  const total = ms * t;
  const l1 = r.int(Math.floor(total * 0.3), Math.floor(total * 0.6));
  const l2 = total - l1;
  if (l2 <= 50 || l1 <= 50) throw new Error("retry");
  return {
    stem: `Two trains ${l1} m and ${l2} m long run on parallel tracks ${same ? "in the same direction" : "in opposite directions"} at ${v1} km/h and ${v2} km/h. How many seconds do they take to completely pass each other?`,
    answer: t,
    unit: "seconds",
    explanation: `Relative speed = ${rel} km/h = ${ms} m/s. Distance = ${l1} + ${l2} = ${total} m, so time = ${total}/${ms} = ${t} s.`,
    hints: [Math.round(total / (((v1 + v2) * 5) / 18)), Math.round(total / ((Math.abs(v1 - v2) * 5) / 18 || 1)), t + 2, t - 1, t * 2],
    tag: "relative-speed",
  };
}

function averageSpeed(r: Rng): Problem {
  const a = r.int(4, 70);
  const bs = Array.from({ length: 120 }, (_, i) => a + 1 + i).filter((b) => Number.isInteger((2 * a * b) / (a + b)));
  if (!bs.length) throw new Error("retry");
  const b = r.pick(bs);
  const avg = (2 * a * b) / (a + b);
  const town = r.pick(["the city", "the lake", "the factory", "the station", "the campus"]);
  return {
    stem: `A courier drives to ${town} at ${a} km/h and returns along the same road at ${b} km/h. What is the average speed for the whole round trip in km/h?`,
    answer: avg,
    unit: "km/h",
    explanation: `For equal distances the average speed is the harmonic mean: 2·${a}·${b}/(${a}+${b}) = ${avg} km/h (not the arithmetic mean ${(a + b) / 2}).`,
    hints: [(a + b) / 2, avg + 2, avg - 2, b - a],
    tag: "speed",
  };
}

function ages(r: Rng): Problem {
  const child = r.int(4, 16);
  const k = r.int(2, 4);
  const parent = child * k;
  const years = r.int(3, 12);
  const [a, b] = two(r);
  const later = parent + years;
  const laterChild = child + years;
  if (later % laterChild === 0 && later / laterChild === k) throw new Error("retry");
  return {
    stem: `${a} is ${k} times as old as ${b}. In ${years} years, the sum of their ages will be ${parent + child + 2 * years}. How old is ${a} now?`,
    answer: parent,
    unit: "years",
    explanation: `Let ${b} = x, ${a} = ${k}x. Then ${k + 1}x + ${2 * years} = ${parent + child + 2 * years}, so x = ${child} and ${a} is ${parent}.`,
    hints: [child, parent + years, laterChild, parent - years, parent + 1],
    tag: "ages",
  };
}

function successivePercent(r: Rng): Problem {
  const up = r.pick([10, 20, 25, 30, 40, 50]);
  const down = r.pick([10, 20, 25, 30, 40, 50]);
  const net = ((100 + up) * (100 - down)) / 100 - 100; // percent
  if (!Number.isInteger(net) || net === 0) throw new Error("retry");
  const item = r.pick(["a smartphone", "a laptop", "a share", "a bicycle", "an air ticket"]);
  return {
    stem: `The price of ${item} is increased by ${up}% and later decreased by ${down}%. What is the net percentage change in the price? (Negative means a decrease.)`,
    answer: net,
    unit: "%",
    explanation: `Multiplier = ${1 + up / 100} × ${1 - down / 100} = ${(1 + net / 100).toFixed(2)}, a net change of ${net}%.`,
    hints: [up - down, -(up * down) / 100, net + 1, net - 2, -net],
    tag: "percentage",
  };
}

function mixture(r: Rng): Problem {
  // Mix x litres of a% with y litres of b% to get c%
  const a = r.pick([10, 20, 30, 40]);
  const b = r.pick([50, 60, 70, 80, 90]);
  const x = r.int(2, 12) * 5;
  const c = r.pick([25, 30, 35, 40, 45, 50, 55, 60, 65, 70].filter((v) => v > a && v < b));
  const y = (x * (c - a)) / (b - c);
  if (!Number.isInteger(y) || y <= 0 || y > 200) throw new Error("retry");
  return {
    stem: `How many litres of a ${b}% acid solution must be added to ${x} litres of a ${a}% acid solution to obtain a ${c}% solution?`,
    answer: y,
    unit: "litres",
    explanation: `Alligation: ${x}(${c}−${a}) = y(${b}−${c}) ⇒ y = ${y} litres.`,
    hints: [x, y + 5, y - 5, Math.round((x * (b - c)) / (c - a)), y * 2],
    tag: "mixture",
  };
}

function profitLoss(r: Rng): Problem {
  const cost = r.int(4, 40) * 25;
  const markup = r.pick([20, 25, 40, 50, 60]);
  const disc = r.pick([10, 15, 20, 25]);
  const sell = (cost * (100 + markup) * (100 - disc)) / 10000;
  const profit = sell - cost;
  if (!Number.isInteger(profit)) throw new Error("retry");
  return {
    stem: `A shopkeeper buys an item for ₹${cost}, marks it ${markup}% above cost, and then offers a ${disc}% discount on the marked price. What is the profit in rupees? (Negative means a loss.)`,
    answer: profit,
    unit: "₹",
    explanation: `Marked price = ₹${(cost * (100 + markup)) / 100}; selling price after ${disc}% off = ₹${sell}; profit = ₹${profit}.`,
    hints: [(cost * (markup - disc)) / 100, profit + 10, profit - 10, (cost * markup) / 100],
    tag: "profit-loss",
  };
}

function ratioPartition(r: Rng): Problem {
  const p = r.int(2, 7), q = r.int(2, 7), s = r.int(1, 7);
  if (p === q || q === s || p === s) throw new Error("retry");
  const unit = r.int(3, 30) * 10;
  const total = (p + q + s) * unit;
  const [a, b, c] = r.sample(NAMES, 3);
  return {
    stem: `₹${total} is divided among ${a}, ${b} and ${c} in the ratio ${p} : ${q} : ${s}. How much more does ${a} receive than ${c}? (Negative means less.)`,
    answer: (p - s) * unit,
    unit: "₹",
    explanation: `One part = ${total}/${p + q + s} = ${unit}. Difference = (${p} − ${s}) × ${unit} = ${(p - s) * unit}.`,
    hints: [p * unit, (q - s) * unit, (p - q) * unit, (s - p) * unit],
    tag: "ratio",
  };
}

function clockAngle(r: Rng): Problem {
  const h = r.int(1, 12);
  const m = r.pick([0, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
  let angle = Math.abs(30 * h - 5.5 * m);
  if (angle > 180) angle = 360 - angle;
  if (!Number.isInteger(angle)) throw new Error("retry");
  const mm = String(m).padStart(2, "0");
  return {
    stem: `What is the smaller angle, in degrees, between the hour hand and the minute hand of a clock at ${h}:${mm}?`,
    answer: angle,
    unit: "°",
    explanation: `Angle = |30·H − 5.5·M| = |${30 * h} − ${5.5 * m}| → smaller angle ${angle}°.`,
    hints: [Math.abs(30 * h - 6 * m) % 360, 360 - angle, angle + 5, angle - 5, angle + 15],
    tag: "clock",
  };
}

function calendar(r: Rng): Problem {
  const start = r.int(0, 6);
  const days = r.int(40, 400);
  const end = (start + days) % 7;
  const correct = DAYS[end];
  const ds = [DAYS[(end + 1) % 7], DAYS[(end + 6) % 7], DAYS[(end + 2) % 7], DAYS[(start + (days % 7) + 3) % 7]];
  return {
    stem: `If today is ${DAYS[start]}, what day of the week will it be ${days} days from today?`,
    answer: 0,
    explanation: `${days} = 7 × ${Math.floor(days / 7)} + ${days % 7}. Moving ${days % 7} days forward from ${DAYS[start]} gives ${correct}.`,
    hints: [],
    tag: "calendar",
    textAnswer: [correct, ...ds],
  };
}

function consecutive(r: Rng): Problem {
  const n = r.pick([3, 4, 5]);
  const start = r.int(5, 80);
  const even = r.bool();
  const step = even ? 2 : 1;
  const first = even ? start * 2 : start;
  const nums = Array.from({ length: n }, (_, i) => first + i * step);
  const sum = nums.reduce((a, b) => a + b, 0);
  return {
    stem: `The sum of ${n} consecutive ${even ? "even " : ""}integers is ${sum}. What is the largest of them?`,
    answer: nums[n - 1],
    explanation: `The middle value is ${sum}/${n} = ${sum / n}; the integers are ${nums.join(", ")}, so the largest is ${nums[n - 1]}.`,
    hints: [nums[0], nums[n - 1] + step, Math.round(sum / n), nums[n - 1] - 1],
    tag: "number-theory",
  };
}

function compoundInterest(r: Rng): Problem {
  const p = r.int(1, 20) * 1000;
  const rate = r.pick([5, 10, 20]);
  const years = r.pick([2, 3]);
  const amt = p * (1 + rate / 100) ** years;
  const ci = Math.round(amt - p);
  if (Math.abs(amt - p - ci) > 1e-6) throw new Error("retry");
  const si = (p * rate * years) / 100;
  return {
    stem: `What is the compound interest earned on ₹${p} at ${rate}% per annum, compounded annually, for ${years} years?`,
    answer: ci,
    unit: "₹",
    explanation: `Amount = ${p}(1 + ${rate / 100})^${years} = ₹${amt.toFixed(0)}. Interest = ₹${ci} (simple interest would be only ₹${si}).`,
    hints: [si, ci + 10, ci - 20, Math.round(amt)],
    tag: "interest",
  };
}

function pipes(r: Rng): Problem {
  const fa = r.int(3, 30), fb = r.int(3, 40);
  if (fa === fb) throw new Error("retry");
  const opts: [number, number][] = [];
  for (let t = Math.ceil((fa * fb) / (fa + fb)) + 1; t <= 120; t++) {
    const drain = 1 / (1 / fa + 1 / fb - 1 / t);
    if (Math.abs(drain - Math.round(drain)) < 1e-9 && drain > Math.max(fa, fb)) opts.push([t, Math.round(drain)]);
  }
  if (!opts.length) throw new Error("retry");
  const [t, drain] = r.pick(opts);
  return {
    stem: `Pipe A fills a tank in ${fa} hours and pipe B fills it in ${fb} hours, while an outlet empties the full tank in ${drain} hours. If all three are opened together on an empty tank, how many hours will it take to fill?`,
    answer: t,
    unit: "hours",
    explanation: `Net rate = 1/${fa} + 1/${fb} − 1/${drain} = 1/${t}, so the tank fills in ${t} hours.`,
    hints: [Math.round((fa * fb) / (fa + fb)), t + 2, t - 2, drain],
    tag: "pipes",
  };
}

function handshakes(r: Rng): Problem {
  const n = r.int(8, 40);
  const h = (n * (n - 1)) / 2;
  return {
    stem: `At a meeting every participant shook hands exactly once with every other participant. There were ${h} handshakes in all. How many participants were there?`,
    answer: n,
    explanation: `n(n − 1)/2 = ${h} ⇒ n = ${n}.`,
    hints: [n + 1, n - 1, Math.round(Math.sqrt(h)), n * 2],
    tag: "combinatorics",
  };
}

function coinsMix(r: Rng): Problem {
  const c5 = r.int(3, 30), c2 = r.int(3, 30);
  const total = c5 + c2;
  const value = 5 * c5 + 2 * c2;
  return {
    stem: `A jar holds ${total} coins, each worth either ₹2 or ₹5. Their total value is ₹${value}. How many ₹5 coins are in the jar?`,
    answer: c5,
    explanation: `If all ${total} were ₹2 coins the value would be ₹${2 * total}. Each ₹5 coin adds ₹3, so there are (${value} − ${2 * total})/3 = ${c5} ₹5 coins.`,
    hints: [c2, c5 + 1, c5 - 1, Math.round(value / 5)],
    tag: "linear-equations",
  };
}

const BY_LEVEL: Record<number, ((r: Rng) => Problem)[]> = {
  1: [calendar, consecutive, ratioPartition, coinsMix],
  2: [workTogether, ages, profitLoss, clockAngle, consecutive, coinsMix],
  3: [trains, successivePercent, compoundInterest, averageSpeed, clockAngle, handshakes],
  4: [workLeftover, mixture, pipes, averageSpeed, trains, successivePercent],
  5: [workLeftover, mixture, pipes, compoundInterest, handshakes, ages],
};

export function generateArithmetic(r: Rng, difficulty: number): GeneratedQuestion {
  const p = r.pick(BY_LEVEL[difficulty])(r);
  if (p.textAnswer) {
    const { options, answer } = buildOptions(r, p.textAnswer[0], p.textAnswer.slice(1), (v) => ({ text: v }), (v) => v);
    return {
      category: "ARITHMETIC_REASONING",
      difficulty,
      stem: p.stem,
      options,
      answer,
      explanation: p.explanation,
      tags: [p.tag],
      signature: `AR|${p.stem}`,
    };
  }
  if (!Number.isInteger(p.answer)) throw new Error("non-integer");
  const fmt = (v: number) => (p.unit === "₹" ? (v < 0 ? `−₹${-v}` : `₹${v}`) : p.unit === "%" || p.unit === "°" ? `${v}${p.unit}` : p.unit ? `${v} ${p.unit}` : String(v));
  const { options, answer } = buildOptions(r, p.answer, numberDistractors(r, p.answer, p.hints.map((h) => Math.round(h))), (v) => ({ text: fmt(v) }));
  return {
    category: "ARITHMETIC_REASONING",
    difficulty,
    stem: p.stem,
    options,
    answer,
    explanation: p.explanation,
    tags: [p.tag],
    signature: `AR|${p.stem}`,
  };
}
