"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/console/actions";
import { decideApplicants, giveStatusLink, moveApplicants } from "@/app/console/opening-actions";
import { REASONS, STAGE_LABEL, STAGE_TONE, type Stage } from "@/lib/openings/state";
import CopyLink from "./CopyLink";
import { ActionForm, Submit } from "./forms";
import { useReadOnly } from "./ReadOnly";
import { Passwords } from "./GiveSignIns";
import { Badge, cx } from "./ui";

/** `stopped`: turned down by HR, so it can be undone. `moved`: has been in the rounds, so is never deleted here. */
export type ApplicantRow = { id: string; name: string; contact: string; on: string; source: string; stage: Stage; reason: string | null; stopped: boolean; moved: boolean; applied: number; twin: string | null };

/** What HR can do with the people chosen: only what fits at least one of them is offered. */
export function Decide({ openingId, closed, chosen, onDone }: { openingId: string; closed: boolean; chosen: ApplicantRow[]; onDone?: () => void }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [said, setSaid] = useState<ActionResult>();
  const [pending, start] = useTransition();
  const ids = (fits: (r: ApplicantRow) => boolean) => chosen.filter(fits).map((r) => r.id);
  const waiting = ids((r) => r.stage === "RECEIVED");
  const going = ids((r) => r.stage === "RECEIVED" || r.stage === "IN_PROGRESS");
  const stopped = ids((r) => r.stopped);
  const junk = ids((r) => !r.moved);
  const send = (to: "down" | "back" | "delete", who: string[]) => start(async () => {
    const r = await decideApplicants({ openingId, ids: who, to, reason, note });
    setSaid(r);
    if (r?.error) return;
    setReason(""); setNote("");
    onDone?.();
    if (to === "delete" && !onDone) router.push(`/console/openings/${openingId}`);
  });
  const some = (n: number) => (n === chosen.length ? "" : ` (${n})`);
  if (useReadOnly()) return null;
  return (
    <div className="space-y-4">
      {chosen.length > 0 && !closed && waiting.length > 0 && (
        <button type="button" className="btn-primary" onClick={() => router.push(`/console/openings/${openingId}/move?${new URLSearchParams(waiting.map((id) => ["a", id]))}`)}>Move to round 1{some(waiting.length)}</button>
      )}
      {going.length > 0 && (
        <div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="block"><span className="label">Turn down because of</span>
              <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="">Choose a reason</option>
                {Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="block min-w-0 flex-1 basis-56"><span className="label">Note for HR (optional)</span><input className="input" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <button type="button" className="btn-outline" disabled={pending || !reason} onClick={() => send("down", going)}>Turn down{some(going.length)}</button>
          </div>
          <p className="mt-2 text-xs text-ink-500">They’ll see “Not going ahead” on their status page, never the reason.</p>
        </div>
      )}
      {(stopped.length > 0 || junk.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {stopped.length > 0 && !closed && <button type="button" className="btn-outline btn-sm" disabled={pending} onClick={() => send("back", stopped)}>Undo turning down{some(stopped.length)}</button>}
          {junk.length > 0 && <button type="button" className="btn-ghost btn-sm" disabled={pending} onClick={() => { if (window.confirm(`Delete ${junk.length === 1 ? "this application" : `these ${junk.length} applications`} and the resumes for good? This can’t be undone.`)) send("delete", junk); }}>Delete{some(junk.length)}</button>}
        </div>
      )}
      <p role="status" className={cx("text-sm", said?.error ? "text-rose-700" : "text-emerald-700", !said && "sr-only")}>{said?.error ?? said?.message}</p>
    </div>
  );
}

const CELL = "max-md:!border-0 max-md:!py-0.5";

/** The list HR chooses from. On a phone each person is a stacked row. */
export default function Applicants({ openingId, closed, rows }: { openingId: string; closed: boolean; rows: ApplicantRow[] }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const chosen = rows.filter((r) => sel.has(r.id));
  const all = rows.length > 0 && chosen.length === rows.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const looks = useReadOnly();
  return (
    <div>
      {!looks && <div className="border-b border-ink-100 p-4">
        <label className="flex w-fit items-center gap-3 text-sm text-ink-700">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} />
          {chosen.length ? `${chosen.length} chosen` : "Choose everyone on this page"}
        </label>
        <div className={chosen.length ? "mt-4" : ""}><Decide openingId={openingId} closed={closed} chosen={chosen} onDone={() => setSel(new Set())} /></div>
      </div>}
      <table className="table block md:table">
        <thead className="sr-only md:not-sr-only md:table-header-group"><tr>{!looks && <th scope="col"><span className="sr-only">Choose</span></th>}<th scope="col">Name</th><th scope="col">Applied</th><th scope="col">Source</th><th scope="col">Stage</th></tr></thead>
        <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
          {rows.map((r) => (
            <tr key={r.id} className={cx("relative block py-2.5 pr-1 md:static md:table-row md:p-0", !looks && "pl-10")}>
              {!looks && <td className={cx(CELL, "max-md:absolute max-md:left-1 max-md:top-3 md:w-10")}><input type="checkbox" className="h-4 w-4 accent-brand-600" aria-label={`Choose ${r.name}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>}
              <td className={cx(CELL, "max-md:block")}>
                <Link href={`/console/openings/${openingId}/${r.id}`} className="break-words font-semibold hover:underline">{r.name}</Link>
                <div className="break-all text-xs text-ink-500">{r.contact}</div>
                {r.applied > 1 && <div className="text-xs text-ink-500">Applied {r.applied} times</div>}
                {r.twin && <div className="text-xs font-semibold text-amber-700">Possible duplicate of {r.twin}</div>}
              </td>
              <td className={cx(CELL, "whitespace-nowrap max-md:inline-block")}>{r.on}</td>
              <td className={cx(CELL, "max-md:inline-block")}>{r.source}</td>
              <td className={cx(CELL, "max-md:block")}><Badge tone={STAGE_TONE[r.stage]}>{STAGE_LABEL[r.stage]}</Badge>{r.reason && <span className="ml-2 text-xs text-ink-500">{r.reason}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Ticked people are moved. One who already has an account starts unticked: ticking says it is the same person (BR-3). */
export function MoveIn({ openingId, ended, people }: { openingId: string; ended: string | null; people: { id: string; name: string; email: string; account: { id: string; who: string; unproven?: boolean } | null }[] }) {
  return (
    <ActionForm action={moveApplicants} className="flex flex-col-reverse" render={(s) => <Passwords state={s} />}>
      {people.length === 0 ? <p className="text-sm text-ink-500">Nobody here is left to move.</p> : (
        <div>
          <input type="hidden" name="id" value={openingId} />
          <ul className="divide-y divide-ink-100">
            {people.map((p) => (
              <li key={p.id}>
                <label className="flex items-start gap-3 py-3 text-sm">
                  <input type="checkbox" name="person" value={p.account ? `${p.id} ${p.account.id}` : p.id} defaultChecked={!p.account} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />
                  <span className="min-w-0"><span className="block break-words font-semibold">{p.name}</span><span className="block break-all text-ink-500">{p.email}</span>
                    {p.account && <span className="mt-1 block text-ink-700">This email already has an account: <b>{p.account.who}</b>. Tick if it’s the same person. {p.account.unproven ? "It was made from an application, and nobody has checked the email is theirs. They get a new password from you." : "They keep their password."}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {ended && (
            <label className="mt-4 flex items-start gap-3 rounded-lg bg-amber-50 px-3 py-3 text-sm text-ink-900">
              <input type="checkbox" name="late" value="yes" required className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />
              <span>{ended} Move them anyway.</span>
            </label>
          )}
          <div className="mt-4"><Submit pending="Moving…">Move to round 1 and download sign-ins</Submit></div>
        </div>
      )}
    </ActionForm>
  );
}

/** For someone HR added, or who lost theirs. Shown once: Axiom keeps only its fingerprint. */
export function StatusLink({ id, had }: { id: string; had: boolean }) {
  return (
    <ActionForm
      action={giveStatusLink}
      render={(s) => { const link = (s?.data as { link?: string } | undefined)?.link; return link ? <div role="status"><p className="mb-2 text-sm text-ink-700">Send them this now. It isn’t shown again.</p><CopyLink url={link} label="Copy their link" /></div> : null; }}
    >
      <input type="hidden" name="id" value={id} />
      <Submit className="btn-outline btn-sm" pending="Making…" confirm={had ? "Make a new link? The one they have stops working." : undefined}>{had ? "New status link" : "Give a status link"}</Submit>
    </ActionForm>
  );
}
