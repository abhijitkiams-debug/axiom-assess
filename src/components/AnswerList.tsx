"use client";
import { useState, useTransition, type ReactNode } from "react";
import type { ActionResult } from "@/app/console/actions";
import { Notice } from "@/components/forms";
import { useReadOnly } from "@/components/ReadOnly";
import { Badge, Card } from "@/components/ui";
import { showDay } from "@/lib/people/fields";

/** `was`: answered already, and may be answered the other way. */
export type ToAnswer = { id: string; who: string; day: string; body: ReactNode; was?: "yes" | "no" };

/** Days that wait for a yes or a no, one by one or several at once. `why`: who reads the reason for a no; without it none is asked for. */
export default function AnswerList({ title, rows, action, why }: { title: string; rows: ToAnswer[]; action: (ids: string[], yes: boolean, reason: string) => Promise<ActionResult>; why?: "one" | "both" }) {
  const [busy, start] = useTransition();
  const [state, setState] = useState<ActionResult>();
  const [ticked, setTicked] = useState<string[]>([]);
  const [no, setNo] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const open = rows.filter((r) => !r.was), chosen = ticked.filter((id) => open.some((r) => r.id === id));
  const looks = useReadOnly(), several = open.length > 1 && !looks;
  const send = (ids: string[], yes: boolean, text = "") => start(async () => {
    try {
      const r = await action(ids, yes, text);
      setState(r);
      if (r?.ok) { setNo(null); setReason(""); }
    } catch { setState({ error: "It wasn’t saved. Check your connection and try again." }); }
  });
  // Stays after the last answer, so that "Approved." is still read.
  if (!rows.length) return <Notice state={state} />;
  return (
    <div className="space-y-4">
      <Notice state={state} />
      <Card title={title} pad={false}>
        {several && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={chosen.length === open.length} onChange={(e) => setTicked(e.target.checked ? open.map((r) => r.id) : [])} /> All {open.length}</label>
            <button type="button" className="btn-primary btn-sm" disabled={busy || !chosen.length} onClick={() => send(chosen, true)}>Approve {chosen.length || ""} chosen</button>
          </div>
        )}
        <ul className="divide-y divide-ink-100">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-3 px-5 py-4 text-sm">
              {several && !r.was && <input type="checkbox" aria-label={`Choose ${r.who}, ${showDay(r.day)}`} className="mt-0.5 h-4 w-4 accent-brand-600" checked={chosen.includes(r.id)} onChange={(e) => setTicked(e.target.checked ? [...chosen, r.id] : chosen.filter((x) => x !== r.id))} />}
              <div className="min-w-0 flex-1 basis-56 space-y-1">{r.body}</div>
              {no === r.id ? (
                <form className="w-full space-y-2" onSubmit={(e) => { e.preventDefault(); send([r.id], false, reason); }}>
                  <label className="block"><span className="label">Why not? {why === "both" ? "Both see this." : `${r.who} sees this.`}</span><textarea className="input" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus /></label>
                  <span className="flex gap-2"><button className="btn-danger btn-sm" disabled={busy}>Turn down</button><button type="button" className="btn-ghost btn-sm" onClick={() => { setNo(null); setReason(""); }}>Back</button></span>
                </form>
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  {r.was && <Badge tone={r.was === "yes" ? "green" : "gray"}>{r.was === "yes" ? "Approved" : "Turned down"}</Badge>}
                  {!looks && r.was !== "yes" && <button type="button" className={r.was ? "btn-outline btn-sm" : "btn-primary btn-sm"} disabled={busy} onClick={() => send([r.id], true)}>Approve<span className="sr-only"> {r.who}, {showDay(r.day)}</span></button>}
                  {!looks && r.was !== "no" && <button type="button" className="btn-outline btn-sm" disabled={busy} onClick={() => (why ? setNo(r.id) : send([r.id], false))}>Turn down<span className="sr-only"> {r.who}, {showDay(r.day)}</span></button>}
                </span>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
