"use client";

import { useState, useTransition } from "react";
import { decideRound, roundLink } from "@/app/console/drive-actions";
import { REASONS } from "@/lib/openings/state";
import { BookInterview,type BookingRef, type Staff } from "./BookInterview";

/** interview-scheduling: what the round page knows about one student's interview (HR view only). */
export type InterviewCell = { booking: BookingRef | null; interviewer: string | null; when: string | null; status: string; disconnected: boolean; rec: string | null };
type Row = { userId: string; name: string; rollNumber: string | null; collegeName: string; score: number | null; percentile: number | null; status: string; decision: string | null; note: string; changed: boolean; interview?: InterviewCell };
type Res = { ok?: boolean; error?: string; message?: string; data?: { token?: string | null } };

const LABEL: Record<string, string> = { SHORTLISTED: "Shortlisted", NOT_SHORTLISTED: "Not shortlisted", PASS: "Pass", FAIL: "Fail" };

/** hiring-drives Parts 2-3: pick students and set Shortlisted / Not shortlisted (tests) or Pass / Fail with a note (interviews). */
export function RoundDecisions({ roundId, kind, rows, canEdit, interviews, opening = false }: { roundId: string; kind: "TEST" | "INTERVIEW"; rows: Row[]; canEdit: boolean; /** No staff: they see the times and don't book. */ interviews?: { staff: Staff[] | null; enabled: boolean }; opening?: boolean }) {
  const [reason, setReason] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [topN, setTopN] = useState("");
  const choices = kind === "TEST" ? ["SHORTLISTED", "NOT_SHORTLISTED"] : ["PASS", "FAIL"];
  const all = rows.length > 0 && sel.size === rows.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const decide = (decision: string) => start(async () => {
    const r = (await decideRound({ roundId, userIds: [...sel], decision, ...(kind === "INTERVIEW" && note.trim() ? { note: note.trim() } : {}), ...(reason && { reason }) })) as Res;
    setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: r.message ?? "Saved." });
    if (!r.error) { setSel(new Set()); setNote(""); setReason(""); }
  });
  return (
    <div>
      {canEdit && (
        <div className="flex flex-wrap items-end gap-2 border-b border-ink-100 p-4">
          <span className="text-sm text-ink-600">{sel.size} selected</span>
          {kind === "TEST" && (
            <span className="flex items-end gap-1">
              <span><label className="label" htmlFor="d-top">Top</label><input id="d-top" type="number" min={1} max={rows.length} className="input w-20" value={topN} onChange={(e) => setTopN(e.target.value)} /></span>
              {/* rows arrive sorted by score, high first; only students with a score count */}
              <button type="button" className="btn-outline btn-sm" disabled={!(Number(topN) > 0)} onClick={() => setSel(new Set(rows.filter((r) => r.score != null).slice(0, Number(topN)).map((r) => r.userId)))}>Select top {Number(topN) > 0 ? Number(topN) : "N"}</button>
            </span>
          )}
          {kind === "INTERVIEW" && (
            <div className="min-w-[16rem] flex-1"><label className="label" htmlFor="d-note">Note (optional)</label><input id="d-note" className="input" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          )}
          {opening && (
            <div>
              <label className="label" htmlFor="d-reason">Reason, if they stop here</label>
              <select id="d-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="">Choose</option>
                {Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          )}
          {choices.map((c) => <button key={c} type="button" className={c === "SHORTLISTED" || c === "PASS" ? "btn-primary btn-sm" : "btn-outline btn-sm"} disabled={pending || !sel.size} onClick={() => decide(c)}>{LABEL[c]}</button>)}
          <button type="button" className="btn-ghost btn-sm" disabled={pending || !sel.size} onClick={() => decide("PENDING")}>Clear decision</button>
        </div>
      )}
      {msg && <p role="status" className={`px-4 pt-3 text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</p>}
      <div className="relative overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              {canEdit && <th><input type="checkbox" aria-label="Select all" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.userId)))} /></th>}
              <th>Candidate</th>{!opening && <th>Organisation</th>}{kind === "TEST" && <><th>Test</th><th className="text-right">Score</th><th className="text-right">%ile</th></>}{interviews && <><th>Interviewer</th><th>Time (IST)</th><th>Interview</th><th>Recommendation</th></>}<th>Decision</th>{canEdit && kind === "INTERVIEW" && <th>Note</th>}{interviews?.staff && <th><span className="sr-only">Booking</span></th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.userId}>
                {canEdit && <td><input type="checkbox" aria-label={`Select ${r.name}`} checked={sel.has(r.userId)} onChange={() => toggle(r.userId)} /></td>}
                <td><a href={`/console/candidates/${r.userId}`} className="font-semibold hover:underline">{r.name}</a><div className="font-mono text-xs text-ink-400">{r.rollNumber ?? ""}</div></td>
                {!opening && <td className="text-xs">{r.collegeName}</td>}
                {kind === "TEST" && <><td className="text-xs">{r.status}</td><td className="text-right tabular-nums">{r.score != null ? Math.round(r.score) : "—"}</td><td className="text-right tabular-nums">{r.percentile ?? "—"}</td></>}
                {interviews && r.interview && (
                  <>
                    <td className="text-xs">{r.interview.interviewer ?? "—"}</td>
                    <td className="whitespace-nowrap text-xs">{r.interview.when ?? "—"}</td>
                    <td className="text-xs">{r.interview.status}{r.interview.disconnected && <div className="font-medium text-amber-700">Calendar disconnected</div>}</td>
                    <td className="text-xs">{r.interview.rec && r.interview.booking ? <a href={`/console/interviews/${r.interview.booking.id}`} className="font-semibold hover:underline">{r.interview.rec}</a> : <span className="text-ink-400">—</span>}</td>
                  </>
                )}
                <td>{r.decision ? LABEL[r.decision] : <span className="text-ink-400">Pending</span>}{r.changed && <div className="text-xs font-medium text-amber-700">Result changed after decision</div>}</td>
                {canEdit && kind === "INTERVIEW" && <td className="max-w-xs text-xs">{r.note}</td>}
                {interviews?.staff && r.interview && <td><BookInterview roundId={roundId} studentId={r.userId} studentName={r.name} booking={r.interview.booking} staff={interviews.staff} enabled={interviews.enabled} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The round's shareable list link: create, copy, turn off, or replace. */
export function RoundShareLink({ roundId, token, origin }: { roundId: string; token: string | null; origin: string }) {
  const [t, setT] = useState(token);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const run = (op: "create" | "off" | "new") => {
    if (op === "new" && !confirm("Make a new link? The old link stops working.")) return;
    if (op === "off" && !confirm("Turn the link off? Anyone holding it loses access.")) return;
    start(async () => { const r = (await roundLink(roundId, op)) as Res; if (r.error) alert(r.error); else setT(r.data?.token ?? null); });
  };
  const url = t ? `${origin}/s/${t}` : "";
  return t ? (
    <div className="space-y-2">
      <input className="input font-mono text-xs" readOnly value={url} aria-label="Shareable list link" onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary btn-sm" onClick={async () => { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>{copied ? "Copied" : "Copy link"}</button>
        <button type="button" className="btn-outline btn-sm" disabled={pending} onClick={() => run("new")}>New link</button>
        <button type="button" className="btn-ghost btn-sm" disabled={pending} onClick={() => run("off")}>Turn off link</button>
      </div>
    </div>
  ) : (
    <button type="button" className="btn-outline btn-sm" disabled={pending} onClick={() => run("create")}>Create link</button>
  );
}
