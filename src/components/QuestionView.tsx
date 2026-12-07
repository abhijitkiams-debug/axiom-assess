import Figure from "./Figure";
import Stem from "./Stem";
import type { Figure as FigureSpec, QOption } from "@/lib/bank/types";

/** Read-only rendering of a question; marks the answer when provided. */
export default function QuestionView({ id, stem, figure, options, answer, compact }: { id: string; stem: string; figure?: unknown; options: QOption[]; answer?: string; compact?: boolean }) {
  return (
    <div>
      <Stem text={stem} className={`space-y-2 leading-relaxed text-ink-800 ${compact ? "text-sm" : "text-[15px]"}`} />
      {figure ? (
        <div className="mt-4 rounded-xl bg-ink-50 p-4">
          <Figure spec={figure as FigureSpec} size={compact ? 150 : 210} uid={`q-${id}`} />
        </div>
      ) : null}
      <ol className={`mt-4 grid gap-2 ${options.some((o) => o.figure) ? "grid-cols-5" : "sm:grid-cols-2"}`}>
        {options.map((o) => (
          <li key={o.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${o.id === answer ? "border-mint-500 bg-emerald-50" : "border-ink-100 bg-white"}`}>
            <span className="font-mono text-xs font-semibold uppercase text-ink-400">{o.id}</span>
            {o.figure ? <Figure spec={o.figure} size={64} uid={`q-${id}-${o.id}`} /> : <span>{o.text}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
