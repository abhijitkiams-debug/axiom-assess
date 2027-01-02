import type { ReactNode } from "react";
import Link from "@/components/Link";
import { Badge, cx } from "@/components/ui";
import { showDay } from "@/lib/people/fields";
import type { HrEntry, OwnEntry } from "@/lib/people/story";

const SAID = { planned: "Planned", corrected: "Corrected since", undone: "Taken back" };

/** What happened, newest first: for HR with why, by whom and what can be done (`more`), for the person without. */
export default function Timeline<E extends OwnEntry | HrEntry>({ entries, more }: { entries: E[]; more?: (e: E) => ReactNode }) {
  return (
    <ol className="divide-y divide-ink-100">
      {entries.map((e, i) => {
        const state = "state" in e && e.state !== "past" ? e.state : null;
        return (
          <li key={i} className="grid gap-x-4 gap-y-0.5 py-4 text-sm first:pt-0 last:pb-0 sm:grid-cols-[6.5rem_1fr]">
            <time dateTime={e.day} className="text-ink-500">{showDay(e.day)}</time>
            <div className="min-w-0 break-words">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={cx("min-w-0 break-words font-semibold text-ink-900", (state === "corrected" || state === "undone") && "font-normal text-ink-500 line-through")}>{e.title}</span>
                {state && <Badge tone={state === "planned" ? "brand" : "gray"}>{SAID[state]}</Badge>}
              </p>
              {e.lines.map((l) => <p key={l} className="mt-0.5 text-ink-700">{l}</p>)}
              {"notes" in e && e.notes.map((n) => <p key={n} className="mt-0.5 text-ink-500">{n}</p>)}
              {e.docs.map((d) => <p key={d.href} className="mt-1"><Link href={d.href} className="font-semibold text-brand-700 [overflow-wrap:anywhere] hover:underline">{d.name}</Link></p>)}
              {more?.(e)}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
