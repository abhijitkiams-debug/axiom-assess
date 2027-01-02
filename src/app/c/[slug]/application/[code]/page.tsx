import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { answerByLink, keepMyDetails, setApplicantPassword, timesByLink, withdrawApplication } from "../../../actions";
import YourInterviews from "@/components/YourInterviews";
import { mine, throughLink } from "@/lib/interview-times/mine";
import { ActionForm, Submit } from "@/components/forms";
import KeepAsk from "@/components/KeepAsk";
import { CompanyPage } from "@/components/PublicJobs";
import { Badge, Field } from "@/components/ui";
import { profileStatus } from "@/lib/candidates/site";
import { clientIp } from "@/lib/client-ip";
import { companyOfSlug } from "@/lib/company";
import { statusOf } from "@/lib/openings/apply";
import { byLink, keepAsks } from "@/lib/openings/closing";
import { mayChoose } from "@/lib/openings/password";
import { STAGE_LABEL, STAGE_TONE, type Stage } from "@/lib/openings/state";
import { showDay } from "@/lib/people/fields";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
// Whoever has this address can open it, so it is kept out of searches and never sent on to another site.
export const metadata: Metadata = { title: { absolute: "Your application" }, robots: { index: false, follow: false }, referrer: "no-referrer" };

const SAYS: Record<Stage, string> = {
  RECEIVED: "We have your application. Come back to this page to see what happens.",
  IN_PROGRESS: "You’re in the hiring rounds. Sign in to see what’s next.",
  OFFER: "There’s an offer for you. Sign in to read it.",
  NOT_GOING_AHEAD: "We’re not going ahead this time. Thank you for applying.",
  WITHDREW: "You withdrew this application.",
};

/** Public: where one application stands, for whoever holds its link (openings FR-A7). */
export default async function Status({ params }: { params: { slug: string; code: string } }) {
  if (!(await rateLimit(`status:${clientIp(headers()) || "unknown"}`, 60, 60_000))) notFound();
  const [company, a] = await Promise.all([companyOfSlug(params.slug), statusOf(params.slug, params.code)]);
  const left = a ? null : await profileStatus(params.slug, params.code);
  if (company && left) return (
    <CompanyPage company={company}>
      <p className="text-sm text-ink-500">Sent on {showDay(left.sentOn)}</p>
      <h1 className="mt-1 font-display text-3xl font-semibold text-ink-900">Your profile</h1>
      <div className="card mt-8 p-6 md:p-8">
        <Badge tone={STAGE_TONE.RECEIVED}>{STAGE_LABEL.RECEIVED}</Badge>
        <p className="mt-3 text-ink-800">We have your profile. If we consider you for a job, you’ll see it here.</p>
        <p className="mt-2 text-sm text-ink-500">Without a job, we delete it on {showDay(left.until)}.</p>
      </div>
      <ActionForm action={withdrawApplication} className="mt-8 space-y-3">
        <input type="hidden" name="slug" value={company.slug} /><input type="hidden" name="code" value={params.code} />
        <p className="text-sm text-ink-500">Changed your mind? Withdrawing deletes everything you sent. It can’t be undone.</p>
        <Submit className="btn-outline btn-sm" pending="Withdrawing…" confirm="Withdraw your profile? Everything you sent is deleted, and this can’t be undone.">Withdraw profile</Submit>
      </ActionForm>
    </CompanyPage>
  );
  if (!company || !a) notFound();
  const choose = a.stage === "IN_PROGRESS" && (await mayChoose(params.slug, params.code));
  const interviews = a.stage === "IN_PROGRESS" ? await throughLink(params.slug, params.code, mine) : null;
  const asks = a.stage === "NOT_GOING_AHEAD" ? await byLink(params.slug, params.code, keepAsks) : null;
  return (
    <CompanyPage company={company}>
      <p className="text-sm text-ink-500">Applied on {showDay(a.appliedOn)}</p>
      <h1 className="mt-1 break-words font-display text-3xl font-semibold text-ink-900">{a.job}</h1>
      <div className="card mt-8 p-6 md:p-8">
        <Badge tone={STAGE_TONE[a.stage]}>{STAGE_LABEL[a.stage]}</Badge>
        <p className="mt-3 text-ink-800">{choose ? "You’re in the hiring rounds. Choose your password below, then sign in to see what’s next." : SAYS[a.stage]}</p>
        {(a.stage === "IN_PROGRESS" || a.stage === "OFFER") && <Link href="/login" className={choose ? "btn-outline mt-5" : "btn-primary mt-5"}>Sign in</Link>}
      </div>
      {choose && (
        <section className="card mt-6 p-6 md:p-8">
          <h2 className="font-display text-xl font-semibold text-ink-900">Choose your password</h2>
          <p className="mt-2 text-sm text-ink-700">You sign in with the email you applied with. You can change the password here until you first sign in.</p>
          <ActionForm action={setApplicantPassword} className="mt-5 max-w-sm space-y-4">
            <input type="hidden" name="slug" value={company.slug} /><input type="hidden" name="code" value={params.code} />
            <Field label="Password" hint="At least 10 characters, with a letter and a number."><input name="next" type="password" autoComplete="new-password" className="input" minLength={10} maxLength={200} required /></Field>
            <Field label="Password again"><input name="confirm" type="password" autoComplete="new-password" className="input" required /></Field>
            <Submit pending="Saving…">Save password</Submit>
          </ActionForm>
        </section>
      )}
      {!!interviews?.length && <div className="mt-6"><YourInterviews list={interviews} answer={(id) => answerByLink.bind(null, company.slug, params.code, id)} times={(id) => timesByLink.bind(null, company.slug, params.code, id)} /></div>}
      {asks?.map((ask) => <div key={ask.id} className="mt-6"><KeepAsk ask={ask} action={keepMyDetails} who={{ slug: company.slug, code: params.code }} /></div>)}
      {a.canWithdraw && (
        <ActionForm action={withdrawApplication} className="mt-8 space-y-3">
          <input type="hidden" name="slug" value={company.slug} /><input type="hidden" name="code" value={params.code} />
          <p className="text-sm text-ink-500">Changed your mind? Withdrawing deletes your resume. It can’t be undone.</p>
          <Submit className="btn-outline btn-sm" pending="Withdrawing…" confirm="Withdraw this application? Your resume is deleted, and this can’t be undone.">Withdraw application</Submit>
        </ActionForm>
      )}
    </CompanyPage>
  );
}
