"use client";
import { useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/app/console/actions";
import { saveInterviewHours } from "@/app/console/interview-actions";
import { DAYS } from "@/lib/interview-times/free";
import { Notice } from "./forms";
import { Field } from "./ui";

export type HoursRow = { day: number; from: string; to: string };

/** When an interviewer takes interviews, how many a day at most, and their meeting link (hiring-plan FR-B1). */
export default function InterviewHours({ hours, saved, most, link }: { hours: HoursRow[]; saved: boolean; most: number; link: string }) {
  const [rows, setRows] = useState(() => (saved ? hours : [{ day: 1, from: "10:00", to: "17:00" }]).map((r, key) => ({ key, ...r })));
  const next = useRef(rows.length), add = useRef<HTMLButtonElement>(null);
  const [max, setMax] = useState(String(most)), [url, setUrl] = useState(link);
  const [state, setState] = useState<ActionResult>();
  const [busy, start] = useTransition();
  const change = (to: typeof rows) => { setState(undefined); setRows(to); };
  const set = (key: number, x: Partial<HoursRow>) => change(rows.map((r) => (r.key === key ? { ...r, ...x } : r)));
  const save = () => { if (!busy) start(async () => {
    try { setState(await saveInterviewHours({ hours: rows.map(({ day, from, to }) => ({ day, from, to })), most: max, link: url })); } catch { setState({ error: "It wasn’t saved. Check your connection and try again." }); }
  }); };
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <fieldset>
        <legend className="label">Days and times (Indian time)</legend>
        {rows.length === 0 && <p className="text-sm text-ink-500">None. Saved like this, nobody is given an interview with you.</p>}
        <ul className="space-y-3">
          {rows.map((r, i) => (
            <li key={r.key} className="flex flex-wrap items-center gap-2 text-sm">
              <select className="input w-full sm:w-40" aria-label={`Day, line ${i + 1}`} value={r.day} onChange={(e) => set(r.key, { day: Number(e.target.value) })}>{DAYS.map((d, j) => <option key={d} value={j + 1}>{d}</option>)}</select>
              <input type="time" className="input w-32" required aria-label={`From, line ${i + 1}`} value={r.from} onChange={(e) => set(r.key, { from: e.target.value })} />
              <span className="text-ink-500">to</span>
              <input type="time" className="input w-32" required aria-label={`To, line ${i + 1}`} value={r.to} onChange={(e) => set(r.key, { to: e.target.value })} />
              <button type="button" className="btn-ghost btn-sm" onClick={() => { change(rows.filter((x) => x.key !== r.key)); add.current?.focus(); }}>Remove<span className="sr-only"> line {i + 1}</span></button>
            </li>
          ))}
        </ul>
        <button ref={add} type="button" className="btn-outline btn-sm mt-3" onClick={() => change([...rows, { key: next.current++, day: Math.min((rows.at(-1)?.day ?? 0) + 1, 7), from: rows.at(-1)?.from ?? "10:00", to: rows.at(-1)?.to ?? "17:00" }])}>Add a day or time</button>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <Field label="Most a day"><input type="number" inputMode="numeric" className="input" min={1} max={12} step={1} required value={max} onChange={(e) => { setState(undefined); setMax(e.target.value); }} /></Field>
        <Field label="Your meeting link (optional)" hint="Candidates get it once a time is booked. Without one, HR has to send a link each time."><input type="url" className="input" placeholder="https://" maxLength={500} value={url} onChange={(e) => { setState(undefined); setUrl(e.target.value); }} /></Field>
      </div>
      <div className="space-y-3"><button className="btn-primary" aria-disabled={busy}>{busy ? "Saving…" : "Save hours"}</button><Notice state={state} /></div>
    </form>
  );
}
