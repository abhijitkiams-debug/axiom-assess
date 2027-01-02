import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicJob } from "@/lib/openings/apply";
import { ago, asksFor } from "@/lib/openings/search";
import { cx } from "./ui";

/** The frame of a company's public pages: its own name, not ours. */
export function CompanyPage({ company, children, wide }: { company: { name: string; slug: string }; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cx("mx-auto flex min-h-screen flex-col px-4 sm:px-6", wide ? "max-w-6xl" : "max-w-3xl")}>
      <header className="no-print flex flex-wrap items-center justify-between gap-3 py-6">
        <span className="font-display text-lg font-semibold tracking-tight text-ink-900">{company.name}</span>
        {/* Not a Link: the browser then asks before a form half filled in is lost. */}
        <a href={`/c/${company.slug}/jobs`} className="btn-ghost btn-sm">All jobs</a>
      </header>
      <main className="flex-1 pb-16 pt-6">{children}</main>
      <footer className="border-t border-ink-100 py-6 text-xs text-ink-500">Hiring runs on Axiom</footer>
    </div>
  );
}

export const about = (j: PublicJob) => [j.location, j.department, j.type].filter(Boolean).join(" · ");

export function JobList({ slug, jobs, from, now = new Date() }: { slug: string; jobs: PublicJob[]; from?: string; now?: Date }) {
  return (
    <ul className="card divide-y divide-ink-100">
      {jobs.map((j) => (
        <li key={j.id}>
          <Link href={`/c/${slug}/jobs/${j.id}${from ? `?from=${encodeURIComponent(from)}` : ""}`} className="group block px-5 py-4 transition hover:bg-ink-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400">
            <span className="flex items-baseline justify-between gap-4"><span className="min-w-0 break-words font-semibold text-ink-900 group-hover:text-brand-700">{j.title}</span>{j.since && <span className="shrink-0 text-xs text-ink-500">{ago(j.since, now)}</span>}</span>
            <span className="mt-1 block text-sm text-ink-700">{[asksFor(j), j.pay, j.location, j.workMode].filter(Boolean).join(" · ") || about(j)}</span>
            <span className="mt-1 line-clamp-1 text-sm text-ink-500">{j.description.replace(/\s+/g, " ").slice(0, 200)}</span>
            {j.skills.length > 0 && <span className="mt-1 line-clamp-1 text-xs text-ink-500">{j.skills.join(" · ")}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
