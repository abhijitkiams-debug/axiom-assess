import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CompanyPage, JobList } from "@/components/PublicJobs";
import { Empty, Search } from "@/components/ui";
import { clientIp } from "@/lib/client-ip";
import { companyOfSlug } from "@/lib/company";
import { openJobs } from "@/lib/openings/apply";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
type Props = { params: { slug: string }; searchParams: { q?: string | string[]; from?: string | string[]; withdrew?: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await companyOfSlug(params.slug);
  if (!c) return {};
  const [title, description] = [`Jobs at ${c.name}`, `Open jobs at ${c.name}. See them and apply.`];
  return { title: { absolute: title }, description, openGraph: { title, description, siteName: c.name, type: "website" } };
}

/** Public: every job that is open (openings FR-A4). */
export default async function Jobs({ params, searchParams: s }: Props) {
  if (!(await rateLimit(`jobs:${clientIp(headers()) || "unknown"}`, 300, 60_000))) notFound(); // a whole college may share one address
  const [q, from] = [s.q, s.from].map((x) => (typeof x === "string" ? x.trim().slice(0, 120) : ""));
  const r = await openJobs(params.slug, q);
  if (!r) notFound();
  return (
    <CompanyPage company={r.company}>
      {s.withdrew && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Your application is withdrawn.</p>}
      <h1 className="mb-6 font-display text-3xl font-semibold text-ink-900">Open jobs</h1>
      {(r.jobs.length > 0 || q) && <Search q={q} placeholder="Title, location or department" />}
      {r.jobs.length ? <JobList slug={r.company.slug} jobs={r.jobs} from={from} /> : <Empty title={q ? "No open job matches that" : "No open jobs right now"} body={q ? "Try fewer words." : "Look again soon."} />}
    </CompanyPage>
  );
}
