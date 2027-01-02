"use client";
import Link from "next/link";
import { useState } from "react";
import { fits } from "@/lib/lit";
import type { SettingsGroup } from "@/lib/pages";
import { Empty } from "./ui";

/** Every setting one may change, by group. Typing narrows it; old names are found too. */
export default function SettingsList({ groups }: { groups: SettingsGroup[] }) {
  const [q, setQ] = useState(""), all = groups.flatMap((g) => g.items.map((i) => ({ ...i, where: g.name })));
  const found = new Set(q.trim() ? fits(q, all).map((i) => i.href) : all.map((i) => i.href)), shown = groups.map((g) => ({ ...g, items: g.items.filter((i) => found.has(i.href)) })).filter((g) => g.items.length > 0);
  return (
    <>
      <label className="mb-8 block max-w-md"><span className="label">Find a setting</span><input type="search" className="input" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" /></label>
      <p role="status" className="sr-only">{q.trim() && `${found.size} found`}</p>
      {shown.length === 0 && <Empty title="No setting matches" body="Try another word, such as holidays, roles or email." action={<button type="button" className="btn-outline" onClick={() => setQ("")}>Show all</button>} />}
      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((g) => {
          // Named on the address, so that a link can lead to a group.
          const id = g.name.toLowerCase().replaceAll(" ", "-");
          return (
            <section key={g.name} aria-labelledby={id} className="min-w-0">
              <h2 id={id} className="mb-2 scroll-mt-24 font-display text-lg font-semibold text-ink-900">{g.name}</h2>
              <ul className="divide-y divide-ink-100 border-t border-ink-100">
                {g.items.map((i) => (
                  <li key={i.href}>
                    <Link href={i.href} className="group block rounded-lg py-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                      <span className="font-semibold text-ink-900 group-hover:underline">{i.label}</span>
                      <span className="mt-0.5 block text-ink-600">{i.about}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
