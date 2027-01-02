import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { factsOf, showNotice, showYears } from "@/lib/candidates/facts";
import { jobsToAddTo } from "@/lib/candidates/import";
import { prospectFor } from "@/lib/candidates/prospects";
import { prisma } from "@/lib/db";
import { allOpenings } from "@/lib/openings/reach";
import { ExperiencedFields } from "@/components/ExperiencedFields";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Part } from "@/components/ReadOnly";
import { Badge, Card, Facts, Field, fmtDate, PageHeader } from "@/components/ui";
import { changeWaiting, deleteWaiting, putWaitingInJob } from "../../../candidate-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Candidate" };

/** Someone with no job here yet (experienced-candidates FR-6). Only for whoever has every opening. */
export default async function WaitingPerson({ params, searchParams: s }: { params: { id: string }; searchParams: { do?: string } }) {
  const u = await requireAccess("OPENINGS", "SEE", ...HIRING_ROLES);
  const p = allOpenings(u, "SEE") ? await prospectFor(params.id) : null;
  if (!p) notFound();
  const edits = allOpenings(u, "MANAGE"), here = `/console/candidates/waiting/${p.id}`, facts = factsOf(p);
  const head = <Link href="/console/candidates?tab=experienced" className="hover:underline">Candidates</Link>;
  if (s.do === "edit" && edits) return (
    <Part edits>
      <PageHeader kicker={head} title={<span className="break-words">Edit {p.name}</span>} actions={<Link href={here} className="btn-ghost">Cancel</Link>} />
      <Card className="max-w-3xl">
        <ActionForm action={changeWaiting}><input type="hidden" name="id" value={p.id} /><div className="space-y-5"><ExperiencedFields x={{ name: p.name, email: p.email, phone: p.phone, source: p.source, link: p.link, note: p.note, file: p.file, ...facts }} /><Submit>Save</Submit></div></ActionForm>
      </Card>
    </Part>
  );
  const [jobs, by] = await Promise.all([edits ? jobsToAddTo(u) : [], p.addedById ? prisma.user.findUnique({ where: { id: p.addedById }, select: { name: true } }) : null]);
  return (
    <Part edits={edits}>
      <PageHeader kicker={head} title={<span className="break-words">{p.name}</span>}
        subtitle={<><Badge>No job yet</Badge><span className="ml-2">Added {fmtDate(p.createdAt, false)}{by && `, by ${by.name}`}</span></>}
        actions={<>{edits && <Link href={`${here}?do=edit`} className="btn-outline">Edit</Link>}{p.file && <a href={`/api/prospect-files/${p.id}`} download className="btn-primary">Download resume</a>}</>} />
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_360px]">
        <Card title="Details">
          <Facts rows={[
            ["Email", p.email], ["Phone", p.phone], ["Experience", showYears(facts.years)], ["Current title", p.title], ["Current company", p.company], ["Current city", p.city], ["Notice period", showNotice(facts.noticeDays)], ["How they came", p.source],
            ["Link", p.link && <a href={p.link} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand-700 hover:underline">{p.link}</a>],
            ["Note", p.note && <span className="whitespace-pre-wrap font-normal">{p.note}</span>],
          ]} />
        </Card>
        <div className="min-w-0 space-y-6">
          {edits && (
            <Card title="Add to a job">
              {jobs.length === 0 ? <p className="text-sm text-ink-700">No job is open. Open one under Openings first.</p> : (
                <ActionForm action={putWaitingInJob} className="space-y-3">
                  <input type="hidden" name="id" value={p.id} />
                  <Field label="Job" hint="Their details and resume go with them."><select name="openingId" className="input" defaultValue="" required><option value="">Choose a job</option>{jobs.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select></Field>
                  <Submit pending="Adding…">Add to this job</Submit>
                </ActionForm>
              )}
            </Card>
          )}
          <Card title="How long we keep this">
            <p className="text-sm text-ink-700">If they have no job by {fmtDate(p.deleteOn, false)}, everything here is deleted.</p>
            <p className="mt-2 text-sm text-ink-500">{p.consentText}</p>
            {edits && <div className="mt-4"><ActionButton action={deleteWaiting.bind(null, p.id)} className="btn-danger btn-sm" confirm={`Delete ${p.name}’s details and resume? This can’t be undone.`}>Delete now</ActionButton></div>}
          </Card>
        </div>
      </div>
    </Part>
  );
}
