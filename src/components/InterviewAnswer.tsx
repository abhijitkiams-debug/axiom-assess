"use client";
import { createContext, useContext, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import type { ActionResult } from "@/app/console/actions";
import type { Choices } from "@/lib/interview-times/mine";
import { fmtSlot } from "@/lib/interviews";
import { Notice } from "./forms";

const Say = createContext<(s: ActionResult) => void>(() => {});

/** Around every interview on a page. An answer can move the interview to another list or take its buttons away, so what came of it is said here, and the keyboard comes along. */
export function Answers({ children, className }: { children: ReactNode; className?: string }) {
  const [state, setState] = useState<ActionResult>();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state) ref.current?.focus(); }, [state]);
  return (
    <Say.Provider value={setState}>
      <div className={className}>
        <div ref={ref} tabIndex={-1} className={state ? "scroll-mt-20 rounded-lg focus:outline-none" : "hidden"}><Notice state={state} /></div>
        {children}
      </div>
    </Say.Provider>
  );
}

type Act = (x: { say: "yes" | "none" | "other"; startsAt: string; asked: string; to?: string }) => Promise<ActionResult>;
const NOT_SENT = { error: "It wasn’t saved. Check your connection and try again." };

/** One interview: say yes to its time, choose another, or none. `asked`: when this time was put to them, so an answer never lands on another. `yes`: this side has said yes. `fixed`: why its time can't be changed here. `of`: which one, for a screen reader. */
export default function InterviewAnswer({ startsAt, asked, held, yes, fixed, interviewer = false, of, act, times }: { startsAt: string; asked: string; held: boolean; yes: boolean; fixed: string | null; interviewer?: boolean; of: string; act: Act; times: () => Promise<Choices> }) {
  const say = useContext(Say), name = useId();
  const [busy, start] = useTransition();
  const [list, setList] = useState<string[] | "loading" | null>(null);
  const [to, setTo] = useState("");
  const panel = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null);
  const open = list !== null;
  const looking = useRef(0); // the last look; what an earlier one finds comes too late
  const close = () => { looking.current++; setList(null); setTo(""); };
  // The time changed under an open list, by an answer or on the server: what was offered no longer holds.
  useEffect(close, [startsAt, asked, held]);
  useEffect(() => { if (open) panel.current?.focus(); }, [open]);

  const send = (x: { say: "yes" | "none" | "other"; to?: string }) => {
    if (busy) return;
    start(async () => {
      try { say(await act({ ...x, startsAt, asked })); } catch { say(NOT_SENT); }
    });
  };
  const look = async () => {
    if (busy || open) return;
    const mine = ++looking.current;
    setList("loading");
    const r = await times().catch(() => ({ error: "The times couldn’t be loaded. Check your connection and try again." }));
    if (mine !== looking.current) return;
    if ("times" in r) return setList(r.times);
    say(r);
    setList(null);
  };
  const back = () => { close(); opener.current?.focus(); };
  const none = held && <button type="button" className="btn-ghost btn-sm" aria-disabled={busy} onClick={() => send({ say: "none" })}>{interviewer ? "I can’t take this one" : fixed ? "It doesn’t suit me" : "None of these suits me"}<span className="sr-only">: {of}</span></button>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {held && !yes && <button type="button" className="btn-primary btn-sm" aria-disabled={busy} onClick={() => send({ say: "yes" })}>{busy && !open ? "Saving…" : "Yes, this suits me"}<span className="sr-only">: {of}</span></button>}
        {!fixed && <button ref={opener} type="button" className="btn-outline btn-sm" aria-expanded={open} onClick={() => (open ? back() : void look())}>{held ? "Choose another time" : "Move it"}<span className="sr-only">: {of}</span></button>}
        {(interviewer || fixed) && none}
      </div>
      {fixed && <p className="text-xs text-ink-500">{fixed}</p>}
      {open && (
        <div ref={panel} tabIndex={-1} className="scroll-mt-20 space-y-3 border-t border-ink-100 pt-3 focus:outline-none">
          {list === "loading" ? <p role="status" className="text-sm text-ink-500">Looking for free times…</p> : list.length === 0 ? (
            <p className="text-sm text-ink-700">No other time is free in the next ten working days.{!held && " Tell HR if you can’t make this one."}</p>
          ) : (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); send({ say: "other", to }); }}>
              {!held && <p className="text-sm text-ink-700">As soon as you choose another time, the one you have is given up. The new one is booked once {interviewer ? "the candidate" : "your interviewer"} says yes.</p>}
              <fieldset>
                <legend className="label">Free times (Indian time)</legend>
                <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                  {list.map((t) => <label key={t} className="flex min-h-9 items-center gap-2 text-sm"><input type="radio" name={name} value={t} required checked={to === t} onChange={() => setTo(t)} /> {fmtSlot(new Date(t))}</label>)}
                </div>
              </fieldset>
              <button className="btn-primary btn-sm" aria-disabled={busy}>{busy ? "Saving…" : "Ask for this time"}</button>
            </form>
          )}
          {list !== "loading" && <div className="flex flex-wrap gap-2">{!interviewer && !fixed && none}<button type="button" className="btn-ghost btn-sm" onClick={back}>Back</button></div>}
        </div>
      )}
    </div>
  );
}
