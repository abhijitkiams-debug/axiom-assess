"use client";
import { useState, useTransition } from "react";
import { savePrivateDetails, showPrivate } from "@/app/console/employee-actions";
import { ActionForm, Submit } from "@/components/forms";
import { Field } from "@/components/ui";
import type { Private } from "@/lib/people/changes";

const FIELDS = [
  ["personalEmail", "Personal email", "email", 200], ["phone", "Phone", "tel", 40], ["birthDate", "Date of birth", "date", 10], ["address", "Address", "text", 500],
  ["emergencyName", "Emergency contact", "text", 120], ["emergencyPhone", "Emergency phone", "tel", 40],
] as const;

/** Nothing is loaded until asked for, and asking is logged. */
export default function PrivateDetails({ id, version, canEdit }: { id: string; version: number; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [shown, setShown] = useState<{ details: Private | null } | null>(null);
  const [error, setError] = useState("");
  const open = () => start(async () => {
    try {
      const r = await showPrivate(id);
      if ("error" in r) setError(r.error);
      else { setError(""); setShown(r); }
    } catch {
      setError("These could not be opened. Try again.");
    }
  });
  if (!shown) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <button type="button" className="btn-outline" onClick={open} disabled={pending}>{pending ? "Opening…" : "Show private details"}</button>
        <p className="text-sm text-ink-500">Contact details, date of birth and emergency contact. Opening them is logged.</p>
        {error && <p role="alert" className="w-full text-sm text-rose-700">{error}</p>}
      </div>
    );
  }
  if (!canEdit) {
    return (
      <dl className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map(([k, label]) => <div key={k}><dt className="label">{label}</dt><dd className="break-words text-sm">{shown.details?.[k] ?? "—"}</dd></div>)}
      </dl>
    );
  }
  return (
    <ActionForm action={savePrivateDetails}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map(([k, label, type, max], i) => (
          <Field key={k} label={label}><input name={k} type={type} maxLength={type === "date" ? undefined : max} className="input" defaultValue={shown.details?.[k] ?? ""} autoComplete="off" autoFocus={i === 0} /></Field>
        ))}
      </div>
      <div className="mt-4"><Submit>Save private details</Submit></div>
    </ActionForm>
  );
}
