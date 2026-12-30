import type { ActionResult } from "@/app/console/actions";
import type { KeepAsk as Ask } from "@/lib/openings/closing";
import { showDay } from "@/lib/people/fields";
import { ActionForm, Submit } from "./forms";
import { fmtDate } from "./ui";

/** May we keep your details for another job? On the private status page, and at home for whoever signs in. `who`: the hidden fields that say whose answer it is. */
export default function KeepAsk({ ask, action, who, named }: { ask: Ask; action: (s: ActionResult, f: FormData) => Promise<ActionResult>; who: Record<string, string>; named?: boolean }) {
  return (
    <section className="card p-6 md:p-8">
      <h2 className="font-display text-xl font-semibold text-ink-900">May we keep your details?</h2>
      {named && <p className="mt-1 break-words text-sm text-ink-500">{ask.job}</p>}
      <p className="mt-2 text-sm text-ink-700">{ask.yes ? `You said yes on ${fmtDate(ask.yes, false)}.` : `${ask.filled ? "This job is filled. " : ""}We’d like to consider you for other jobs too, if you agree.`}</p>
      <blockquote className="mt-4 rounded-lg bg-ink-50 px-4 py-3 text-sm text-ink-800">{ask.words}</blockquote>
      <ActionForm action={action} className="mt-5">
        {Object.entries({ ...who, answer: ask.yes ? "no" : "yes" }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        {ask.yes ? <Submit className="btn-outline btn-sm" confirm="Take back your yes? We also take you out of any job we added you to since, unless you have an offer there.">Take it back</Submit> : <Submit>I agree, keep my details</Submit>}
      </ActionForm>
      {!ask.yes && <p className="mt-3 text-sm text-ink-500">You don’t have to answer. Without a yes, what you sent is deleted {ask.until ? `on ${showDay(ask.until)}` : "within 12 months of this job closing"}, as we promised.</p>}
    </section>
  );
}
