import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicJob } from "@/lib/openings/apply";

/** The frame of a company's public pages: its own name, not ours. */
export function CompanyPage({ company, children }: { company: { name: string; slug: string }; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 py-6">
        <span className="font-display text-lg font-semibold tracking-tight text-ink-900">{company.name}</span>
        <Link href={`/c/${company.slug}/jobs`} className="btn-ghost btn-sm">All jobs</Link>
      </header>
      <main className="flex-1 pb-16 pt-6">{children}</main>
      <footer className="border-t border-ink-100 py-6 text-xs text-ink-500">Hiring runs on Axiom</footer>
    </div>
  );
}

export const about = (j: PublicJob) => [j.location, j.department, j.type].filter(Boolean).join(" · ");

export function JobList({ slug, jobs, from }: { slug: string; jobs: PublicJob[]; from?: string }) {
  return (
    <ul className="card divide-y divide-ink-100">
      {jobs.map((j) => (
        <li key={j.id}>
          <Link href={`/c/${slug}/jobs/${j.id}${from ? `?from=${encodeURIComponent(from)}` : ""}`} className="block px-5 py-4 transition hover:bg-ink-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400">
            <span className="block break-words font-semibold text-ink-900">{j.title}</span>
            <span className="mt-1 block text-sm text-ink-500">{about(j)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
