"use client";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/console/actions";
import { answerCorrections } from "@/app/my/attendance-actions";
import { Notice } from "@/components/forms";
import { Card } from "@/components/ui";
import type { Waiting } from "@/lib/attendance/fixes";
import { showDay } from "@/lib/people/fields";

/** Corrections of attendance that wait for the viewer's answer. */
export default function FixApprovals({ rows }: { rows: Waiting[] }) {
  const [busy, start] = useTransition();
  const [state, setState] = useState<ActionResult>();
  const [ticked, setTicked] = useState<string[]>([]);
  const [no, setNo] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const chosen = ticked.filter((id) => rows.some((r) => r.id === id));
  const send = (ids: string[], yes: boolean, why = "") => start(async () => {
    try {
      const r = await answerCorrections(ids, yes, why);
      setState(r);
      if (r?.ok) { setNo(null); setReason(""); }
    } catch { setState({ error: "It wasn’t saved. Check your connection and try again." }); }
  });
  // Stays after the last answer, so that "Approved." is still read.
  if (!rows.length) return <Notice state={state} />;
  return (
    <div className="space-y-4">
      <Notice state={state} />
      <Card title="Attendance corrections" pad={false}>
        {rows.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={chosen.length === rows.length} onChange={(e) => setTicked(e.target.checked ? rows.map((r) => r.id) : [])} /> All {rows.length}</label>
            <button type="button" className="btn-primary btn-sm" disabled={busy || !chosen.length} onClick={() => send(chosen, true)}>Approve {chosen.length || ""} chosen</button>
          </div>
        )}
        <ul className="divide-y divide-ink-100">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-3 px-5 py-4 text-sm">
              {rows.length > 1 && <input type="checkbox" aria-label={`Choose ${r.name}, ${showDay(r.day)}`} className="mt-0.5 h-4 w-4 accent-brand-600" checked={chosen.includes(r.id)} onChange={(e) => setTicked(e.target.checked ? [...chosen, r.id] : chosen.filter((x) => x !== r.id))} />}
              <div className="min-w-0 flex-1 basis-56 space-y-1">
                <p className="break-words"><span className="font-semibold">{r.name}</span> <span className="text-ink-500">{r.number}</span></p>
                <p className="break-words">{showDay(r.day)}: {r.wants}.</p>
                {r.was && <p className="break-words text-ink-500">The day now: {r.was}.</p>}
                <p className="break-words text-ink-700">“{r.reason}”</p>
                <p className="text-ink-500">Asked {showDay(r.askedOn)}.</p>
              </div>
              {no === r.id ? (
                <form className="w-full space-y-2" onSubmit={(e) => { e.preventDefault(); send([r.id], false, reason); }}>
                  <label className="block"><span className="label">Why not? {r.name} sees this.</span><textarea className="input" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus /></label>
                  <span className="flex gap-2"><button className="btn-danger btn-sm" disabled={busy}>Turn down</button><button type="button" className="btn-ghost btn-sm" onClick={() => { setNo(null); setReason(""); }}>Back</button></span>
                </form>
              ) : (
                <span className="flex gap-2">
                  <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => send([r.id], true)}>Approve<span className="sr-only"> {r.name}, {showDay(r.day)}</span></button>
                  <button type="button" className="btn-outline btn-sm" disabled={busy} onClick={() => setNo(r.id)}>Turn down<span className="sr-only"> {r.name}, {showDay(r.day)}</span></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
