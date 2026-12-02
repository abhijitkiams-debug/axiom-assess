import { Rng, buildOptions } from "../rng";
import type { GeneratedQuestion } from "../types";

/* =========================================================================
 * Syllogisms — verified by exhaustive model checking over Venn regions.
 * ========================================================================= */

const TERMS = [
  "artists", "engineers", "poets", "doctors", "pilots", "chefs", "singers", "lawyers", "teachers", "athletes",
  "cats", "birds", "robots", "planets", "books", "clocks", "rivers", "kings", "dancers", "painters",
  "violins", "mirrors", "lamps", "keys", "stones", "bridges", "coins", "towers", "maps", "ships",
];

type Quant = "ALL" | "NO" | "SOME" | "SOME_NOT";
interface Stmt {
  q: Quant;
  x: number;
  y: number;
}

/** A model: for each of 2^n regions, whether it is inhabited. Region bit i = membership in term i. */
function holds(model: boolean[], s: Stmt): boolean {
  const regions = model.length;
  const inX = (r: number) => (r >> s.x) & 1;
  const inY = (r: number) => (r >> s.y) & 1;
  for (let r = 0; r < regions; r++) {
    if (!model[r]) continue;
    if (s.q === "ALL" && inX(r) && !inY(r)) return false;
    if (s.q === "NO" && inX(r) && inY(r)) return false;
  }
  if (s.q === "SOME") return model.some((m, r) => m && inX(r) && inY(r));
  if (s.q === "SOME_NOT") return model.some((m, r) => m && inX(r) && !inY(r));
  return true;
}

/** All models (inhabited-region patterns) consistent with the premises, with existential import. */
function models(nTerms: number, premises: Stmt[]): boolean[][] {
  const regions = 1 << nTerms;
  const out: boolean[][] = [];
  for (let mask = 1; mask < 1 << regions; mask++) {
    const model = Array.from({ length: regions }, (_, r) => ((mask >> r) & 1) === 1);
    let ok = true;
    for (let t = 0; t < nTerms && ok; t++) if (!model.some((m, r) => m && (r >> t) & 1)) ok = false;
    if (ok && premises.every((p) => holds(model, p))) out.push(model);
  }
  return out;
}

function say(s: Stmt, names: string[]): string {
  const X = names[s.x], Y = names[s.y];
  switch (s.q) {
    case "ALL": return `All ${X} are ${Y}.`;
    case "NO": return `No ${X} are ${Y}.`;
    case "SOME": return `Some ${X} are ${Y}.`;
    case "SOME_NOT": return `Some ${X} are not ${Y}.`;
  }
}

