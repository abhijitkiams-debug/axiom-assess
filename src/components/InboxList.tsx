"use client";
import { useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/app/console/actions";
import { answerCorrections, answerSwapped } from "@/app/my/attendance-actions";
import { answerItem } from "@/app/my/desk-actions";
import { answerLeave, answerLeaveCancel } from "@/app/my/leave-actions";
import Link from "@/components/Link";
import { Notice } from "@/components/forms";
import { Badge, Card } from "@/components/ui";
import type { Act, Waits } from "@/lib/inbox";
import { showDay } from "@/lib/people/fields";

/** What a yes and a no are called, and who reads why not; without that, no reason is asked for. */
const SAYS: Record<Act["as"], { yes: string; no: string; why?: (who: string) => string }> = {
  leave: { yes: "Approve", no: "Turn down", why: (who) => `${who} sees this.` }, fix: { yes: "Approve", no: "Turn down", why: (who) => `${who} sees this.` }, swap: { yes: "Approve", no: "Turn down", why: () => "Both see this." },
  giveBack: { yes: "Agree", no: "Keep the leave" }, item: { yes: "I have it", no: "I don’t have it" },
};
const send = (r: Waits, act: Act, yes: boolean, reason: string): Promise<ActionResult> =>
  act.as === "item" ? answerItem(r.id, act.seq, yes) : act.as === "giveBack" ? answerLeaveCancel(r.id, yes) : (act.as === "leave" ? answerLeave : act.as === "fix" ? answerCorrections : answerSwapped)([r.id], yes, reason);

/** What waits, late first. What a yes or a no settles is answered here, by the same actions as on its own page; the rest opens. `of`: its kind, `lateSays`: how late. */
export default function InboxList({ title, rows }: { title: string; rows: (Waits & { of: string; lateSays: string })[] }) {
  const [busy, start] = useTransition(), [state, setState] = useState<ActionResult>();
  const [no, setNo] = useState<string | null>(null), [reason, setReason] = useState(""), at = useRef<HTMLDivElement>(null);
  const answer = (r: Waits, act: Act, yes: boolean, text = "") => start(async () => {
    const said = await send(r, act, yes, text).catch((): ActionResult => ({ error: "It wasn’t saved. Check your connection and try again." }));
    setState(said);
    if (said?.ok) { setNo(null); setReason(""); } else at.current?.scrollIntoView({ block: "start" }); // why not stands above the list
    at.current?.focus({ preventScroll: true }); // the line goes away with its buttons
  });
  return (
    <div ref={at} role="group" aria-label={title} tabIndex={-1} className="scroll-mt-24 space-y-4 focus:outline-none">
      <Notice state={state} />
      {rows.length > 0 && (
        <Card title={title} pad={false}>
          <ul className="divide-y divide-ink-100">
            {rows.map((r) => {
              const key = `${r.kind} ${r.id}`, says = r.act && SAYS[r.act.as], name = <span className="sr-only">, {r.what}</span>;
              return (
                <li key={key} className="flex flex-wrap items-start gap-x-6 gap-y-3 px-5 py-4 text-sm">
                  <div className="min-w-0 flex-1 basis-64 space-y-1">
                    <p className="break-words"><Link href={r.href} className="font-semibold text-ink-900 hover:underline">{r.what}</Link> <span className="text-ink-500">{r.of}</span></p>
                    {r.detail && <p className="break-words text-ink-700">{r.detail}</p>}
                  </div>
                  <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-ink-600">{r.word} {showDay(r.since)}{r.late && <Badge tone="red">{r.lateSays}</Badge>}</p>
                  {says && r.act && (no === key ? (
                    <form className="w-full space-y-2" onSubmit={(e) => { e.preventDefault(); answer(r, r.act!, false, reason); }}>
                      <label className="block"><span className="label">Why not? {says.why!(r.what)}</span><textarea className="input" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus /></label>
                      <span className="flex gap-2"><button className="btn-danger btn-sm min-h-11 sm:min-h-0" disabled={busy}>{says.no}</button><button type="button" className="btn-ghost btn-sm min-h-11 sm:min-h-0" onClick={() => { setNo(null); setReason(""); }}>Back</button></span>
                    </form>
                  ) : (
                    <span className="flex gap-2">
                      <button type="button" className="btn-primary btn-sm min-h-11 sm:min-h-0" disabled={busy} onClick={() => answer(r, r.act!, true)}>{says.yes}{name}</button>
                      <button type="button" className="btn-outline btn-sm min-h-11 sm:min-h-0" disabled={busy} onClick={() => {
                        if (says.why) { setReason(""); setNo(key); }
                        else if (r.act!.as !== "item" || window.confirm(`Tell ${r.act!.desk} that you don’t have ${r.act!.tag}?`)) answer(r, r.act!, false);
                      }}>{says.no}{name}</button>
                    </span>
                  ))}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
