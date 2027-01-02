import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CompanyPage, JobList } from "@/components/PublicJobs";
import { cx, Empty, Pager } from "@/components/ui";
import { profilePage } from "@/lib/candidates/site";
import { clientIp } from "@/lib/client-ip";
import { companyOfSlug } from "@/lib/company";
import { openJobs } from "@/lib/openings/apply";
import { addressOf, askedFor, search, type Asked, type Filter } from "@/lib/openings/search";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
type Props = { params: { slug: string }; searchParams: Record<string, string | string[] | undefined> };
const SIZE = 20;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await companyOfSlug(params.slug);
  if (!c) return {};
  const [title, description] = [`Jobs at ${c.name}`, `Open jobs at ${c.name}. See them and apply.`];
  return { title: { absolute: title }, description, openGraph: { title, description, siteName: c.name, type: "website" } };
}

/** Public: every job that is open, to search and narrow down (openings FR-A4, apply-page FR-11). Everything is an address, so it works without scripts. */
export default async function Jobs({ params, searchParams: s }: Props) {
  if (!(await rateLimit(`jobs:${clientIp(headers()) || "unknown"}`, 300, 60_000))) notFound(); // a whole college may share one address
  const [r, profile] = await Promise.all([openJobs(params.slug), profilePage(params.slug)]);
  if (!r) notFound();
  const asked = askedFor(s), now = new Date(), { jobs, filters } = search(r.jobs, asked, now), chosen = Object.values(asked.chosen).flat().length;
  const looked = !!(asked.q || asked.place || chosen), plain = `/c/${r.company.slug}/jobs${asked.from ? `?from=${encodeURIComponent(asked.from)}` : ""}`;
  const leave = profile?.open && <Link href={`/c/${r.company.slug}/profile`} className="btn-outline">Submit your profile</Link>;
  return (
    <CompanyPage company={r.company} wide>
      {s.withdrew && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Withdrawn. Your resume is deleted.</p>}
      <h1 className="mb-5 font-display text-3xl font-semibold text-ink-900">Open jobs</h1>
      {r.jobs.length === 0 ? <Empty title="No open jobs right now" body={leave ? "Leave your profile, and we’ll look at it when one opens." : "Look again soon."} action={leave} /> : <>
        <form role="search" className="card mb-6 flex flex-col gap-2 p-3 sm:flex-row">
          <input key={`q${asked.q}`} name="q" type="search" aria-label="Title, skill or department" placeholder="Title, skill or department" defaultValue={asked.q} className="input min-w-0 sm:flex-[3]" maxLength={120} />
          <input key={`p${asked.place}`} name="place" type="search" aria-label="Place" placeholder="Place" defaultValue={asked.place} className="input min-w-0 sm:flex-[2]" maxLength={120} />
          {[...new URLSearchParams(addressOf({ ...asked, q: "", place: "" }))].map(([k, v]) => <input key={`${k} ${v}`} type="hidden" name={k} value={v} />)}
          <button className="btn-primary">Search</button>
        </form>
        <div className={cx("grid grid-cols-1 items-start gap-6", filters.length > 0 && "lg:grid-cols-[240px_minmax(0,1fr)]")}>
          {filters.length > 0 && <>
            <details className="card lg:hidden"><summary className="cursor-pointer rounded-2xl px-5 py-3 text-sm font-semibold text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">Filters{chosen > 0 && ` (${chosen})`}</summary><div className="border-t border-ink-100"><Filters filters={filters} asked={asked} /></div></details>
            <aside aria-label="Filters" className="card hidden lg:block"><Filters filters={filters} asked={asked} /></aside>
          </>}
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="text-ink-500">{jobs.length} {jobs.length === 1 ? "job" : "jobs"}{looked && <> · <Link href={plain} className="font-semibold text-brand-700 hover:underline">Clear search</Link></>}</p>
              {asked.q && jobs.length > 1 && <nav aria-label="Sort" className="flex gap-1">{([["new", "Newest"], ["best", "Best match"]] as const).map(([k, label]) => <Link key={k} href={addressOf({ ...asked, sort: k })} aria-current={asked.sort === k ? "true" : undefined} className={cx("rounded-lg px-3 py-1.5 font-medium", asked.sort === k ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-ink-100")}>{label}</Link>)}</nav>}
            </div>
            {jobs.length ? <JobList slug={r.company.slug} jobs={jobs.slice((asked.page - 1) * SIZE, asked.page * SIZE)} from={asked.from} now={now} /> : <Empty title="No open job matches that" body="Try fewer words, or take a filter off." action={<Link href={plain} className="btn-outline">See all jobs</Link>} />}
            <Pager page={asked.page} total={jobs.length} size={SIZE} link={(p) => addressOf(asked, {}, p)} />
            {leave && <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-ink-100 pt-6"><p className="text-sm text-ink-700">Nothing here for you? Leave your profile, and we’ll look at it when a job fits.</p>{leave}</div>}
          </div>
        </div>
      </>}
    </CompanyPage>
  );
}

function Filters({ filters, asked }: { filters: Filter[]; asked: Asked }) {
  return (
    <div className="divide-y divide-ink-100">{filters.map((f) => (
      <section key={f.key} className="px-4 py-4">
        <h2 className="px-1 text-sm font-semibold text-ink-900">{f.label}</h2>
        <ul className="mt-2 max-h-64 overflow-y-auto">{f.options.map((o) => (
          <li key={o.value}>
            <Link href={addressOf(asked, { [f.key]: o.value })} scroll={false} aria-current={o.on ? "true" : undefined} className="flex items-center gap-2.5 rounded-lg px-1 py-1.5 text-sm text-ink-700 hover:bg-ink-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400">
              <span aria-hidden className={cx("grid h-4 w-4 shrink-0 place-items-center rounded border", o.on ? "border-brand-600 bg-brand-600" : "border-ink-300")}>{o.on && <svg viewBox="0 0 12 12" className="h-3 w-3 fill-none stroke-white stroke-2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.5 5 9l4.5-6" /></svg>}</span>
              <span className={cx("min-w-0 flex-1 break-words", o.on && "font-semibold text-ink-900")}>{o.label}</span><span className="tabular-nums text-ink-500">{o.count}<span className="sr-only"> {o.count === 1 ? "job" : "jobs"}</span></span>
            </Link>
          </li>
        ))}</ul>
      </section>
    ))}</div>
  );
}
