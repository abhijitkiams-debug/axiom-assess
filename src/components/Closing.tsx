"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { decideApplicants } from "@/app/console/opening-actions";
import { REASONS } from "@/lib/openings/state";
import { cx } from "./ui";

type Row = { id: string; name: string; at: string; mine: boolean };

/** Everyone who still needs an answer, a page at a time: turned down, or kept for another job. `mine`: someone else in HR decides on them. */
export default function Closing({ openingId, rows }: { openingId: string; rows: Row[] }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");
  const [said, setSaid] = useState<{ error?: string; message?: string }>();
  const [pending, start] = useTransition();
  const may = rows.filter((r) => !r.mine);
  const chosen = may.filter((r) => sel.has(r.id)).map((r) => r.id);
  const all = may.length > 0 && chosen.length === may.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const send = (why: string) => start(async () => {
    const r = await decideApplicants({ openingId, ids: chosen, to: "down", reason: why });
    setSaid(r?.error ? r : { message: [r?.message, why === "FILLED" && "Whoever was turned down is asked on their own page whether you may keep their details."].filter(Boolean).join(" ") });
    if (!r?.error) { setSel(new Set()); setReason(""); }
  });
  return (
    <div>
      {may.length > 0 && (
        <label className="flex w-fit items-center gap-3 text-sm text-ink-700">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={all} onChange={() => setSel(all ? new Set() : new Set(may.map((r) => r.id)))} />
          {chosen.length ? `${chosen.length} chosen` : "Choose everyone listed here"}
        </label>
      )}
      <ul className="mt-3 divide-y divide-ink-100 border-y border-ink-100 text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex items-start gap-3 py-2.5">
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" aria-label={`Choose ${r.name}`} disabled={r.mine} checked={!r.mine && sel.has(r.id)} onChange={() => toggle(r.id)} />
            <div className="min-w-0"><Link href={`/console/openings/${openingId}/${r.id}`} className="break-words font-semibold hover:underline">{r.name}</Link><p className="break-words text-ink-500">{r.at}{r.mine && ". You referred them, or it’s your own application, so someone else in HR decides."}</p></div>
          </li>
        ))}
      </ul>
      {may.length > 0 && (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <button type="button" className="btn-primary" disabled={pending || !chosen.length} onClick={() => send("FILLED")}>Keep for another job</button>
          <label className="block"><span className="label">Or turn down because of</span>
            <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">Choose a reason</option>
              {Object.entries(REASONS).filter(([k]) => k !== "FILLED").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <button type="button" className="btn-outline" disabled={pending || !chosen.length || !reason} onClick={() => send(reason)}>Turn down</button>
        </div>
      )}
      <p className="mt-3 text-xs text-ink-500">Either way they’ll see “Not going ahead”, never the reason. Whoever you keep is also asked if you may keep their details. Only after a yes can you add them to another job.</p>
      <p role="status" className={cx("mt-2 text-sm", said?.error ? "text-rose-700" : "text-emerald-700", !said && "sr-only")}>{said?.error ?? said?.message}</p>
    </div>
  );
}
