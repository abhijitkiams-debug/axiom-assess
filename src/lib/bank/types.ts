export const CATEGORIES = [
  "NUMERICAL_SERIES",
  "ARITHMETIC_REASONING",
  "LOGICAL_DEDUCTION",
  "ABSTRACT_MATRIX",
  "VERBAL_REASONING",
  "CODING_DECODING",
  "SPATIAL_REASONING",
  "PATTERN_RECOGNITION",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  NUMERICAL_SERIES: "Numerical Series",
  ARITHMETIC_REASONING: "Quantitative Reasoning",
  LOGICAL_DEDUCTION: "Logical Deduction",
  ABSTRACT_MATRIX: "Abstract Matrices",
  VERBAL_REASONING: "Verbal Reasoning",
  CODING_DECODING: "Coding & Decoding",
  SPATIAL_REASONING: "Spatial Reasoning",
  PATTERN_RECOGNITION: "Pattern Recognition",
};

export const CATEGORY_BLURB: Record<Category, string> = {
  NUMERICAL_SERIES: "Inductive reasoning over number sequences",
  ARITHMETIC_REASONING: "Applied quantitative problem solving",
  LOGICAL_DEDUCTION: "Syllogisms, ordering, truth-teller and propositional logic",
  ABSTRACT_MATRIX: "Non-verbal fluid reasoning over figural matrices",
  VERBAL_REASONING: "Analogies, vocabulary and semantic classification",
  CODING_DECODING: "Rule discovery and symbolic transformation",
  SPATIAL_REASONING: "Mental rotation and mirror transformations",
  PATTERN_RECOGNITION: "Letter series, odd-one-out and number grids",
};

/* ---------- Figures ---------- */
export type ShapeKind = "circle" | "square" | "triangle" | "diamond" | "pentagon" | "hexagon" | "star" | "cross" | "arrow";
export type Fill = "none" | "solid" | "striped" | "dotted";

/** One cell of an abstract matrix: `count` copies of a shape. */
export interface MatrixCell {
  shape: ShapeKind;
  count: number;
  fill: Fill;
  size: number; // 0 small, 1 medium, 2 large
  rotation: number; // degrees
}
/** A polyomino on a grid with a marked cell, used for spatial items. */
export interface GridFigure {
  n: number; // grid size n x n
  cells: [number, number][]; // [row, col]
  marker: [number, number]; // a cell (from `cells`) holding a dot, breaks symmetry
}

export type Figure =
  | { kind: "matrix"; cells: (MatrixCell | null)[] } // 9 cells, null = missing
  | { kind: "cell"; cell: MatrixCell }
  | { kind: "grid"; grid: GridFigure; label?: string };

export interface QOption {
  id: string;
  text?: string;
  figure?: Figure;
}

export interface GeneratedQuestion {
  category: Category;
  difficulty: number; // 1..5
  stem: string;
  figure?: Figure;
  options: QOption[];
  answer: string;
  explanation: string;
  tags: string[];
  /** canonical signature used for de-duplication */
  signature: string;
}
