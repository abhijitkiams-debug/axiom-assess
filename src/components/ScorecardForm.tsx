"use client";

import { useState, useTransition } from "react";
import { submitScorecard } from "@/app/console/interview-actions";
import { NOTES_MAX, REC_LABEL, type Recommendation } from "@/lib/interviews";

/** interview-scheduling FR-007: rate each criterion 1-5, recommend Hire / No hire / Hold, write feedback. */
export function ScorecardForm({ bookingId, criteria, initial }: { bookingId: string; criteria: string[]; initial: { ratings: Record<string, number>; recommendation: Recommendation; notes: string } | null }) {
  const [ratings, setRatings] = useState<Record<string, number>>(() => Object.fromEntries(criteria.filter((c) => initial?.ratings[c]).map((c) => [c, initial!.ratings[c]])));
  const [rec, setRec] = useState<Recommendation | "">(initial?.recommendation ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = (await submitScorecard({ bookingId, ratings, recommendation: rec, notes })) as { error?: string; message?: string } | undefined;
      setMsg(r?.error ? { ok: false, text: r.error } : { ok: true, text: r?.message ?? "Saved." });
    });
  };
  if (!criteria.length) return <p className="text-sm text-amber-700">HR hasn&apos;t set the criteria for this round yet, so there&apos;s nothing to rate.</p>;
  return (
    <form onSubmit={submit} className="space-y-5">
      {criteria.map((c, ci) => (
        <fieldset key={c}>
          <legend className="label">{c}</legend>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold transition focus-within:ring-2 focus-within:ring-brand-400 ${ratings[c] === n ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 text-ink-600 hover:border-ink-400"}`}>
                <input type="radio" className="sr-only" name={`r-${ci}`} value={n} checked={ratings[c] === n} onChange={() => setRatings((r) => ({ ...r, [c]: n }))} required />
                {n}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <fieldset>
        <legend className="label">Recommendation</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(REC_LABEL) as Recommendation[]).map((k) => (
            <label key={k} className={`cursor-pointer rounded-lg border px-4 py-2 text-sm font-semibold transition focus-within:ring-2 focus-within:ring-brand-400 ${rec === k ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 text-ink-600 hover:border-ink-400"}`}>
              <input type="radio" className="sr-only" name="rec" value={k} checked={rec === k} onChange={() => setRec(k)} required />
              {REC_LABEL[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="label" htmlFor="sc-notes">Feedback</label>
        <textarea id="sc-notes" className="input min-h-[8rem]" maxLength={NOTES_MAX} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What went well, what didn't, what the next round should probe." />
        <span className="mt-1 block text-right text-xs text-ink-400">{notes.length.toLocaleString("en-IN")} / 2,000</span>
      </div>
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : initial ? "Update scorecard" : "Send scorecard"}</button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</p>}
    </form>
  );
}
