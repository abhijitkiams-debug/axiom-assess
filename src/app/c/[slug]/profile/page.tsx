import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import ApplyForm from "@/components/ApplyForm";
import { CompanyPage } from "@/components/PublicJobs";
import { Empty } from "@/components/ui";
import { profilePage } from "@/lib/candidates/site";
import { clientIp } from "@/lib/client-ip";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
type Props = { params: { slug: string } };
const find = cache(profilePage);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await find(params.slug);
  return r ? { title: { absolute: `Submit your profile to ${r.company.name}` }, description: `Leave your resume with ${r.company.name}, for when a job fits.`, ...(!r.open && { robots: { index: false } }) } : {};
}

/** Public: the same form without a job (apply-page FR-1). */
export default async function LeaveProfile({ params }: Props) {
  if (!(await rateLimit(`jobs:${clientIp(headers()) || "unknown"}`, 300, 60_000))) notFound();
  const r = await find(params.slug);
  if (!r) notFound();
  const jobs = <Link href={`/c/${r.company.slug}/jobs`} className="font-semibold text-brand-700 hover:underline">open jobs</Link>;
  return (
    <CompanyPage company={r.company}>
      <h1 className="font-display text-3xl font-semibold text-ink-900">Submit your profile</h1>
      {r.open ? <>
        <p className="mb-8 mt-2 max-w-prose text-ink-700">We’ll look at it when a job fits. If you have seen a job you want, apply there instead: {jobs}.</p>
        <ApplyForm to={`/api/apply/${encodeURIComponent(r.company.slug)}`} today={r.today} form={r.form} consent={r.consent} />
      </> : <div className="mt-8"><Empty title="We aren’t taking profiles at the moment" body={<>Look at the {jobs} instead.</>} /></div>}
    </CompanyPage>
  );
}
