import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { candidateOffer } from "@/lib/offers/offers";
import { DECLINE_REASONS } from "@/lib/offers/terms";
import { prisma } from "@/lib/db";
import { myJoining } from "@/lib/offers/joining";
import { companyToday, viewerFor } from "@/lib/people/access";
import { showDay, toDay, TYPE_LABEL, type EmploymentType } from "@/lib/people/fields";
import { ActionForm, Submit } from "@/components/forms";
import MyJoining from "@/components/MyJoining";
import SignFields from "@/components/SignFields";
import { Card, Facts, Field, fmtDate } from "@/components/ui";
import { acceptOffer, declineOffer } from "./actions";

export const dynamic = "force-dynamic";

/** The candidate's own offer. Without an approved one this page doesn't exist, so it can't hint at one being prepared (AC-A2). */
export default async function MyOffer() {
  const u = await requireRole("CANDIDATE");
  const o = await candidateOffer(u.id, await companyToday());
  if (!o) notFound();
  const [joining, me] = o.state === "ACCEPTED" || o.state === "JOINED"
    ? await Promise.all([viewerFor(u).then(myJoining), prisma.user.findUnique({ where: { id: u.id }, select: { email: true, profile: { select: { phone: true } } } })]) : [];
  const v = o.version;
  const joins = v.joinOn && showDay(toDay(v.joinOn));
  const answerable = o.state === "SENT";
  const who = <><input type="hidden" name="id" value={o.id} /><input type="hidden" name="version" value={v.number} /></>;
  const said = o.updating ? "Your offer is being updated. You can answer the new one when it is here."
    : o.state === "WITHDRAWN" ? "This offer was withdrawn. If you have questions, ask the person who hired you."
    : o.state === "EXPIRED" ? `The last day to answer was ${showDay(o.answerBy)}. If you still want to join, ask the person who hired you.`
    : o.state === "DECLINED" ? "You declined this offer."
    : o.state === "ACCEPTED" || o.state === "JOINED" ? `${v.answer === "PAPER" ? "Your signed copy was recorded" : "You signed and accepted"} on ${fmtDate(v.answeredAt, false)}. ${o.state === "JOINED" ? "You joined" : "You’ll join"} on ${joins}.`
    : o.state === "NO_SHOW" ? "This offer is closed."
    : `Please read the letter, then answer by ${showDay(o.answerBy)}.`;
  const showTerms = answerable || o.state === "ACCEPTED" || o.state === "JOINED";
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <Link href="/me" className="text-sm font-semibold text-brand-700 hover:underline">Home</Link>
      <h1 className="mt-3 break-words font-display text-3xl font-semibold tracking-tight md:text-4xl">{answerable || o.updating ? `Your offer from ${v.entity.name}` : o.state === "ACCEPTED" ? `Welcome to ${v.entity.name}` : `Offer from ${v.entity.name}`}</h1>
      <p role="status" className="mt-3 max-w-xl text-ink-700">{said}</p>

      {showTerms && !o.updating && (
        <Card title="Terms" className="mt-8">
          <Facts rows={[
            ["Job title", v.title], ["Location", v.location.name], ...(v.department ? [["Department", v.department.name] as [string, string]] : []), ...(v.manager ? [["Manager", v.manager.name] as [string, string]] : []),
            ["Employment", v.employmentType && TYPE_LABEL[v.employmentType as EmploymentType]], ["Joining date", joins],
          ]} />
          <div className="mt-5 flex flex-wrap gap-2">
            {v.letter && <a href={`/api/offer-files/${v.letter.id}`} className={answerable ? "btn-primary" : "btn-outline"}>Download offer letter</a>}
            {o.signedId && <a href={`/api/offer-files/${o.signedId}`} className="btn-primary">Download signed copy</a>}
            {joining?.signedId && <a href={`/api/offer-files/${joining.signedId}`} className="btn-primary">Download signed appointment letter</a>}
          </div>
        </Card>
      )}
      {joining && <div className="mt-6 space-y-6"><MyJoining joining={joining} account={{ personalEmail: me!.email, phone: me!.profile?.phone }} /></div>}
      {(!showTerms || o.updating) && o.signedId && <a href={`/api/offer-files/${o.signedId}`} className="btn-outline mt-6">Download the copy you signed</a>}

      {answerable && (
        <>
          <Card title="Sign and accept" className="mt-6">
            <p className="mb-5 text-sm text-ink-700">You accept version {v.number} of this offer. You’ll join on {joins}.</p>
            <ActionForm action={acceptOffer} className="space-y-5">
              {who}
              <SignFields name={v.name} />
              <Submit pending="Signing…">Sign and accept</Submit>
            </ActionForm>
          </Card>
          <details className="card mt-6 p-5">
            <summary className="cursor-pointer text-sm font-semibold text-ink-800">I don’t want this offer</summary>
            <ActionForm action={declineOffer} className="mt-4 space-y-4">
              {who}
              <Field label="Reason">
                <select name="reason" className="input max-w-md" defaultValue="" required>
                  <option value="">Choose</option>
                  {Object.entries(DECLINE_REASONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </Field>
              <Field label="Anything to add (optional)"><textarea name="note" className="input" rows={3} maxLength={1000} /></Field>
              <Submit className="btn-outline" pending="Saving…" confirm="Decline this offer? You can’t change this answer yourself.">Decline offer</Submit>
            </ActionForm>
          </details>
        </>
      )}
    </main>
  );
}
