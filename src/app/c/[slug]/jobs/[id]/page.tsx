import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import ApplyForm from "@/components/ApplyForm";
import { about, CompanyPage, JobList } from "@/components/PublicJobs";
import { clientIp } from "@/lib/client-ip";
import { consentFor, jobFor, openJobs } from "@/lib/openings/apply";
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

/** Public: one job, and the form to apply for it (openings FR-A4, FR-A5). */
export default async function Job({ params, searchParams: s }: Props) {
  if (!(await rateLimit(`jobs:${clientIp(headers()) || "unknown"}`, 300, 60_000))) notFound();
  const r = await find(params.slug, params.id, refOf(s));
  if (!r) notFound();
  const { company, job, open, referrer } = r;
  const from = typeof s.from === "string" ? s.from.slice(0, 40) : "";
  const others = open ? [] : (await openJobs(params.slug))?.jobs ?? [];
  return (
    <CompanyPage company={company}>
      <h1 className="break-words font-display text-4xl font-semibold leading-tight text-ink-900">{job.title}</h1>
      <p className="mt-2 text-ink-500">{about(job)}</p>
      {open ? (
        <>
          {job.lastDay && <p className="mt-1 text-sm text-ink-500">Apply by {showDay(job.lastDay)}</p>}
          <div className="mb-10 mt-8 whitespace-pre-line break-words leading-relaxed text-ink-800">{job.description}</div>
          <ApplyForm slug={company.slug} id={job.id} from={from} referral={referrer ? { name: referrer, code: refOf(s) } : null} consent={consentFor(company.name)} />
        </>
      ) : (
        <>
          <p className="mt-8 text-lg font-semibold text-ink-900">This job is closed.</p>
          {others.length > 0 && <><h2 className="mb-4 mt-8 font-display text-xl font-semibold text-ink-900">Other open jobs</h2><JobList slug={company.slug} jobs={others} from={from} /></>}
        </>
      )}
    </CompanyPage>
  );
}
