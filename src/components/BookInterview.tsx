"use client";

import { useState, useTransition } from "react";
import { bookInterview, cancelInterview, rescheduleInterview, setInterviewByHand } from "@/app/console/interview-actions";
import { LENGTHS, type BookingStatus } from "@/lib/interviews";
import CopyLink from "./CopyLink";

type Res = { ok?: boolean; error?: string; message?: string } | undefined;
export type Staff = { id: string; name: string; connected: boolean };
/** `byHand` is there for an interview set without Google Calendar: its link, and the message to send the candidate. */
export type BookingRef = { id: string; interviewerId: string; date: string; time: string; minutes: number; status: BookingStatus; byHand: { link: string; message: string } | null };

/** interview-scheduling FR-003/FR-005: book, reschedule or cancel one student's interview. openings FR-A19: or set it without Google Calendar. */
export function BookInterview({ roundId, studentId, studentName, booking, staff, enabled }: { roundId: string; studentId: string; studentName: string; booking: BookingRef | null; staff: Staff[]; enabled: boolean }) {
  const live = booking?.status === "BOOKED" ? booking : null;
  const [open, setOpen] = useState(false);
  const [chosen, setHand] = useState(!enabled);
  const hand = live ? !!live.byHand : chosen;
  const list = hand ? staff : staff.filter((s) => s.connected);
  const [wanted, setWho] = useState(live?.interviewerId ?? "");
  const who = list.some((s) => s.id === wanted) ? wanted : list[0]?.id ?? "";
  const [link, setLink] = useState(live?.byHand?.link ?? "");
  const [date, setDate] = useState(live?.date ?? "");
  const [time, setTime] = useState(live?.time ?? "");
  const [minutes, setMinutes] = useState(String(live?.minutes ?? 45));
  const [notify, setNotify] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (booking?.status === "DONE") return null;
  if (!enabled && !hand) return <span className="text-xs text-ink-400">Calendar not set up</span>;

  const done = (r: Res) => {
    setMsg(r?.error ? { ok: false, text: r.error } : { ok: true, text: r?.message ?? "Saved." });
    if (!r?.error) setOpen(false);
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const slot = { interviewerId: who, date, time, minutes: Number(minutes), notify };
    start(async () => done((hand ? await setInterviewByHand({ roundId, studentId, ...slot, link }) : live ? await rescheduleInterview({ bookingId: live.id, ...slot }) : await bookInterview({ roundId, studentId, ...slot })) as Res));
  };
  const cancel = () => {
    if (!live || !confirm(`Cancel ${studentName}'s interview? ${hand ? "Nothing is emailed, so tell them yourself." : "The calendar event is removed and both get a cancellation."}`)) return;
    start(async () => done((await cancelInterview(live.id)) as Res));
  };
  const f = `bk-${studentId}`;
  return (
    <div className="min-w-[9rem] space-y-1">
      {!open && (
        <div className="flex gap-1">
          <button type="button" className="btn-outline btn-sm" disabled={pending} onClick={() => { setOpen(true); setMsg(null); }}>{live ? "Reschedule" : booking?.status === "HELD" ? "Set another time" : "Book"}</button>
          {live && <button type="button" className="btn-ghost btn-sm" disabled={pending} onClick={cancel}>Cancel</button>}
        </div>
      )}
      {open && (
        <form onSubmit={submit} className="w-64 space-y-2 rounded-lg border border-ink-100 bg-white p-3">
          {enabled && !live && (
            <div><label className="label" htmlFor={`${f}-how`}>How</label>
              <select id={`${f}-how`} className="input" value={hand ? "hand" : "google"} onChange={(e) => setHand(e.target.value === "hand")}><option value="google">Google Calendar</option><option value="hand">Set it yourself</option></select></div>
          )}
          {list.length === 0 ? <p className="text-xs text-ink-500">No interviewer has connected Google Calendar yet. Ask them to connect it from the sidebar, or set it yourself.</p> : (
            <>
              <div><label className="label" htmlFor={`${f}-who`}>Interviewer</label>
                <select id={`${f}-who`} className="input" value={who} onChange={(e) => setWho(e.target.value)} required>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="label" htmlFor={`${f}-date`}>Date</label><input id={`${f}-date`} type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
                <div><label className="label" htmlFor={`${f}-time`}>Time (IST)</label><input id={`${f}-time`} type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} required /></div>
              </div>
              <div><label className="label" htmlFor={`${f}-len`}>Length</label>
                <select id={`${f}-len`} className="input" value={minutes} onChange={(e) => setMinutes(e.target.value)}>{LENGTHS.map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></div>
              {hand
                ? <div><label className="label" htmlFor={`${f}-link`}>Meeting link (optional)</label><input id={`${f}-link`} type="url" className="input" placeholder="https://" maxLength={500} value={link} onChange={(e) => setLink(e.target.value)} /></div>
                : <label className="flex items-center gap-2 text-xs text-ink-600"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Email the candidate the details</label>}
            </>
          )}
          <div className="flex gap-2">
            {list.length > 0 && <button className="btn-primary btn-sm" disabled={pending}>{pending ? "Checking…" : live ? "Move" : "Book"}</button>}
            <button type="button" className="btn-ghost btn-sm" disabled={pending} onClick={() => setOpen(false)}>Close</button>
          </div>
        </form>
      )}
      {!open && booking?.byHand && <CopyLink url={booking.byHand.message} label="Copy message" copied="Message copied" />}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`max-w-[16rem] text-xs ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</p>}
    </div>
  );
}
