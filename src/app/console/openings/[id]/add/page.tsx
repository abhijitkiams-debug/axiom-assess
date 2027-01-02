import { randomUUID } from "node:crypto";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { jobsToAddTo } from "@/lib/candidates/import";
import { allOpenings, reachesOpening } from "@/lib/openings/reach";
import { openingFor } from "@/lib/openings/openings";
import { AddExperienced, JobChoice } from "@/components/ExperiencedFields";
import { Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add someone" };

/** Someone who came another way: a call, a visit, an agency (openings FR-A9). */
export default async function AddApplicant({ params }: { params: { id: string } }) {
  const u = await requireAccess("OPENINGS", "MANAGE", ...HIRING_ROLES);
  const o = await openingFor(params.id);
  if (!o || !(await reachesOpening(u, o.id))) notFound();
  const back = `/console/openings/${o.id}`, shut = o.state === "DRAFT" || o.state === "CLOSED", jobs = shut ? [] : await jobsToAddTo(u);
  return (
    <>
      <PageHeader kicker={<Link href={back} className="hover:underline">{o.drive.title}</Link>} title="Add someone" subtitle="For a person who came to you another way." actions={!shut && <Link href={`/console/candidates/upload?kind=experienced&job=${o.id}`} className="btn-outline">Upload a file</Link>} />
      {shut ? <Empty title={o.state === "DRAFT" ? "This job isn’t open yet" : "This job is closed"} body="Open it first, then add people." action={<Link href={back} className="btn-outline">Back to the job</Link>} /> : (
        <Card className="max-w-3xl">
          {/* A choice, not a fixed job: should this one close meanwhile, what was typed can go to another. */}
          <AddExperienced formKey={randomUUID()}>
            <JobChoice jobs={jobs.some((j) => j.id === o.id) ? jobs : [{ id: o.id, title: o.drive.title }, ...jobs]} none={allOpenings(u, "MANAGE")} chosen={o.id} />
          </AddExperienced>
        </Card>
      )}
    </>
  );
}
