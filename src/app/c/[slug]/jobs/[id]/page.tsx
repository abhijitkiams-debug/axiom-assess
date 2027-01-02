import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache, type ReactNode } from "react";
import ApplyForm from "@/components/ApplyForm";
import { about, CompanyPage, JobList } from "@/components/PublicJobs";
import { clientIp } from "@/lib/client-ip";
import { jobFor, openJobs } from "@/lib/openings/apply";
import { ago, asksFor, similar } from "@/lib/openings/search";
import { showDay } from "@/lib/people/fields";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
type Props = { params: { slug: string; id: string }; searchParams: { from?: string | string[]; ref?: string | string[] } };
const refOf = (s: Props["searchParams"]) => (typeof s.ref === "string" ? s.ref : "");
const find = cache(jobFor); // the page and its title ask for the same one

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const r = await find(params.slug, params.id, refOf(searchParams));
  if (!r) return {};
  const title = `${r.job.title} at ${r.company.name}`;
  if (!r.open) return { title: { absolute: title }, robots: { index: false } };
  const description = [about(r.job), r.job.description.replace(/\s+/g, " ").slice(0, 160)].filter(Boolean).join(". ");
  return { title: { absolute: title }, description, openGraph: { title, description, siteName: r.company.name, type: "website" } };
}

const H2 = ({ children, id }: { children: ReactNode; id?: string }) => <h2 id={id} className="mb-4 scroll-mt-6 font-display text-2xl font-semibold text-ink-900">{children}</h2>;

/** Public: one job, and the form to apply for it (openings FR-A4, FR-A5, apply-page FR-13). */
export default async function Job({ params, searchParams: s }: Props) {
  if (!(await rateLimit(`jobs:${clientIp(headers()) || "unknown"}`, 300, 60_000))) notFound();
  const [r, all] = await Promise.all([find(params.slug, params.id, refOf(s)), openJobs(params.slug)]);
  if (!r) notFound();
  const { company, job, open, referrer } = r, from = typeof s.from === "string" ? s.from.slice(0, 40) : "", others = all?.jobs ?? [], like = similar(job, others);
  const facts = ([["Experience", asksFor(job)], ["Pay", job.pay], ["Location", job.location], ["Work mode", job.workMode], ["Kind of work", job.type], ["Department", job.department], ["Education", job.education], ["Places open", job.left || null], ["Apply by", job.lastDay && showDay(job.lastDay)], ["Posted", ago(job.since, new Date())]] as [string, ReactNode][]).filter(([, v]) => v);
  if (!open) return (
    <CompanyPage company={company}>
      <h1 className="break-words font-display text-4xl font-semibold leading-tight text-ink-900">{job.title}</h1>
      <p className="mt-2 text-ink-500">{about(job)}</p>
      <p className="mt-8 text-lg font-semibold text-ink-900">This job is closed.</p>
      {others.length > 0 && <div className="mt-8"><H2>Other open jobs</H2><JobList slug={company.slug} jobs={others.slice(0, 20)} from={from} /></div>}
    </CompanyPage>
  );
  return (
    <CompanyPage company={company}>
      <article>
        <h1 className="break-words font-display text-4xl font-semibold leading-tight text-ink-900">{job.title}</h1>
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-ink-100 py-5 text-sm sm:grid-cols-3">{facts.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-ink-500">{k}</dt><dd className="mt-0.5 break-words font-medium text-ink-900">{v}</dd></div>)}</dl>
        <div className="mt-8 max-w-prose whitespace-pre-line break-words leading-relaxed text-ink-800">{job.description}</div>
        {job.skills.length > 0 && <><h2 className="mb-3 mt-8 text-base font-semibold text-ink-900">Key skills</h2><ul className="flex flex-wrap gap-2 text-sm">{job.skills.map((k) => <li key={k} className="max-w-full break-words rounded-full border border-ink-200 px-3 py-1 text-ink-700">{k}</li>)}</ul></>}
        <p className="mt-8 text-sm text-ink-500">{company.name} never asks for money for a job. If somebody does, it isn’t us.</p>
        {/* It stays at the bottom of the screen while the job is being read, and ends with it. */}
        <div className="no-print sticky bottom-0 -mx-4 mt-6 border-t border-ink-100 bg-ink-50 px-4 py-3 sm:mx-0 sm:px-0"><a href="#apply" className="btn-primary w-full sm:w-auto">Apply for this job</a></div>
      </article>
      <section className="mt-12" aria-labelledby="apply">
        <H2 id="apply">Apply</H2>
        <ApplyForm to={`/api/apply/${encodeURIComponent(company.slug)}/${encodeURIComponent(job.id)}`} today={r.today} form={r.form} consent={r.consent} from={from} referral={referrer ? { name: referrer, code: refOf(s) } : null} />
      </section>
      {like.length > 0 && <section className="mt-14"><H2>Jobs like this</H2><JobList slug={company.slug} jobs={like} from={from} /></section>}
    </CompanyPage>
  );
}
