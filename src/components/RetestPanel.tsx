"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { allowRetest } from "@/app/console/retest-actions";

export type RetestRow = { userId: string; name: string; sub: string; college: string; status: string; attemptId: string | null };
type Res = { ok?: boolean; error?: string; message?: string };

/** retest: pick students (Terminated, Invalidated, Finished, Did not start) and allow a re-test until a deadline. */
export function RetestPanel({ assessmentId, rows, defaultUntil, minUntil, maxUntil }: { assessmentId: string; rows: RetestRow[]; defaultUntil: string; minUntil: string; maxUntil: string }) {
  const router = useRouter();
  const statuses = useMemo(() => [...new Set(rows.map((r) => r.status))].sort(), [rows]);
  const [status, setStatus] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [until, setUntil] = useState(defaultUntil);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const shown = rows.filter((r) => !status || r.status === status);
  const allShown = shown.length > 0 && shown.every((r) => sel.has(r.userId));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const submit = () => {
    if (!confirm(`Allow a re-test for ${sel.size} candidate${sel.size === 1 ? "" : "s"}? Their current result stops counting and stays as history.`)) return;
    start(async () => {
      const r = (await allowRetest({ assessmentId, userIds: [...sel], openUntil: `${until}:00+05:30` })) as Res;
      setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: r.message ?? "Done." });
      if (!r.error) { setSel(new Set()); router.refresh(); }
    });
  };
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3 border-b border-ink-100 p-4">
        <div><label className="label" htmlFor="rt-status">Status</label>
          <select id="rt-status" className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{statuses.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
        <div><label className="label" htmlFor="rt-until">Re-test open until (IST)</label>
          <input id="rt-until" type="datetime-local" className="input" value={until} min={minUntil} max={maxUntil} onChange={(e) => setUntil(e.target.value)} /></div>
        <button type="button" className="btn-primary btn-sm" disabled={pending || !sel.size || !until} onClick={submit}>{pending ? "Saving…" : `Allow re-test (${sel.size})`}</button>
      </div>
      {msg && <p role="status" className={`px-4 pt-3 text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</p>}
      {shown.length === 0 ? <p className="p-5 text-sm text-ink-500">{status ? "No candidates with this status. Choose another status." : "No candidates yet. Assigned candidates appear here."}</p> : (
        <div className="max-h-[28rem] overflow-auto">
          <table className="table">
            <thead><tr><th><input type="checkbox" aria-label="Select all shown" checked={allShown} onChange={() => setSel((s) => { const n = new Set(s); shown.forEach((r) => (allShown ? n.delete(r.userId) : n.add(r.userId))); return n; })} /></th><th>Candidate</th><th>Organisation</th><th>Status</th><th /></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.userId}>
                  <td><input type="checkbox" aria-label={`Select ${r.name}`} checked={sel.has(r.userId)} onChange={() => toggle(r.userId)} /></td>
                  <td><a href={`/console/candidates/${r.userId}`} className="font-semibold hover:underline">{r.name}</a><div className="text-xs text-ink-400">{r.sub}</div></td>
                  <td className="text-xs">{r.college}</td>
                  <td className="text-xs">{r.status}</td>
                  <td className="text-right">{r.attemptId && <a href={`/console/attempts/${r.attemptId}`} className="text-xs font-semibold text-brand-600">Review →</a>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** retest FR-001: one student's "Allow re-test" on their attempt page. */
export function RetestOne({ assessmentId, userId, defaultUntil, minUntil, maxUntil }: { assessmentId: string; userId: string; defaultUntil: string; minUntil: string; maxUntil: string }) {
  const router = useRouter();
  const [until, setUntil] = useState(defaultUntil);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div><label className="label" htmlFor="rt1-until">Re-test open until (IST)</label>
        <input id="rt1-until" type="datetime-local" className="input" value={until} min={minUntil} max={maxUntil} onChange={(e) => setUntil(e.target.value)} /></div>
      <button type="button" className="btn-outline btn-sm" disabled={pending || !until} onClick={() => {
        if (!confirm("Allow a re-test? This result stops counting and stays as history.")) return;
        start(async () => {
          const r = (await allowRetest({ assessmentId, userIds: [userId], openUntil: `${until}:00+05:30` })) as Res;
          setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: r.message ?? "Done." });
          if (!r.error) router.refresh();
        });
      }}>{pending ? "Saving…" : "Allow re-test"}</button>
      {msg && <p role="status" className={`w-full text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</p>}
    </div>
  );
}
