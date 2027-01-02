import Link from "next/link";
import { notFound } from "next/navigation";
import { HIRING_ROLES, manages } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { factsOf, showNotice, showYears } from "@/lib/candidates/facts";
import { loadComments } from "@/lib/comments-server";
import { prisma } from "@/lib/db";
import { applicantFor } from "@/lib/openings/applicants";
import { otherJobs } from "@/lib/openings/closing";
import { openingsOf, reachesOpening } from "@/lib/openings/reach";
import { yours } from "@/lib/openings/referrals";
import { REASONS, STAGE_LABEL, STAGE_TONE } from "@/lib/openings/state";
import { companyToday } from "@/lib/people/access";
import { trailOf } from "@/lib/plan/trail";
import { addApplicantEmail, addKeptPerson, markSame, saveReferrer } from "../../../opening-actions";
import { pausePlanFor } from "../../../plan-actions";
import { Part } from "@/components/ReadOnly";
import { Decide, StatusLink } from "@/components/Applicants";
import { CommentThread } from "@/components/CommentThread";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Facts, Field, fmtDate, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Applicant" };

export default async function ApplicantPage({ params }: { params: { id: string; applicationId: string } }) {
  const u = await requireAccess("OPENINGS", "SEE", ...HIRING_ROLES);
  const a = await applicantFor(params.applicationId, await companyToday());
  if (!a || a.openingId !== params.id || !(await reachesOpening(u, a.openingId))) notFound();
  // Of another job, only where they reach that one too.
  const others = new Set((await prisma.opening.findMany({ where: { AND: [{ id: { in: a.alike.map((b) => b.openingId) } }, openingsOf(u)] }, select: { id: true } })).map((o) => o.id));
  a.alike = a.alike.filter((b) => b.openingId === a.openingId || others.has(b.openingId));
  const [jobs, thread, [mine], trail, onPlan] = await Promise.all([
    a.keepAt ? otherJobs(a.id, openingsOf(u)) : [],
    loadComments(u, a.userId ? { candidateId: a.userId } : { applicationId: a.id }), yours(u.id, { applications: [a.id] }), trailOf(a.id),
    prisma.driveRound.count({ where: { driveId: a.opening.driveId, moves: { not: null } } }),
  ]);
  const closed = a.opening.state === "CLOSED", facts = factsOf(a);
  const lead = !a.sameAsId && !a.withdrawnAt;
  const row = { id: a.id, name: a.name, contact: "", on: "", source: a.source, stage: a.stage, reason: null, stopped: !!a.stoppedAt && lead, moved: !!a.movedAt, applied: 1, twin: null };
  return (
    <>
      <PageHeader
        kicker={<Link href={`/console/openings/${a.openingId}`} className="hover:underline">{a.opening.drive.title}</Link>}
        title={<span className="break-words">{a.name}</span>}
        subtitle={<><Badge tone={STAGE_TONE[a.stage]}>{STAGE_LABEL[a.stage]}</Badge>{a.worksHere && <Badge tone="dark" className="ml-2">Works here</Badge>}<span className="ml-2">Applied {fmtDate(a.createdAt, false)} · {a.source}</span></>}
        actions={
          <>
            {a.userId && <Link href={`/console/candidates/${a.userId}`} className="btn-outline">Tests and interviews</Link>}
            {a.file && <a href={`/api/application-files/${a.id}`} download className="btn-primary">Download resume</a>}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <Card title="Details">
            <Facts rows={[
              ["Email", a.email], ["Phone", a.phone],
              ...([["Experience", showYears(facts.years)], ["Current title", facts.title], ["Current company", facts.company], ["Current city", facts.city], ["Notice period", showNotice(facts.noticeDays)]] as [string, string | null][]).filter(([, x]) => x),
              ["Link", a.link && <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand-700 hover:underline">{a.link}</a>],
              ["Their note", a.note && <span className="whitespace-pre-wrap font-normal">{a.note}</span>],
              ...(a.addedById ? [["Added by", a.by(a.addedById)] as [string, string]] : []),
              ...(a.movedAt ? [["Moved in", `${fmtDate(a.movedAt)}, by ${a.by(a.movedById)}`] as [string, string]] : []),
              ...(a.stoppedAt ? [["Turned down", `${a.reason ? REASONS[a.reason] : ""}, ${fmtDate(a.stoppedAt)}, by ${a.by(a.stoppedById)}`] as [string, string]] : []),
              ...(a.stopNote ? [["Why", <span key="why" className="whitespace-pre-wrap font-normal">{a.stopNote}</span>] as [string, React.ReactNode]] : []),
              ...(a.withdrawnAt ? [["Withdrew", fmtDate(a.withdrawnAt)] as [string, string]] : []),
            ]} />
            {!a.email && !a.movedAt && lead && !mine && (
              <ActionForm action={addApplicantEmail} className="mt-5 border-t border-ink-100 pt-5">
                <input type="hidden" name="id" value={a.id} />
                <Field label="Add their email" hint="They need one before round 1."><input name="email" type="email" className="input" required maxLength={200} autoComplete="off" /></Field>
                <div className="mt-3"><Submit className="btn-outline btn-sm">Add email</Submit></div>
              </ActionForm>
            )}
          </Card>
          {trail.length > 0 && (
            <Card title="Their way through">
              <ol className="divide-y divide-ink-100 text-sm">
                {trail.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0"><p className="break-words font-semibold text-ink-900">{t.what}</p><p className="break-words text-ink-500">{t.by}</p></div>
                    <time dateTime={t.at.toISOString()} className="shrink-0 text-ink-500">{fmtDate(t.at)}</time>
                  </li>
                ))}
              </ol>
            </Card>
          )}
          <Card title="Comments" pad={false}><Part edits={manages(u, "CANDIDATES")}><CommentThread {...(a.userId ? { candidateId: a.userId } : { applicationId: a.id })} comments={thread.rows} /></Part></Card>
        </div>
        <div className="min-w-0 space-y-6">
          {a.sameAs ? (
            <Card title="Same person">
              <p className="text-sm text-ink-700">HR marked this as the same person as <Link href={`/console/openings/${a.openingId}/${a.sameAs.id}`} className="font-semibold hover:underline">{a.sameAs.name}</Link>, and decides there.</p>
              {!mine && <div className="mt-3"><ActionButton action={markSame.bind(null, a.id, null)}>Not the same person</ActionButton></div>}
            </Card>
          ) : lead && !mine && <Card title="Decide"><Decide openingId={a.openingId} closed={closed} chosen={[row]} /></Card>}
          {onPlan > 0 && lead && !a.stoppedAt && !closed && !mine && (
            <Card title="Hiring plan">
              <p className="mb-3 text-sm text-ink-700">{a.movesPausedAt ? `Paused for them since ${fmtDate(a.movesPausedAt)}. They keep their place.` : a.opening.drive.movesPausedAt ? "The plan is paused for the whole job, so nobody moves on by themselves." : "They move on by themselves when nothing stands in the way."}</p>
              <ActionButton action={pausePlanFor.bind(null, a.id, !a.movesPausedAt)}>{a.movesPausedAt ? "Let the plan go on" : "Pause for them"}</ActionButton>
            </Card>
          )}
          {onPlan > 0 && lead && !mine && a.reason === "FILLED" && (
            <Card title="Keep for another job">
              {!a.keepAt ? <p className="text-sm text-ink-700">{a.linkById && !a.userId ? "Someone in HR made their private link, so a yes through it wouldn’t count as theirs. You can’t add them to another job." : a.linkById ? "They’re asked when they sign in, not through the link HR made. They haven’t said yes, so you can’t add them to another job." : "Their page asks whether you may keep their details. They haven’t said yes, so you can’t add them to another job."}</p> : (
                <>
                  <p className="text-sm text-ink-700">They said yes on {fmtDate(a.keepAt, false)}.</p>
                  {jobs.length === 0 ? <p className="mt-2 text-sm text-ink-500">No other job is open.</p> : (
                    <ActionForm action={addKeptPerson} className="mt-3 space-y-3">
                      <input type="hidden" name="id" value={a.id} />
                      <Field label="Job"><select name="openingId" className="input" defaultValue="" required><option value="">Choose a job</option>{jobs.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select></Field>
                      <Submit className="btn-outline btn-sm" pending="Adding…">Add to this job</Submit>
                    </ActionForm>
                  )}
                </>
              )}
            </Card>
          )}
          {mine && <Card title="Someone else decides"><p className="text-sm text-ink-700">{mine.own ? "This is your own application" : "You referred this person"}, so someone else in HR has to decide.</p></Card>}
          <Card title="Referred by">
            <p className="break-words text-sm font-semibold text-ink-900">{a.referrer?.name ?? "Nobody"}</p>
            {!mine && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium text-brand-700 hover:underline">{a.referrer ? "Correct this" : "Add who referred them"}</summary>
                <ActionForm action={saveReferrer} className="mt-3 space-y-3">
                  <input type="hidden" name="id" value={a.id} />
                  <Field label="Their work email or employee number" hint={a.referrer ? "Leave empty if nobody referred them." : undefined}><input name="who" className="input" maxLength={200} autoComplete="off" autoCapitalize="none" required={!a.referrer} /></Field>
                  <Field label="Why"><input name="reason" className="input" required maxLength={500} autoComplete="off" /></Field>
                  <Submit className="btn-outline btn-sm">Save</Submit>
                </ActionForm>
              </details>
            )}
          </Card>
          {a.alike.length > 0 && (
            <Card title="Other applications">
              <p className="text-sm text-ink-500">The same email, phone or account.</p>
              <ul className="mt-2 divide-y divide-ink-100 text-sm">
                {a.alike.map((b) => (
                  <li key={b.id} className="py-3">
                    <Link href={`/console/openings/${b.openingId}/${b.id}`} className="break-words font-semibold hover:underline">{b.name}</Link>
                    <p className="text-ink-500">{b.title} · {fmtDate(b.createdAt, false)} · {STAGE_LABEL[b.stage]}</p>
                    {b.openingId === a.openingId && lead && !mine && !b.sameAsId && !b.movedAt && <div className="mt-2"><ActionButton action={markSame.bind(null, a.id, b.id)} confirm={`Keep ${a.name}’s application on this page and count the other with it?`}>Same person: keep this one</ActionButton></div>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {!mine && (
            <Card title="Their status page">
              <p className="mb-3 text-sm text-ink-500">They see where they stand there, and can withdraw.</p>
              <StatusLink id={a.id} had={!!a.statusHash} />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