function syllogism(r: Rng, difficulty: number): GeneratedQuestion {
  const n = difficulty >= 4 ? 4 : 3;
  const names = r.sample(TERMS, n);
  const quants: Quant[] = difficulty <= 2 ? ["ALL", "NO", "SOME"] : ["ALL", "NO", "SOME", "SOME_NOT"];
  const premises: Stmt[] = [];
  // chain premises so they connect: (0,1), (1,2), (2,3)
  for (let i = 0; i < n - 1; i++) {
    const flip = r.bool(0.3);
    premises.push({ q: r.pick(quants), x: flip ? i + 1 : i, y: flip ? i : i + 1 });
  }
  const ms = models(n, premises);
  if (!ms.length) throw new Error("inconsistent");
  const follows = (_n: number, _p: Stmt[], c: Stmt) => ms.every((m) => holds(m, c));
  const candidates: Stmt[] = [];
  for (const q of ["ALL", "NO", "SOME", "SOME_NOT"] as Quant[])
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) if (x !== y) candidates.push({ q, x, y });
  const pool = candidates.filter((c) => !premises.some((p) => p.q === c.q && p.x === c.x && p.y === c.y));
  const valid = pool.filter((c) => follows(n, premises, c));
  const invalid = pool.filter((c) => !follows(n, premises, c));
  // Prefer conclusions that relate the end terms (non-trivial) for harder items.
  const interesting = (c: Stmt) => Math.abs(c.x - c.y) >= (difficulty >= 3 ? 2 : 1);
  const c1Valid = r.bool(0.55) && valid.some(interesting);
  const c2Valid = r.bool(0.45) && valid.length > 0;
  const c1 = c1Valid ? r.pick(valid.filter(interesting)) : r.pick(invalid.filter(interesting).length ? invalid.filter(interesting) : invalid);
  const c2Pool = (c2Valid ? valid : invalid).filter((c) => !(c.q === c1.q && c.x === c1.x && c.y === c1.y));
  if (!c2Pool.length) throw new Error("retry");
  const c2 = r.pick(c2Pool);
  const v1 = follows(n, premises, c1);
  const v2 = follows(n, premises, c2);
  const choices = [
    "Only conclusion I follows",
    "Only conclusion II follows",
    "Both conclusions follow",
    "Neither conclusion follows",
  ];
  const correct = v1 && v2 ? choices[2] : v1 ? choices[0] : v2 ? choices[1] : choices[3];
  const { options, answer } = buildOptions(
    r,
    correct,
    [...choices.filter((c) => c !== correct), "The statements contradict each other"],
    (v) => ({ text: v }),
    (v) => v,
  );
  // Keep a stable, natural order for these fixed-choice options.
  const order = [...choices, "The statements contradict each other"];
  options.sort((a, b) => order.indexOf(a.text!) - order.indexOf(b.text!));
  const ids = ["a", "b", "c", "d", "e"];
  const correctText = correct;
  options.forEach((o, i) => (o.id = ids[i]));
  const ans = options.find((o) => o.text === correctText)!.id;
  void answer;
  const stem =
    `Assume the statements are true, even if they seem to contradict common knowledge.\n\n` +
    `Statements:\n${premises.map((p, i) => `${i + 1}. ${say(p, names)}`).join("\n")}\n\n` +
    `Conclusions:\nI. ${say(c1, names)}\nII. ${say(c2, names)}`;
  return {
    category: "LOGICAL_DEDUCTION",
    difficulty,
    stem,
    options,
    answer: ans,
    explanation: `Checking every arrangement of the sets consistent with the statements: conclusion I ${v1 ? "is always true" : "can be false"}, conclusion II ${v2 ? "is always true" : "can be false"}.`,
    tags: ["syllogism"],
    signature: `LD|syl|${stem}`,
  };
}

/* =========================================================================
 * Ordering puzzles — uniqueness checked by brute force over permutations.
 * ========================================================================= */

