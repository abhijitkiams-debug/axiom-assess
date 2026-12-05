"use client";
import { useState, type ReactNode } from "react";
import { ActionForm, Submit } from "@/components/forms";
import type { ActionResult } from "@/app/console/actions";

/** Permanent delete: the button stays off until the exact name is typed (the server checks it again). */
export default function DeleteForever({ action, id, expected, children }: { action: (s: ActionResult, f: FormData) => Promise<ActionResult>; id: string; expected: string; children: ReactNode }) {
  const [typed, setTyped] = useState("");
  return (
    <ActionForm action={action} className="space-y-3">
      <div className="text-sm text-ink-600">{children}</div>
      <input type="hidden" name="id" value={id} />
      <div>
        <label className="label" htmlFor="confirm-delete">Type <span className="font-mono text-ink-900">{expected}</span> to confirm</label>
        <input id="confirm-delete" name="confirm" className="input" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
      </div>
      <Submit className="btn-danger" pending="Deleting…" disabled={typed.trim() !== expected}>Delete forever</Submit>
    </ActionForm>
  );
}
