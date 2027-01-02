import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { already, tell } from "@/lib/candidates/already";
import { factsOf } from "@/lib/candidates/facts";
import { jobsToAddTo } from "@/lib/candidates/import";
import { prospectFor } from "@/lib/candidates/prospects";
import { BY_THEMSELVES } from "@/lib/candidates/site";
import { personOf } from "@/lib/candidates/told";
import { prisma } from "@/lib/db";
import { allOpenings } from "@/lib/openings/reach";
import CandidateProfile from "@/components/CandidateProfile";
import { ExperiencedFields } from "@/components/ExperiencedFields";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Part } from "@/components/ReadOnly";
import { Badge, Card, Field, fmtDate, PageHeader } from "@/components/ui";
import { changeWaiting, deleteWaiting, putWaitingInJob } from "../../../candidate-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Candidate" };

/** Someone with no job here yet (experienced-candidates FR-6). Only for whoever has every opening. */
export default async function WaitingPerson({ params, searchParams: s }: { params: { id: string }; searchParams: { do?: string } }) {
  const u = await requireAccess("OPENINGS", "SEE", ...HIRING_ROLES);
  const p = allOpenings(u, "SEE") ? await prospectFor(params.id) : null;
  if (!p) notFound();
  const edits = allOpenings(u, "MANAGE"), here = `/console/candidates/waiting/${p.id}`;
  const head = <Link href="/console/candidates?tab=experienced" className="hover:underline">Candidates</Link>;
  if (s.do === "edit" && edits) return (
    <Part edits>
      <PageHeader kicker={head} title={<span className="break-words">Edit {p.name}</span>} actions={<Link href={here} className="btn-ghost">Cancel</Link>} />
      <Card className="max-w-3xl">
        <ActionForm action={changeWaiting}><input type="hidden" name="id" value={p.id} /><div className="space-y-5"><ExperiencedFields x={{ name: p.name, email: p.email, phone: p.phone, source: p.source, link: p.link, note: p.note, file: p.file, ...factsOf(p) }} /><Submit>Save</Submit></div></ActionForm>
      </Card>
    </Part>
  );
  const [twins, jobs, by, person] = await Promise.all([already([p]).then((found) => tell(u, found.filter((f) => f.id !== p.id))), edits ? jobsToAddTo(u) : [], prisma.user.findUnique({ where: { id: p.addedById }, select: { name: true } }), personOf(u, p, null, `/api/prospect-files/${p.id}`)]);
  return (
    <Part edits={edits}>
      <p className="kicker mb-4">{head}</p>
      <CandidateProfile p={person} empty="Nothing more is known of them yet."
        under={<><Badge>No job yet</Badge><span>{p.addedById === BY_THEMSELVES ? `Sent by themselves ${fmtDate(p.createdAt, false)}` : `Added ${fmtDate(p.createdAt, false)}${by ? `, by ${by.name}` : ""}`} · {p.source}</span></>}
        tools={<>{edits && <Link href={`${here}?do=edit`} className="btn-outline">Edit</Link>}{p.file && <a href={`/api/prospect-files/${p.id}`} download className="btn-primary">Download resume</a>}</>}
        side={<>
          {twins.length > 0 && (
            <Card title="May be the same person">
              <ul className="space-y-1 text-sm text-ink-700">{twins.map((t) => <li key={`${t.text} ${t.href}`} className="break-words">{t.href ? <Link href={t.href} className="font-semibold text-brand-700 hover:underline">{t.text}</Link> : t.text ?? "Someone else here has the same details."}</li>)}</ul>
              <p className="mt-2 text-sm text-ink-500">They share an email or a phone number.</p>
            </Card>
          )}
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
        </>} />
    </Part>
  );
}
