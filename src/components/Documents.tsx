import type { ReactNode } from "react";
import { GROUPS, type Document, type Group } from "@/lib/people/documents";
import { showDay } from "@/lib/people/fields";

/** Documents in their groups, without the empty ones. `more`: what HR sees and can do with each. */
export default function Documents<D extends Document>({ docs, more }: { docs: D[]; more?: (d: D) => ReactNode }) {
  return (Object.keys(GROUPS) as Group[]).map((g) => {
    const mine = docs.filter((d) => d.group === g);
    return mine.length > 0 && (
      <section key={g} className="border-t border-ink-100 px-5 py-4 first:border-0">
        <h3 className="text-sm text-ink-500">{GROUPS[g]}</h3>
        <ul className="mt-2 space-y-3">
          {mine.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="min-w-0 flex-1 basis-56">
                <a href={d.href} className="font-semibold text-brand-700 [overflow-wrap:anywhere] hover:underline">{d.name}</a>
                <span className="block text-ink-500">{showDay(d.day)}{d.number && ` · No. ${d.number}`}</span>
              </span>
              {more?.(d)}
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
