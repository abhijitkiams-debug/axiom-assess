"use client";

import { useState, useTransition } from "react";
import { setRoundCriteria } from "@/app/console/interview-actions";

/** interview-scheduling FR-006: the interview round's scorecard criteria, one per line. */
export function RoundCriteria({ roundId, criteria }: { roundId: string; criteria: string[] }) {
  const [text, setText] = useState(criteria.join("\n"));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = (await setRoundCriteria(roundId, text.split("\n"))) as { error?: string; message?: string } | undefined;
      setMsg(r?.error ? { ok: false, text: r.error } : { ok: true, text: r?.message ?? "Saved." });
    });
  };
  return (
    <form onSubmit={save} className="space-y-2">
      <label className="label" htmlFor="crit">One per line, up to 8. Interviewers rate each from 1 to 5.</label>
      <textarea id="crit" className="input min-h-[7rem]" value={text} onChange={(e) => setText(e.target.value)} placeholder={"Problem solving\nCommunication\nCoding"} />
      <button className="btn-outline btn-sm" disabled={pending}>{pending ? "Saving…" : "Save criteria"}</button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-xs ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</p>}
      {criteria.length === 0 && <p className="text-xs text-amber-700">Set criteria before interviewers can send scorecards.</p>}
    </form>
  );
}
