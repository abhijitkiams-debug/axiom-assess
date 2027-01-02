"use client";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/console/actions";
import { answerLeave, answerLeaveCancel } from "@/app/my/leave-actions";
import { Notice } from "@/components/forms";
import { useReadOnly } from "@/components/ReadOnly";
import { Badge, Card, Empty } from "@/components/ui";
import type { Waiting } from "@/lib/leave/requests";
import { dayCount, showDays, showSpan } from "@/lib/leave/show";
import { showDay } from "@/lib/people/fields";

/** Leave that waits for the viewer's answer. */
export default function LeaveApprovals({ rows }: { rows: Waiting[] }) {
  const [busy, start] = useTransition();
  const [state, setState] = useState<ActionResult>();
  const [ticked, setTicked] = useState<string[]>([]);
  const [no, setNo] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const asks = rows.filter((r) => !r.cancelFrom).map((r) => r.id);
  const looks = useReadOnly(), several = asks.length > 1 && !looks;
  const chosen = ticked.filter((id) => asks.includes(id));
  const send = (work: () => Promise<ActionResult>) => start(async () => {
    try {
      const r = await work();
      setState(r);
      if (r?.ok) { setNo(null); setReason(""); }
    } catch { setState({ error: "It wasn’t saved. Check your connection and try again." }); }
  });
  return (
    <div className="space-y-4">
      <Notice state={state} />
      {rows.length === 0 ? <Empty title="Nothing waiting." body="Leave that needs your answer appears here." /> : (
        <Card pad={false}>
          {several && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-3 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={chosen.length === asks.length} onChange={(e) => setTicked(e.target.checked ? asks : [])} /> All {asks.length}</label>
              <button type="button" className="btn-primary btn-sm" disabled={busy || !chosen.length} onClick={() => send(() => answerLeave(chosen, true, ""))}>Approve {chosen.length || ""} chosen</button>
            </div>
          )}
          <ul className="divide-y divide-ink-100">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-3 px-5 py-4 text-sm">
                {several && (r.cancelFrom ? <span className="w-4" /> : <input type="checkbox" aria-label={`Choose ${r.name}, ${showSpan(r)}`} className="mt-0.5 h-4 w-4 accent-brand-600" checked={chosen.includes(r.id)} onChange={(e) => setTicked(e.target.checked ? [...chosen, r.id] : chosen.filter((x) => x !== r.id))} />)}
                <div className="min-w-0 flex-1 basis-56 space-y-1">
                  <p className="break-words"><span className="font-semibold">{r.name}</span> <span className="text-ink-500">{r.number}</span></p>
                  <p className="break-words">{r.cancelFrom ? `Wants to give back ${r.type.toLowerCase()} leave from ${showDay(r.cancelFrom)}. It was ${showSpan(r)}.` : `${r.type}: ${showSpan(r)}, ${dayCount(r.days)}${r.unpaid ? `, ${dayCount(r.unpaid)} unpaid` : ""}.`}</p>
                  {r.note && <p className="break-words text-ink-700">“{r.note}”</p>}
                  <p className="break-words text-ink-500">Asked {showDay(r.askedOn)}.{!r.cancelFrom && r.after !== null && ` Has ${showDays(r.after)} left after this.`}</p>
                  {!r.cancelFrom && <p className="break-words text-ink-500">{r.away.length ? `Also away: ${r.away.slice(0, 5).map((a) => `${a.name} (${a.from === a.to ? showDay(a.from) : `${showDay(a.from)} to ${showDay(a.to)}`})`).join(", ")}${r.away.length > 5 ? ` and ${r.away.length - 5} more` : ""}.` : "Nobody else in the team is away then."}</p>}
                  {r.leaving && !r.cancelFrom && <p className="break-words text-ink-500">{r.agreedBy ? `They are leaving. ${r.agreedBy} agreed; HR’s answer is the last one.` : "They are leaving, so HR answers too."}</p>}
                  {r.needsDocument && <Badge tone="amber">Document needed</Badge>}
                  {r.files.map((f) => <a key={f.id} href={`/api/leave-files/${f.id}`} className="mr-3 break-words font-semibold text-brand-700 hover:underline">{f.name}</a>)}
                </div>
                {looks ? null : no === r.id ? (
                  <form className="w-full space-y-2" onSubmit={(e) => { e.preventDefault(); send(() => answerLeave([r.id], false, reason)); }}>
                    <label className="block"><span className="label">Why not? {r.name} sees this.</span><textarea className="input" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus /></label>
                    <span className="flex gap-2"><button className="btn-danger btn-sm" disabled={busy}>Turn down</button><button type="button" className="btn-ghost btn-sm" onClick={() => { setNo(null); setReason(""); }}>Back</button></span>
                  </form>
                ) : (
                  <span className="flex gap-2">
                    <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => send(() => (r.cancelFrom ? answerLeaveCancel(r.id, true) : answerLeave([r.id], true, "")))}>{r.cancelFrom ? "Agree" : "Approve"}<span className="sr-only"> {r.name}</span></button>
                    <button type="button" className="btn-outline btn-sm" disabled={busy} onClick={() => (r.cancelFrom ? send(() => answerLeaveCancel(r.id, false)) : setNo(r.id))}>{r.cancelFrom ? "Keep the leave" : "Turn down"}<span className="sr-only"> {r.name}</span></button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