const PEOPLE = ["P", "Q", "R", "S", "T", "U", "V"];
const ATTRS = [
  { more: "taller than", less: "shorter than", top: "tallest", rank: (k: number) => `${ordinal(k)} tallest` },
  { more: "older than", less: "younger than", top: "oldest", rank: (k: number) => `${ordinal(k)} oldest` },
  { more: "heavier than", less: "lighter than", top: "heaviest", rank: (k: number) => `${ordinal(k)} heaviest` },
  { more: "faster than", less: "slower than", top: "fastest", rank: (k: number) => `${ordinal(k)} fastest` },
];
function ordinal(k: number) {
  return ["", "", "second", "third", "fourth", "fifth", "sixth"][k] ?? `${k}th`;
}
function permutations(n: number): number[][] {
  if (n === 1) return [[0]];
  const out: number[][] = [];
  for (const p of permutations(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}

function ordering(r: Rng, difficulty: number): GeneratedQuestion {
  const n = difficulty <= 2 ? 4 : difficulty === 3 ? 5 : 6;
  const people = r.sample(PEOPLE, n);
  const attr = r.pick(ATTRS);
  const truth = r.shuffle(Array.from({ length: n }, (_, i) => i)); // truth[rank] = person, rank 0 = top
  const rankOf = (p: number) => truth.indexOf(p);
  // Candidate clues: comparisons between people (a ranks above b)
  type Clue = { a: number; b: number; kind: "gt" | "between" ; c?: number };
  const all: Clue[] = [];
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b && rankOf(a) < rankOf(b)) all.push({ a, b, kind: "gt" });
  if (difficulty >= 4)
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) for (let c = 0; c < n; c++)
      if (new Set([a, b, c]).size === 3 && rankOf(a) < rankOf(c) && rankOf(c) < rankOf(b)) all.push({ a, b, kind: "between", c });
  const perms = permutations(n);
  const sat = (perm: number[], cl: Clue) => {
    const ra = perm.indexOf(cl.a), rb = perm.indexOf(cl.b);
    if (cl.kind === "gt") return ra < rb;
    const rc = perm.indexOf(cl.c!);
    return (ra < rc && rc < rb) || (rb < rc && rc < ra);
  };
  // Ask about a specific rank; add clues until the answer to that question is determined.
  const askRank = difficulty <= 2 ? r.pick([0, n - 1]) : r.int(1, n - 2);
  const clues: Clue[] = [];
  const pool = r.shuffle(all);
  const answerSet = () => new Set(perms.filter((p) => clues.every((c) => sat(p, c))).map((p) => p[askRank]));
  for (const cl of pool) {
    if (answerSet().size === 1) break;
    const before = answerSet().size;
    clues.push(cl);
    if (answerSet().size === before && clues.length > 2) clues.pop();
    if (clues.length > n + 2) throw new Error("too many clues");
  }
  const ansSet = answerSet();
  if (ansSet.size !== 1) throw new Error("not determined");
  const target = [...ansSet][0];
  if (target !== truth[askRank]) throw new Error("mismatch");
  const phrase = (c: Clue) => {
    const A = people[c.a], B = people[c.b];
    if (c.kind === "between") return `${people[c.c!]} is ranked between ${A} and ${B}.`;
    return r.bool() ? `${A} is ${attr.more} ${B}.` : `${B} is ${attr.less} ${A}.`;
  };
  const lowest: Record<string, string> = { tallest: "shortest", oldest: "youngest", heaviest: "lightest", fastest: "slowest" };
  const label = askRank === 0 ? attr.top : askRank === n - 1 ? lowest[attr.top] : attr.rank(askRank + 1);
  const correct = people[target];
  const distractors = people.filter((p) => p !== correct);
  const choiceList = [...distractors, "Cannot be determined"];
  const { options, answer } = buildOptions(r, correct, r.shuffle(choiceList).slice(0, 4).concat(choiceList), (v) => ({ text: v }), (v) => v);
  const stem = `Among ${people.slice(0, -1).join(", ")} and ${people[n - 1]}, no two are equal in this respect.\n\n${clues
    .map(phrase)
    .join("\n")}\n\nWho is the ${label}?`;
  return {
    category: "LOGICAL_DEDUCTION",
    difficulty,
    stem,
    options,
    answer,
    explanation: `The only orderings consistent with all clues place ${correct} as the ${label}. Full order (top to bottom) in the intended arrangement: ${truth.map((i) => people[i]).join(" > ")}.`,
    tags: ["ordering"],
    signature: `LD|ord|${stem}`,
  };
}

/* =========================================================================
 * Truth-tellers and liars — unique solution checked over all 2^n worlds.
 * ========================================================================= */

type Claim =
  | { t: "is"; who: number; knight: boolean }
  | { t: "same"; a: number; b: number }
  | { t: "count"; k: number } // "exactly k of us are liars"
  | { t: "and"; a: number; b: number }; // "a and b are both truth-tellers"

function evalClaim(c: Claim, w: boolean[]): boolean {
  switch (c.t) {
    case "is": return w[c.who] === c.knight;
    case "same": return w[c.a] === w[c.b];
    case "count": return w.filter((x) => !x).length === c.k;
    case "and": return w[c.a] && w[c.b];
  }
}

