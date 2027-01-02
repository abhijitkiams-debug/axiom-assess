import Link from "@/components/Link";
import { showDay } from "@/lib/people/fields";
import type { FigureRow } from "@/lib/home/figures";
import { howLate, type Row } from "@/lib/home/lines";
import { Badge } from "./ui";

const LI = "flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm";

/** Things that wait: what it is, who has it, since or until when, and how late. `kind`: which line each belongs to, where several stand together. */
export const OpenRows = ({ rows }: { rows: (Row & { kind?: string })[] }) => (
  <ul className="divide-y divide-ink-100">
    {rows.map((r) => (
      <li key={`${r.kind ?? ""} ${r.id}`} className={LI}>
        <span className="min-w-0 break-words"><Link href={r.href} className="font-semibold text-ink-900 hover:underline">{r.what}</Link> <span className="text-ink-500">{[r.kind, r.detail].filter(Boolean).join(" · ")}</span></span>
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-ink-600">
          {r.who && r.who !== r.what && <span>With {r.who}</span>}
          <span>{r.word} {showDay(r.since)}</span>
          {r.late && <Badge tone="red">{howLate(r)}</Badge>}
        </span>
      </li>
    ))}
  </ul>
);

export const FigureRows = ({ rows }: { rows: FigureRow[] }) => (
  <ul className="divide-y divide-ink-100">
    {rows.map((r) => (
      <li key={r.id} className={LI}>
        <span className="min-w-0 break-words"><Link href={r.href} className="font-semibold text-ink-900 hover:underline">{r.what}</Link> <span className="text-ink-500">{r.detail}</span></span>
        <span className="flex flex-wrap items-baseline gap-x-3 text-ink-600">{r.note && <span>{r.note}</span>}{r.on && <span>{showDay(r.on)}</span>}</span>
      </li>
    ))}
  </ul>
);
