import DocumentUpload from "@/components/DocumentUpload";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty } from "@/components/ui";
import { cancelLeaveRequest } from "@/app/my/leave-actions";
import { dayCount, KIND_LABEL, showDays, showSpan, STATE_LABEL, STATE_TONE } from "@/lib/leave/show";
import type { PersonLeave } from "@/lib/leave/views";
import { showDay, type Day } from "@/lib/people/fields";

const signed = (n: number) => `${n > 0 ? "+" : ""}${showDays(n)}`;

/** One person's balances, and what makes each of them up, today or on a later date. */
export function Balances({ leave: l, on, today }: { leave: PersonLeave; on: Day; today: Day }) {
  const kept = l.types.filter((t) => t.left !== null);
  return (
    <Card title={on === today ? "Balances today" : `Balances on ${showDay(on)}`} pad={false}>
      {kept.length === 0 ? <p className="p-5 text-sm text-ink-500">No balance is kept for any kind of leave here.</p> : (
        <ul className="divide-y divide-ink-100">
          {kept.map((t) => (
            <li key={t.id}>
              <details>
                <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1 px-5 py-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-400">
                  <span className="min-w-0 flex-1 break-words font-semibold">{t.name}</span>
                  {t.booked > 0 && <span className="text-ink-500">{showDays(t.booked)} booked after this</span>}
                  <span className="font-display text-xl font-semibold tabular-nums">{showDays(t.left!)}</span>
                </summary>
                <div className="px-5 pb-4 text-sm">
                  {t.about.length > 0 && <p className="mb-2 text-ink-500">{t.about.join(" ")}</p>}
                  {t.rows.length === 0 ? <p className="text-ink-500">Nothing yet this leave year.</p> : (
                    <ul className="space-y-1">
                      {t.rows.map((r, i) => (
                        <li key={i} className="flex justify-between gap-3">
                          <span className="min-w-0 break-words text-ink-700">{showDay(r.on)}: {KIND_LABEL[r.kind]}{r.on > today ? " (to come)" : r.made === "confirm" && " (to be confirmed)"}{r.lapsesOn && r.amount > 0 && `, to use by ${showDay(r.lapsesOn)}`}{r.note && `. ${r.note}`}</span>
                          <span className="tabular-nums">{signed(r.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <form className="flex flex-wrap items-end gap-3 border-t border-ink-100 px-5 py-4">
        <label className="block min-w-0"><span className="label">On another date</span><input type="date" name="on" min={today} defaultValue={on} className="input" required /></label>
        <button className="btn-outline">Show</button>
      </form>
    </Card>
  );
}

/** Someone's requests. `hr`: shown to HR who may change them. */
export function Requests({ leave: l, today, hr, readOnly }: { leave: PersonLeave; today: Day; hr?: boolean; readOnly?: boolean }) {
  if (!l.requests.length) return <Empty title="No leave yet" body={hr ? "What they ask for, or you record, appears here." : "What you ask for appears here, with the answer."} />;
  return (
    <Card title={hr ? "Leave" : "My requests"} pad={false}>
      <ul className="divide-y divide-ink-100">
        {l.requests.map((r) => {
          const open = r.state === "WAITING" || r.state === "APPROVED";
          const part = r.state === "APPROVED" && r.fromDay !== r.toDay;
          return (
            <li key={r.id} className="space-y-2 px-5 py-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0 break-words"><span className="font-semibold">{r.type}</span>: {showSpan(r)}{r.days > 0 && `, ${dayCount(r.days)}`}{r.unpaid > 0 && `, ${dayCount(r.unpaid)} unpaid`}</p>
                <Badge tone={STATE_TONE[r.state]}>{STATE_LABEL[r.state]}</Badge>
              </div>
              {r.note && <p className="break-words text-ink-700">“{r.note}”</p>}
              {r.answer && <p className="break-words text-ink-700">Answer: {r.answer}</p>}
              {r.recounted && <p className="text-ink-500">Some days became free after this was asked, and were given back.</p>}
              {r.cancelFrom && <p className="text-ink-500">Giving back the days from {showDay(r.cancelFrom)} waits for an answer.</p>}
              {r.files.map((f) => <p key={f.id}><a href={`/api/leave-files/${f.id}`} className="break-words font-semibold text-brand-700 hover:underline">{f.name}</a></p>)}
              {open && !readOnly && (
                <div className="flex flex-wrap items-start gap-3">
                  {(r.needsDocument || r.files.length > 0) && <DocumentUpload ask={r.id} name={`for ${showSpan(r)}`} label={r.needsDocument ? "Add the document needed" : "Add another document"} to="/api/leave-files" />}
                  {(hr || r.toDay >= today) && !r.cancelFrom && (
                    <details className="min-w-0">
                      <summary className="btn-ghost btn-sm cursor-pointer">{part ? "Cancel or come back early" : "Cancel"}<span className="sr-only"> {showSpan(r)}</span></summary>
                      <ActionForm action={cancelLeaveRequest} className="mt-2">
                        <input type="hidden" name="id" value={r.id} />
                        {part && <label className="block"><span className="label">First day to give back</span><input type="date" name="from" min={r.fromDay} max={r.toDay} defaultValue={r.fromDay < today && today <= r.toDay ? today : r.fromDay} className="input" required /></label>}
                        <Submit className="btn-outline btn-sm mt-2">{part ? "Give the days back" : "Cancel this leave"}</Submit>
                      </ActionForm>
                    </details>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