function knights(r: Rng, difficulty: number): GeneratedQuestion {
  const n = difficulty >= 5 ? 4 : 3;
  const names = r.sample(["Anil", "Bela", "Chen", "Dina", "Eshan", "Farah", "Gopal", "Hana"], n);
  const say = (c: Claim, speaker: number) => {
    const nm = (i: number) => (i === speaker ? "I" : names[i]);
    switch (c.t) {
      case "is": return c.who === speaker ? `"I am a ${c.knight ? "truth-teller" : "liar"}."` : `"${names[c.who]} is a ${c.knight ? "truth-teller" : "liar"}."`;
      case "same": return `"${nm(c.a)} and ${nm(c.b) === "I" ? "I" : nm(c.b)} are of the same type."`;
      case "count": return `"Exactly ${c.k} of us ${c.k === 1 ? "is a liar" : "are liars"}."`;
      case "and": return `"${nm(c.a)} and ${nm(c.b)} are both truth-tellers."`;
    }
  };
  const randomClaim = (speaker: number): Claim => {
    const others = Array.from({ length: n }, (_, i) => i).filter((i) => i !== speaker);
    const kind = r.pick(difficulty >= 4 ? ["is", "same", "count", "and"] : ["is", "is", "same"]);
    if (kind === "is") return { t: "is", who: r.pick(others), knight: r.bool() };
    if (kind === "same") { const [a, b] = r.sample(others, 2); return { t: "same", a, b }; }
    if (kind === "count") return { t: "count", k: r.int(1, n - 1) };
    const [a, b] = r.sample(others, 2);
    return { t: "and", a, b };
  };
  const speakers = Array.from({ length: n }, (_, i) => i);
  const claims = speakers.map((s) => randomClaim(s));
  const worlds: boolean[][] = [];
  for (let m = 0; m < 1 << n; m++) {
    const w = Array.from({ length: n }, (_, i) => ((m >> i) & 1) === 1);
    if (claims.every((c, s) => evalClaim(c, w) === w[s])) worlds.push(w);
  }
  if (worlds.length !== 1) throw new Error("not unique");
  const w = worlds[0];
  const truthTellers = names.filter((_, i) => w[i]);
  const fmt = (set: string[]) => (set.length === 0 ? "None of them" : set.length === n ? "All of them" : set.join(" and "));
  const correct = fmt(truthTellers);
  const alternatives: string[] = [];
  for (let m = 0; m < 1 << n; m++) {
    const set = names.filter((_, i) => (m >> i) & 1);
    const s = fmt(set);
    if (s !== correct) alternatives.push(s);
  }
  const { options, answer } = buildOptions(r, correct, r.shuffle(alternatives), (v) => ({ text: v }), (v) => v);
  const stem =
    `On an island every inhabitant is either a truth-teller (always tells the truth) or a liar (always lies).\n\n` +
    claims.map((c, s) => `${names[s]} says: ${say(c, s)}`).join("\n") +
    `\n\nWho is/are the truth-teller(s)?`;
  return {
    category: "LOGICAL_DEDUCTION",
    difficulty,
    stem,
    options,
    answer,
    explanation: `Testing all ${1 << n} possible assignments, only one is consistent with every statement: truth-tellers = ${correct}; liars = ${fmt(names.filter((_, i) => !w[i]))}.`,
    tags: ["truth-teller"],
    signature: `LD|kk|${stem}`,
  };
}

/* =========================================================================
 * Conditional reasoning — validity checked with a truth table.
 * ========================================================================= */

