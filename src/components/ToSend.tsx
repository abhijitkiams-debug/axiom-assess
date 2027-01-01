"use client";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { giveMessageBack, sayWhat } from "@/app/agent-actions";
import type { ActionResult } from "@/app/console/actions";
import type { Card as Message } from "@/lib/agent/list";
import { showDay } from "@/lib/people/fields";
import CopyLink from "./CopyLink";

const NTH = ["First message", "Second message", "Third message"];
type Step = "start" | "sent?" | "not now" | "wrong";

/** Messages to press send on, one after another (agent-chases FR-B2 to B5). `agent`: on the Agent page, those their sender didn't send. */
export default function ToSend({ cards, agent }: { cards: (Message & { by?: string })[]; agent?: "sends" | "sees" }) {
  const list = useRef<HTMLUListElement>(null), heading = useRef<HTMLParagraphElement>(null);
  const [said, setSaid] = useState("");
  /** The card is gone once the page is drawn again, so the focus goes on to the next one, or to what was said. `stays`: something of it still waits. */
  const gone = (id: string, text: string, stays?: boolean) => {
    const i = cards.findIndex((c) => c.id === id), next = stays ? cards[i] : cards[i + 1] ?? cards[i - 1];
    setSaid(text);
    (next ? list.current?.querySelector<HTMLElement>(`[data-card="${next.id}"]`) : heading.current)?.focus();
  };
  return (
    <>
      <p ref={heading} tabIndex={-1} role="status" className="mb-4 text-sm font-medium text-emerald-800 focus:outline-none empty:mb-0">{said}</p>
      <ul ref={list} className="space-y-4">{cards.map((c) => <One key={c.id} c={c} agent={agent} gone={gone} />)}</ul>
    </>
  );
}

function One({ c, agent, gone }: { c: Message & { by?: string }; agent?: "sends" | "sees"; gone: (id: string, text: string, stays?: boolean) => void }) {
  const [step, setStep] = useState<Step>("start");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const back = () => { setError(""); setStep("start"); title.current?.focus(); }; // the button pressed is about to go
  const act = (work: () => Promise<ActionResult>, text: string, stays?: boolean) => start(async () => {
    setError("");
    const r = await work().catch((): ActionResult => ({ error: "It wasn’t saved. Check your connection and try again." }));
    if (r?.error) setError(r.error); else { back(); gone(c.id, text, stays); }
  });
  const say = (what: string, text: string) => act(() => sayWhat(c.id, what, c.things.map((t) => t.id)), text);
  const wrong = (ids: string[]) => { const stays = ids.length < c.things.length; act(() => sayWhat(c.id, "WRONG", ids), stays ? "Thank you. The rest still waits to be sent." : `Thank you. ${c.to} isn’t asked about it any more.`, stays); };
  // Things of one kind read alike, so they are chosen together.
  const kinds = [...new Set(c.things.map((t) => t.words))].map((words) => ({ words, ids: c.things.filter((t) => t.words === words).map((t) => t.id) }));
  return (
    <li className="card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 ref={title} tabIndex={-1} data-card={c.id} className="break-words font-semibold text-ink-900 focus:outline-none focus-visible:underline">{c.to}</h3>
        <p className="text-sm text-ink-500">{c.by ? `${c.by} didn’t send it` : `${NTH[c.nth - 1] ?? "Another message"}${c.before ? `, asked ${showDay(c.before)}` : ""}`}</p>
      </div>
      <p className="mt-3 max-w-[65ch] whitespace-pre-wrap break-words rounded-xl bg-ink-50 px-4 py-3 text-sm leading-relaxed text-ink-800">{c.text}</p>
      {agent !== "sees" && (
        <div className="mt-4 space-y-3">
          {step === "start" && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <a href={`/api/reminders/${c.id}/open${agent ? "?from=agent" : ""}`} target="_blank" rel="noreferrer" className="btn-primary" onClick={() => setTimeout(() => setStep("sent?"))/* after the browser has followed the link, which goes */}>Open WhatsApp<span className="sr-only"> for {c.to}, in a new tab</span></a>
                <CopyLink url={c.text} label="Copy" copied="Copied" of={`the message for ${c.to}`} done={() => setStep("sent?")} />
                {agent && <button type="button" className="btn-outline btn-sm" disabled={busy} onClick={() => act(() => giveMessageBack(c.id), `Given back to ${c.by}.`)}>Give back<span className="sr-only"> the message for {c.to}</span></button>}
                <button type="button" className="btn-ghost btn-sm" onClick={() => setStep("not now")}>Not now<span className="sr-only"> for {c.to}</span></button>
              </div>
              <p className="text-xs text-ink-500">{c.direct ? `WhatsApp opens at ${c.to}.` : `WhatsApp asks whom to send it to. Choose ${c.to}.`}</p>
            </>
          )}
          {step === "sent?" && (
            <Ask q="Did you send it?">
              <button type="button" className="btn-primary" disabled={busy} onClick={() => say("SENT", `Sent to ${c.to}.`)}>{busy ? "Saving…" : "Sent"}</button>
              <button type="button" className="btn-outline" disabled={busy} onClick={back}>No</button>
            </Ask>
          )}
          {step === "not now" && (
            <Ask q="Why not now?">
              <button type="button" className="btn-outline" disabled={busy} onClick={() => say("TOLD", `Noted. You told ${c.to} yourself.`)}>I told them myself</button>
              <button type="button" className="btn-outline" disabled={busy} onClick={() => say("AWAY", `Noted. ${c.to} isn’t asked for 5 working days.`)}>They are away</button>
              <button type="button" className="btn-outline" disabled={busy} onClick={() => (kinds.length > 1 ? setStep("wrong") : wrong(c.things.map((t) => t.id)))}>This is wrong</button>
              <button type="button" className="btn-ghost" disabled={busy} onClick={back}>Back</button>
            </Ask>
          )}
          {step === "wrong" && (
            <form onSubmit={(e) => { e.preventDefault(); wrong(new FormData(e.currentTarget).getAll("wrong").flatMap((i) => kinds[Number(i)].ids)); }}>
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-semibold text-ink-900">What is wrong?</legend>
                {kinds.map((k, i) => <label key={k.words} className="flex items-center gap-2.5 py-1 text-sm text-ink-800"><input type="checkbox" name="wrong" value={i} autoFocus={i === 0} className="h-4 w-4" />{k.words}{k.ids.length > 1 && ` (all ${k.ids.length})`}</label>)}
              </fieldset>
              <div className="mt-3 flex flex-wrap gap-2"><button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Stop asking about it"}</button><button type="button" className="btn-ghost" disabled={busy} onClick={back}>Back</button></div>
            </form>
          )}
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        </div>
      )}
    </li>
  );
}

/** A question takes the place of the buttons, and the focus with it. */
function Ask({ q, children }: { q: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={q}>
      <p tabIndex={-1} ref={focus} className="mb-2 text-sm font-semibold text-ink-900 focus:outline-none">{q}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
const focus = (e: HTMLElement | null) => e?.focus(); // one and the same, so it runs when the question appears and not on every drawing
