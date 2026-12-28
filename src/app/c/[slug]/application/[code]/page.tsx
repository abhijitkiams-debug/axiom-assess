import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withdrawApplication } from "../../../actions";
import { ActionForm, Submit } from "@/components/forms";
import { CompanyPage } from "@/components/PublicJobs";
import { Badge } from "@/components/ui";
import { clientIp } from "@/lib/client-ip";
import { companyOfSlug } from "@/lib/company";
import { statusOf } from "@/lib/openings/apply";
import { STAGE_LABEL, STAGE_TONE, type Stage } from "@/lib/openings/state";
import { showDay } from "@/lib/people/fields";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
// Whoever has this address can open it, so it is kept out of searches and never sent on to another site.
export const metadata: Metadata = { title: { absolute: "Your application" }, robots: { index: false, follow: false }, referrer: "no-referrer" };

const SAYS: Record<Stage, string> = {
  RECEIVED: "We have your application. Come back to this page to see what happens.",
  IN_PROGRESS: "You’re in the hiring rounds. Sign in with the details we gave you to see what’s next.",
  OFFER: "There’s an offer for you. Sign in to read it.",
  NOT_GOING_AHEAD: "We’re not going ahead this time. Thank you for applying.",
  WITHDREW: "You withdrew this application.",
};

/** Public: where one application stands, for whoever holds its link (openings FR-A7). */
export default async function Status({ params }: { params: { slug: string; code: string } }) {
  if (!(await rateLimit(`status:${clientIp(headers()) || "unknown"}`, 60, 60_000))) notFound();
  const [company, a] = await Promise.all([companyOfSlug(params.slug), statusOf(params.slug, params.code)]);
  if (!company || !a) notFound();
  return (
    <CompanyPage company={company}>
      <p className="text-sm text-ink-500">Applied on {showDay(a.appliedOn)}</p>
      <h1 className="mt-1 break-words font-display text-3xl font-semibold text-ink-900">{a.job}</h1>
      <div className="card mt-8 p-6 md:p-8">
        <Badge tone={STAGE_TONE[a.stage]}>{STAGE_LABEL[a.stage]}</Badge>
        <p className="mt-3 text-ink-800">{SAYS[a.stage]}</p>
        {(a.stage === "IN_PROGRESS" || a.stage === "OFFER") && <Link href="/login" className="btn-primary mt-5">Sign in</Link>}
      </div>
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
