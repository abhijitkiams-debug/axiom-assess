import { Rng, buildOptions } from "../rng";
import type { GeneratedQuestion, GridFigure } from "../types";

type P = [number, number];

function normalize(cells: P[], marker: P): GridFigure {
  const minR = Math.min(...cells.map((c) => c[0]));
  const minC = Math.min(...cells.map((c) => c[1]));
  const moved = cells.map(([a, b]) => [a - minR, b - minC] as P).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const n = Math.max(...moved.map((c) => Math.max(c[0], c[1]))) + 1;
  return { n, cells: moved, marker: [marker[0] - minR, marker[1] - minC] };
}
const key = (g: GridFigure) => `${g.cells.map((c) => c.join(",")).join(";")}|${g.marker.join(",")}`;

const rot90 = (g: GridFigure): GridFigure => normalize(g.cells.map(([r, c]) => [c, -r] as P), [g.marker[1], -g.marker[0]]);
const mirrorV = (g: GridFigure): GridFigure => normalize(g.cells.map(([r, c]) => [r, -c] as P), [g.marker[0], -g.marker[1]]); // reflect in vertical line
const mirrorH = (g: GridFigure): GridFigure => normalize(g.cells.map(([r, c]) => [-r, c] as P), [-g.marker[0], g.marker[1]]); // reflect in horizontal line
const rot = (g: GridFigure, k: number) => {
  let x = g;
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) x = rot90(x);
  return x;
};

/** Random connected polyomino with `size` cells. */
function polyomino(r: Rng, size: number): GridFigure {
  const cells: P[] = [[0, 0]];
  const has = (p: P) => cells.some((c) => c[0] === p[0] && c[1] === p[1]);
  let guard = 0;
  while (cells.length < size && guard++ < 500) {
    const [a, b] = r.pick(cells);
    const [da, db] = r.pick<P>([[1, 0], [-1, 0], [0, 1], [0, -1]]);
    const p: P = [a + da, b + db];
    if (!has(p)) cells.push(p);
  }
  const marker = r.pick(cells);
  const g = normalize(cells, marker);
  if (g.n > 4) throw new Error("too spread");
  return g;
}

/** All 8 symmetries must be distinct so every option is distinguishable. */
function isFullyAsymmetric(g: GridFigure): boolean {
  const all = new Set<string>();
  for (let k = 0; k < 4; k++) {
    all.add(key(rot(g, k)));
    all.add(key(rot(mirrorV(g), k)));
  }
  return all.size === 8;
}

const ROT_LABEL: Record<number, string> = { 1: "90° clockwise", 2: "180°", 3: "90° anticlockwise" };

export function generateSpatial(r: Rng, difficulty: number): GeneratedQuestion {
  const size = difficulty <= 1 ? 4 : difficulty === 2 ? 5 : difficulty === 3 ? 6 : difficulty === 4 ? 7 : 8;
  const g = polyomino(r, size);
  if (!isFullyAsymmetric(g)) throw new Error("symmetric");

  const variants = {
    r0: g,
    r1: rot(g, 1),
    r2: rot(g, 2),
    r3: rot(g, 3),
    m0: mirrorV(g),
    m1: rot(mirrorV(g), 1),
    m2: rot(mirrorV(g), 2),
    m3: rot(mirrorV(g), 3),
  };
  const kinds = difficulty <= 2 ? ["rotate", "mirror"] : difficulty === 3 ? ["rotate", "mirror", "odd"] : ["rotate", "odd", "compose", "compose"];
  const kind = r.pick(kinds);
  let stem: string, correct: GridFigure, distractors: GridFigure[], explanation: string, tag: string;

  if (kind === "rotate") {
    const k = difficulty <= 1 ? 2 : r.pick([1, 3]);
    correct = rot(g, k);
    distractors = r.shuffle([variants.m0, variants.m1, variants.m2, variants.m3, rot(g, k + 1), rot(g, k + 2), rot(g, k + 3)].filter((v) => key(v) !== key(g) || difficulty < 3));
    // rotations-of-the-mirror are the classic traps; keep at least two of them
    distractors.sort((a, b) => Number(key(b).length) - Number(key(a).length));
    distractors = r.shuffle(distractors);
    stem = `The figure is rotated ${ROT_LABEL[k]} in the plane of the page. Which option shows the result? (The dot marks one square.)`;
    explanation = `Rotating ${ROT_LABEL[k]} moves every square — including the marked one — around the centre. Options that are mirror images cannot be produced by any rotation.`;
    tag = "rotation";
  } else if (kind === "mirror") {
    const horizontal = r.bool();
    correct = horizontal ? mirrorH(g) : mirrorV(g);
    distractors = r.shuffle([horizontal ? mirrorV(g) : mirrorH(g), variants.r1, variants.r2, variants.r3, rot(correct, 1), rot(correct, 3)]);
    stem = `Which option is the mirror image of the figure when reflected in a ${horizontal ? "horizontal line placed below it" : "vertical line placed to its right"}?`;
    explanation = `A reflection in a ${horizontal ? "horizontal" : "vertical"} line flips the figure ${horizontal ? "top-to-bottom" : "left-to-right"} while keeping ${horizontal ? "left and right" : "top and bottom"} unchanged.`;
    tag = "reflection";
  } else if (kind === "odd") {
    const m = r.pick([variants.m0, variants.m1, variants.m2, variants.m3]);
    correct = m;
    distractors = r.shuffle([variants.r0, variants.r1, variants.r2, variants.r3]);
    stem = "Four of the options are the same figure rotated in the plane of the page. Which option is NOT a rotation of the figure shown?";
    explanation = "The odd option is a mirror image: no rotation can turn the figure into it, as the order of squares around the marked square is reversed.";
    tag = "odd-rotation";
  } else {
    const k = r.pick([1, 3]);
    const horizontal = r.bool();
    correct = horizontal ? mirrorH(rot(g, k)) : mirrorV(rot(g, k));
    distractors = r.shuffle(
      [rot(g, k), horizontal ? mirrorV(rot(g, k)) : mirrorH(rot(g, k)), rot(g, k + 2), variants.m0, variants.m1, variants.m2, variants.m3, variants.r2].filter((v) => key(v) !== key(correct)),
    );
    stem = `The figure is first rotated ${ROT_LABEL[k]}, and the result is then reflected in a ${horizontal ? "horizontal" : "vertical"} line. Which option shows the final figure?`;
    explanation = `Apply the steps in order: rotate ${ROT_LABEL[k]}, then flip ${horizontal ? "top-to-bottom" : "left-to-right"}. Doing the steps in the opposite order gives a different (wrong) figure.`;
    tag = "composite";
  }

  const { options, answer } = buildOptions(r, correct, distractors, (v) => ({ figure: { kind: "grid", grid: v } }), key);
  return {
    category: "SPATIAL_REASONING",
    difficulty,
    stem,
    figure: { kind: "grid", grid: g, label: "Figure" },
    options,
    answer,
    explanation,
    tags: [tag],
    signature: `SR|${kind}|${stem}|${key(g)}`,
  };
}