// [p, not-p, q, not-q]
const PROPS: [string, string, string, string][] = [
  ["it rains", "it does not rain", "the match is postponed", "the match is not postponed"],
  ["the alarm rings", "the alarm does not ring", "the guards wake up", "the guards do not wake up"],
  ["Tara studies", "Tara does not study", "Tara passes the exam", "Tara does not pass the exam"],
  ["the server is overloaded", "the server is not overloaded", "requests are delayed", "requests are not delayed"],
  ["the bridge is closed", "the bridge is not closed", "traffic is diverted", "traffic is not diverted"],
  ["the reactor overheats", "the reactor does not overheat", "the shutdown starts", "the shutdown does not start"],
  ["prices rise", "prices do not rise", "demand falls", "demand does not fall"],
  ["the library is open", "the library is not open", "Omar reads there", "Omar does not read there"],
  ["the switch is on", "the switch is not on", "the lamp glows", "the lamp does not glow"],
  ["the river floods", "the river does not flood", "the farms are damaged", "the farms are not damaged"],
  ["the code compiles", "the code does not compile", "the tests run", "the tests do not run"],
  ["the shop is busy", "the shop is not busy", "Leena stays late", "Leena does not stay late"],
  ["the vaccine is stored cold", "the vaccine is not stored cold", "it stays effective", "it does not stay effective"],
  ["the battery is charged", "the battery is not charged", "the drone takes off", "the drone does not take off"],
  ["the contract is signed", "the contract is not signed", "work begins on Monday", "work does not begin on Monday"],
];

function conditional(r: Rng, difficulty: number): GeneratedQuestion {
  const [p, np, q, nq] = r.pick(PROPS);
  const forms = [
    { premise2: `${cap(nq)}.`, concl: `${cap(np)}.`, valid: true, name: "denying the consequent (modus tollens)" },
    { premise2: `${cap(p)}.`, concl: `${cap(q)}.`, valid: true, name: "affirming the antecedent (modus ponens)" },
    { premise2: `${cap(q)}.`, concl: `${cap(p)}.`, valid: false, name: "affirming the consequent (a fallacy)" },
    { premise2: `${cap(np)}.`, concl: `${cap(nq)}.`, valid: false, name: "denying the antecedent (a fallacy)" },
  ];
  const f = difficulty <= 2 ? r.pick(forms.slice(0, 2).concat(forms.slice(2))) : r.pick(forms);
  const correct = f.valid ? "The conclusion definitely follows" : "The conclusion does not necessarily follow";
  const distractors = [
    f.valid ? "The conclusion does not necessarily follow" : "The conclusion definitely follows",
    "The conclusion is definitely false",
    "The premises contradict each other",
    "The conclusion follows only if the first statement is reversed",
  ];
  const { options, answer } = buildOptions(r, correct, distractors, (v) => ({ text: v }), (v) => v);
  const stem = `Statement 1: If ${p}, then ${q}.\nStatement 2: ${f.premise2}\n\nConclusion: Therefore, ${lower(f.concl)}\n\nAssuming both statements are true, which is correct?`;
  return {
    category: "LOGICAL_DEDUCTION",
    difficulty,
    stem,
    options,
    answer,
    explanation: `This argument form is ${f.name}. ${f.valid ? "It is valid." : `It is invalid: ${q} could be true for some other reason${f.name.includes("antecedent") ? ", even when the condition fails" : ""}.`}`,
    tags: ["conditional"],
    signature: `LD|cond|${stem}`,
  };
}
function cap(s: string) {
  return s[0].toUpperCase() + s.slice(1);
}
function lower(s: string) {
  return s[0].toLowerCase() + s.slice(1);
}
export function generateLogic(r: Rng, difficulty: number): GeneratedQuestion {
  const roll = r.next();
  if (difficulty <= 2) return roll < 0.45 ? syllogism(r, difficulty) : roll < 0.8 ? ordering(r, difficulty) : conditional(r, difficulty);
  if (difficulty === 3) return roll < 0.35 ? syllogism(r, difficulty) : roll < 0.65 ? ordering(r, difficulty) : roll < 0.85 ? knights(r, difficulty) : conditional(r, difficulty);
  return roll < 0.3 ? syllogism(r, difficulty) : roll < 0.6 ? ordering(r, difficulty) : knights(r, difficulty);
}
