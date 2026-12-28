import CopyLink from "@/components/CopyLink";
import { about } from "@/components/PublicJobs";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { companyId, prisma } from "@/lib/db";
import { jobsToday } from "@/lib/openings/apply";
import { linksFor, myReferrals } from "@/lib/openings/referrals";
import { STAGE_LABEL, STAGE_TONE } from "@/lib/openings/state";
import { requireEmployee } from "@/lib/people/guard";
import { getBaseUrl } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Refer someone" };

/** An employee's own link for each open job, and how far the people they referred got (openings FR-B1, FR-B3). */
export default async function Refer() {
  const { id, viewer } = await requireEmployee();
  if (!viewer.employed) return <><PageHeader title="Refer someone" /><Empty title="Not open yet" body="You can refer people from the day you join." /></>;
  const [jobs, mine, base, { slug }] = await Promise.all([jobsToday(), myReferrals(id), getBaseUrl(), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { slug: true } })]);
  const codes = await linksFor(id, jobs.map((j) => j.id));
  return (
    <>
      <PageHeader title="Refer someone" subtitle="Copy your link for a job and send it to them. The link shows them your name." />
      {jobs.length === 0 ? <Empty title="No open jobs right now" body="Jobs appear here as soon as they open." /> : (
        <Card title="Open jobs" pad={false}>
          <ul className="divide-y divide-ink-100">
            {jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-56">
                  <a href={`/c/${slug}/jobs/${j.id}`} className="break-words font-semibold text-ink-900 hover:underline">{j.title}</a>
                  <p className="text-sm text-ink-500">{about(j)}</p>
                </div>
                <CopyLink url={`${base}/c/${slug}/jobs/${j.id}?ref=${codes.get(j.id)}`} label="Copy your link" of={j.title} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="People you referred" pad={false} className="mt-6">
        {mine.length === 0 ? <p className="px-5 py-4 text-sm text-ink-500">Nobody has applied through your link yet.</p> : (
          <ul className="divide-y divide-ink-100">
            {mine.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"><span className="min-w-0 break-words font-semibold">{r.name}</span><Badge tone={STAGE_TONE[r.stage]}>{STAGE_LABEL[r.stage]}</Badge></li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
