import { Rng, buildOptions } from "../rng";
import type { Fill, GeneratedQuestion, MatrixCell, ShapeKind } from "../types";

const SHAPES: ShapeKind[] = ["circle", "square", "triangle", "diamond", "pentagon", "hexagon", "star", "cross"];
const FILLS: Fill[] = ["none", "solid", "striped", "dotted"];
const ROTATABLE: ShapeKind[] = ["triangle", "arrow", "pentagon", "star"]; // rotation is visible

type Attr = "shape" | "count" | "fill" | "size" | "rotation";
type RuleKind = "constant-row" | "progression" | "latin" | "constant-all";

interface Rule {
  attr: Attr;
  kind: RuleKind;
  describe: string;
}

/**
 * Build a 3x3 matrix where each attribute follows a row-wise rule:
 *  - constant-all: same value everywhere
 *  - constant-row: each row has its own value, constant across the row
 *  - progression: value steps by a fixed amount across each row
 *  - latin: each row contains the same three values in a different order (Latin square)
 * Every rule fully determines the missing cell (row 3, col 3), so the answer is unique:
 * any distractor that changes one attribute breaks exactly one rule.
 */
export function generateMatrix(r: Rng, difficulty: number): GeneratedQuestion {
  const active: Attr[] = r.shuffle<Attr>(["shape", "count", "fill", "size", "rotation"]).slice(0, difficulty <= 1 ? 1 : difficulty <= 2 ? 2 : difficulty === 3 ? 3 : 4);
  const rules: Rule[] = [];
  const grid: MatrixCell[][] = Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => ({} as MatrixCell)));

  const set = (attr: Attr, values: (number | string)[][]) => {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) (grid[i][j] as unknown as Record<string, unknown>)[attr] = values[i][j];
  };
  const latinOf = <T,>(vals: T[]): T[][] => {
    // a cyclic Latin square, rows shuffled with a random direction
    const dir = r.bool() ? 1 : 2;
    return [0, 1, 2].map((i) => [0, 1, 2].map((j) => vals[(j + i * dir) % 3]));
  };

  // pick a shape family that keeps rotation meaningful
  const baseShape: ShapeKind = active.includes("rotation") && !active.includes("shape") ? r.pick(ROTATABLE) : r.pick(SHAPES);

  // shape
  if (active.includes("shape")) {
    const vals = r.sample(active.includes("rotation") ? ROTATABLE : SHAPES, 3);
    if (difficulty >= 4 || r.bool(0.6)) {
      set("shape", latinOf(vals));
      rules.push({ attr: "shape", kind: "latin", describe: `each row contains one ${vals.join(", one ")}` });
    } else {
      set("shape", [0, 1, 2].map((i) => [vals[i], vals[i], vals[i]]));
      rules.push({ attr: "shape", kind: "constant-row", describe: "the shape is the same across each row" });
    }
  } else set("shape", [0, 1, 2].map(() => [baseShape, baseShape, baseShape]));

  // count
  if (active.includes("count")) {
    if (r.bool(0.55)) {
      const starts = [r.int(1, 2), r.int(1, 2), r.int(1, 2)];
      const step = 1;
      set("count", starts.map((s) => [s, s + step, s + 2 * step]));
      rules.push({ attr: "count", kind: "progression", describe: "the number of figures increases by one from left to right" });
    } else {
      const vals = r.sample([1, 2, 3, 4], 3);
      set("count", latinOf(vals));
      rules.push({ attr: "count", kind: "latin", describe: `each row contains groups of ${vals.join(", ")} figures` });
    }
  } else {
    const c = r.int(1, 2);
    set("count", [0, 1, 2].map(() => [c, c, c]));
  }

  // fill
  if (active.includes("fill")) {
    const vals = r.sample(FILLS, 3);
    if (r.bool(0.65)) {
      set("fill", latinOf(vals));
      rules.push({ attr: "fill", kind: "latin", describe: `each row uses each of the fills ${vals.join(", ")} once` });
    } else {
      set("fill", [0, 1, 2].map((i) => [vals[i], vals[i], vals[i]]));
      rules.push({ attr: "fill", kind: "constant-row", describe: "the fill is the same across each row" });
    }
  } else {
    const f = r.pick(FILLS);
    set("fill", [0, 1, 2].map(() => [f, f, f]));
  }

  // size
  if (active.includes("size")) {
    if (r.bool(0.5)) {
      set("size", [0, 1, 2].map(() => [0, 1, 2]));
      rules.push({ attr: "size", kind: "progression", describe: "the figures grow from small to large across each row" });
    } else {
      set("size", latinOf([0, 1, 2]));
      rules.push({ attr: "size", kind: "latin", describe: "each row contains one small, one medium and one large size" });
    }
  } else set("size", [0, 1, 2].map(() => [1, 1, 1]));

  // rotation
  if (active.includes("rotation")) {
    const step = r.pick([45, 90]);
    const start = r.pick([0, 45, 90]);
    set("rotation", [0, 1, 2].map((i) => [0, 1, 2].map((j) => (start + i * 0 + j * step) % 360)));
    rules.push({ attr: "rotation", kind: "progression", describe: `each figure turns ${step}° clockwise from left to right` });
  } else set("rotation", [0, 1, 2].map(() => [0, 0, 0]));

  // rotation is only visible on rotatable shapes
  if (active.includes("rotation")) {
    for (const row of grid) for (const c of row) if (!ROTATABLE.includes(c.shape)) throw new Error("rotation on symmetric shape");
  }
  // Size steps need count small enough to fit
  for (const row of grid) for (const c of row) if (c.count > 4) throw new Error("too many");

  const correct = grid[2][2];
  // distractors: change exactly one attribute (sometimes two for hard items)
  const mutate = (cell: MatrixCell, attr: Attr): MatrixCell => {
    const c = { ...cell };
    if (attr === "shape") c.shape = r.pick((active.includes("rotation") ? ROTATABLE : SHAPES).filter((s) => s !== cell.shape));
    if (attr === "count") c.count = r.pick([1, 2, 3, 4].filter((v) => v !== cell.count));
    if (attr === "fill") c.fill = r.pick(FILLS.filter((v) => v !== cell.fill));
    if (attr === "size") c.size = r.pick([0, 1, 2].filter((v) => v !== cell.size));
    if (attr === "rotation") c.rotation = (cell.rotation + r.pick([45, 90, 180, 270])) % 360;
    return c;
  };
  // Prefer distractors that alter the active (rule-governed) attributes, using
  // values seen elsewhere in the matrix so they look plausible.
  const distractors: MatrixCell[] = [];
  const seenInGrid = grid.flat().slice(0, 8);
  for (const a of r.shuffle(active)) distractors.push(mutate(correct, a));
  for (const g of r.shuffle(seenInGrid)) distractors.push({ ...g });
  for (let i = 0; i < 6; i++) distractors.push(mutate(mutate(correct, r.pick(active)), r.pick<Attr>(["shape", "count", "fill"])));
  for (let i = 0; i < 6; i++) distractors.push(mutate(correct, r.pick<Attr>(["count", "fill", "size"])));
  const valid = distractors.filter((d) => !(active.includes("rotation") && !ROTATABLE.includes(d.shape)));
  const key = (c: MatrixCell) => `${c.shape}|${c.count}|${c.fill}|${c.size}|${ROTATABLE.includes(c.shape) ? c.rotation % 360 : 0}`;
  const { options, answer } = buildOptions(r, correct, valid, (v) => ({ figure: { kind: "cell", cell: v } }), key);

  const cells = grid.flat().map((c, i) => (i === 8 ? null : c));
  return {
    category: "ABSTRACT_MATRIX",
    difficulty,
    stem: "Which figure completes the matrix? Look for the rules that run along each row.",
    figure: { kind: "matrix", cells },
    options,
    answer,
    explanation: `Rules: ${rules.map((x) => x.describe).join("; ")}. Only one option satisfies every rule.`,
    tags: ["matrix", ...rules.map((x) => `${x.attr}:${x.kind}`)],
    signature: `AM|${cells.map((c) => (c ? key(c) : "?")).join("/")}`,
  };
}
