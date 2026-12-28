"use client";
import { useState, useTransition } from "react";
import { savePrivateDetails, showPrivate } from "@/app/console/employee-actions";
import { saveMine, showMine } from "@/app/my/actions";
import { ActionForm, Submit } from "@/components/forms";
import { Field } from "@/components/ui";
import type { Private } from "@/lib/people/changes";

const FIELDS = [
  ["personalEmail", "Personal email", "email", 200], ["phone", "Phone", "tel", 40], ["birthDate", "Date of birth", "date", 10], ["address", "Address", "text", 500],
  ["emergencyName", "Emergency contact", "text", 120], ["emergencyPhone", "Emergency phone", "tel", 40],
] as const;

/** `own`: the date of birth on a record is HR's to correct. */
export function PrivateInputs({ values, own, focus }: { values: Private | null; own?: boolean; focus?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {FIELDS.map(([k, label, type, max], i) => {
        const fixed = own && k === "birthDate";
        return <Field key={k} label={label} hint={fixed ? "Ask HR to correct this." : undefined}><input name={k} type={type} maxLength={type === "date" ? undefined : max} className="input disabled:bg-ink-50 disabled:text-ink-500" defaultValue={values?.[k] ?? ""} autoComplete="off" autoFocus={focus && i === 0} disabled={fixed} /></Field>;
      })}
    </div>
  );
}

/** Nothing is loaded until asked for, and asking is logged. `own`: one's own record, where the date of birth is HR's to correct. */
export default function PrivateDetails({ id, version, canEdit, own }: { version: number; canEdit: boolean } & ({ own: true; id?: undefined } | { own?: undefined; id: string })) {
  const [pending, start] = useTransition();
  const [shown, setShown] = useState<{ details: Private | null } | null>(null);
  const [error, setError] = useState("");
  const open = () => start(async () => {
    try {
      const r = own ? await showMine() : await showPrivate(id);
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
        <p className="text-sm text-ink-500">Contact details, date of birth and emergency contact. {own ? "Only you and HR can open them." : "Opening them is logged."}</p>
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
    <ActionForm action={own ? saveMine : savePrivateDetails}>
      {id && <input type="hidden" name="id" value={id} />}
      <input type="hidden" name="version" value={version} />
      <PrivateInputs values={shown.details} own={own} focus />
      <div className="mt-4"><Submit>Save private details</Submit></div>
    </ActionForm>
  );
}
