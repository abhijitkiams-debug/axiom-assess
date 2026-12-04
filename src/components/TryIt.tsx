"use client";
// Landing page "Try 3 questions" (specs/features/landing-pilot FR-3). Scored in the browser; nothing is sent.
import { useEffect, useState } from "react";
import Figure from "@/components/Figure";
import type { Figure as FigureSpec, MatrixCell } from "@/lib/bank/types";

const SECONDS = 90;
const cell = (shape: MatrixCell["shape"], count: number, fill: MatrixCell["fill"]): MatrixCell => ({ shape, count, fill, size: 1, rotation: 0 });
const matrix: FigureSpec = {
  kind: "matrix",
  cells: [
    cell("triangle", 1, "none"), cell("triangle", 2, "striped"), cell("triangle", 3, "solid"),
    cell("circle", 1, "striped"), cell("circle", 2, "solid"), cell("circle", 3, "none"),
    cell("hexagon", 1, "solid"), cell("hexagon", 2, "none"), null,
  ],
};

type Q = { area: string; stem: string; figure?: FigureSpec; options: { label: string; cell?: MatrixCell }[]; answer: number };
const QUESTIONS: Q[] = [
  {
    area: "Abstract matrices",
    stem: "Which figure completes the grid?",
    figure: matrix,
    options: [cell("hexagon", 2, "striped"), cell("circle", 3, "striped"), cell("hexagon", 3, "striped"), cell("hexagon", 3, "solid"), cell("triangle", 3, "none")].map((c, i) => ({ label: String.fromCharCode(65 + i), cell: c })),
    answer: 2,
  },
  { area: "Number series", stem: "What comes next?  2, 6, 12, 20, 30, …", options: ["36", "40", "42", "44", "48"].map((label) => ({ label })), answer: 2 },
  { area: "Verbal reasoning", stem: "Book is to reading as fork is to …", options: ["drawing", "writing", "eating", "stirring", "cooking"].map((label) => ({ label })), answer: 2 },
];

export default function TryIt() {
  const [stage, setStage] = useState<"intro" | "quiz" | "done">("intro");
  const [i, setI] = useState(0);
  const [picks, setPicks] = useState<number[]>([]);
  const [left, setLeft] = useState(SECONDS);

  useEffect(() => {
    if (stage !== "quiz") return;
    const t = window.setInterval(() => setLeft((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [stage]);
  useEffect(() => { if (stage === "quiz" && left === 0) setStage("done"); }, [left, stage]);

  const start = () => { setPicks([]); setI(0); setLeft(SECONDS); setStage("quiz"); };
  const pick = (n: number) => {
    const next = [...picks, n];
    setPicks(next);
    if (i + 1 < QUESTIONS.length) setI(i + 1);
    else setStage("done");
  };
  const score = picks.filter((p, k) => p === QUESTIONS[k].answer).length;
  const q = QUESTIONS[i];

  return (
    <div className="card p-6 shadow-lift md:p-8">
      {stage === "intro" && (
        <div className="py-6 text-center">
          <p className="font-display text-2xl font-semibold">Three questions. Ninety seconds.</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-ink-500">The same kind your candidates will see. No sign-up, and nothing leaves your browser.</p>
          <button className="btn-primary mt-6 px-6 py-3" onClick={start}>Start the 3 questions</button>
        </div>
      )}

      {stage === "quiz" && (
        <div>
          <div className="mb-5 flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold uppercase tracking-wider text-ink-500">Question {i + 1} of {QUESTIONS.length} · {q.area}</span>
            <span className="rounded-full bg-ink-900 px-3 py-1 font-mono tabular-nums text-white" aria-hidden="true">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
          </div>
          <p id={`tq-${i}`} className="mb-4 font-medium text-ink-800">{q.stem}</p>
          {q.figure && <div className="mb-4 flex justify-center rounded-xl bg-ink-50 p-4"><Figure spec={q.figure} size={200} uid="try-m" /></div>}
          <div role="radiogroup" aria-labelledby={`tq-${i}`} className={`grid gap-2 ${q.options[0].cell ? "grid-cols-5" : "grid-cols-1 sm:grid-cols-5"}`}>
            {q.options.map((o, k) => (
              <button
                key={`${i}-${k}`}
                role="radio"
                aria-checked={false}
                aria-label={o.cell ? `Option ${o.label}` : o.label}
                onClick={() => pick(k)}
                className="min-h-11 rounded-lg border border-ink-200 bg-white p-1.5 text-sm font-semibold text-ink-800 transition hover:-translate-y-0.5 hover:border-brand-400 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 active:translate-y-0"
              >
                {o.cell ? <Figure spec={{ kind: "cell", cell: o.cell }} size={72} uid={`try-o${k}`} /> : o.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {stage === "done" && (
        <div className="py-6 text-center" role="status">
          <p className="font-display text-5xl font-semibold">{score} of 3</p>
          <p className="mx-auto mt-3 max-w-md text-ink-600">
            {left === 0 && picks.length < QUESTIONS.length ? "Time ran out. That’s how the real thing feels. " : `Done in ${SECONDS - left} seconds. `}
            A real test draws from 3,000 questions in eight areas, gives everyone a different set, and weighs each answer by how hard the question was.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <a href="#pilot" className="btn-primary px-6 py-3">Run a free pilot</a>
            <button className="btn-outline px-6 py-3" onClick={start}>Try again</button>
          </div>
        </div>
      )}
    </div>
  );
}
