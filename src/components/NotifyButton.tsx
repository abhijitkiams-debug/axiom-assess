"use client";
import { useState } from "react";
import { ActionButton } from "./forms";
import type { ActionResult } from "@/app/console/actions";

/** notify-students FR-1/FR-4: shows who will get the email, confirms, then shows what happened. */
export default function NotifyButton({ action, count, noEmail, what }: { action: () => Promise<ActionResult>; count: number; noEmail: number; what: string }) {
  const [r, setR] = useState<ActionResult>();
  const reach = count - noEmail;
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-600">
        {count === 0 ? "No candidates to email yet." : `${reach} ${reach === 1 ? "candidate" : "candidates"} will get ${what}.${noEmail ? ` ${noEmail} without an email address are skipped.` : ""}`}
      </p>
      {reach > 0 && (
        <ActionButton action={action} onResult={(x) => setR(x as ActionResult)} confirm={`Email ${reach} ${reach === 1 ? "candidate" : "candidates"}?${noEmail ? ` ${noEmail} have no email and are skipped.` : ""}`}>
          Email candidates
        </ActionButton>
      )}
      {r?.error && <p role="alert" className="text-xs text-rose-700">{r.error}</p>}
      {r?.message && <p role="status" className={r.ok ? "text-xs text-emerald-800" : "text-xs text-amber-800"}>{r.message}</p>}
    </div>
  );
}
