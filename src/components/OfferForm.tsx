"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Notice } from "@/components/forms";
import { Field } from "@/components/ui";
import { ALWAYS, FIELDS, type Field as FieldName } from "@/lib/people/fields";
import { ManagerList, ValueInput, type Choices } from "./EmployeeFields";
import LetterChoice, { type Template } from "./LetterChoice";
import { useReadOnly } from "./ReadOnly";

const MAX_BYTES = 5 * 1024 * 1024; // the server checks again

/** A form with a file in it: sends it, then goes to the offer, or to another page. "[id]" in `to` is what was saved. */
export function OfferUpload({ url, hidden, button, to, children }: { url: string; hidden: Record<string, string | number>; button: string; to?: string; children: ReactNode }) {
  const router = useRouter(), looks = useReadOnly();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = new FormData(e.currentTarget);
    const file = body.get("file");
    if (file instanceof File && file.size > MAX_BYTES) return setError("The file is too large. The limit is 5 MB.");
    setBusy(true);
    setError("");
    try {
      const r = await fetch(url, { method: "POST", body });
      const said = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
      if (r.ok && said.id) {
        router.push((to ?? "/console/offers/[id]?saved=1").replace("[id]", encodeURIComponent(said.id)));
        router.refresh();
        return; // still busy until the page changes, so it can't be sent twice
      }
      setError(said.error ?? "It wasn’t saved. Try again.");
    } catch {
      setError("It wasn’t saved. Check your connection and try again.");
    }
    setBusy(false);
  }
  return !looks && (
    <form onSubmit={send}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div className="mt-5 space-y-3">
        <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : button}</button>
        <Notice state={error ? { error } : undefined} />
      </div>
    </form>
  );
}

export type OfferValues = { name: string; title: string; joinOn: string; answerBy: string; employerId?: string } & Partial<Record<FieldName, string>>;

/** The terms and the letter of an offer. Choosing a template asks for whatever the terms don't already say. */
export default function OfferForm({ hidden, button, values, choices, templates, typed, templateId, uploaded, agencies }: {
  hidden: Record<string, string | number>; button: string; values: OfferValues; choices: Choices; templates: Template[]; typed?: Record<string, string>; templateId?: string; uploaded?: string;
  /** Who else may employ them. Only for an offer in a mandate, whose salary is recorded beside it. */ agencies?: { id: string; name: string }[];
}) {
  const [employer, setEmployer] = useState(values.employerId ?? "");
  return (
    <OfferUpload url="/api/offers" hidden={hidden} button={button}>
      <ManagerList people={choices.people} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name, as in the letter"><input name="name" className="input" maxLength={120} defaultValue={values.name} autoComplete="off" required /></Field>
        <Field label="Job title"><input name="title" className="input" maxLength={120} defaultValue={values.title} autoComplete="off" /></Field>
        {agencies && <Field label="On whose payroll" hint={employer ? "Off-role: they get no leave, attendance or letters from you." : undefined}><select name="employerId" className="input" value={employer} onChange={(e) => setEmployer(e.target.value)}><option value="">Ours</option>{agencies.map((a) => <option key={a.id} value={a.id}>{a.name}, an agency</option>)}</select></Field>}
        {FIELDS.map((f) => <ValueInput key={f} field={f} choices={choices} value={values[f]} blank={ALWAYS.includes(f) ? "Choose" : "Not set"} required={f === "LEGAL_ENTITY" || f === "LOCATION"} />)}
        <Field label="Joining date"><input name="joinOn" type="date" className="input" defaultValue={values.joinOn} /></Field>
        <Field label="Last day to answer"><input name="answerBy" type="date" className="input" defaultValue={values.answerBy} /></Field>
      </div>

      <fieldset className="mt-6 border-t border-ink-100 pt-5">
        <legend className="sr-only">Offer letter</legend>
        <p className="mb-3 text-sm font-semibold text-ink-800" aria-hidden>Offer letter</p>
        {employer ? (
          <Field label="The agency’s own letter: PDF, up to 5 MB" hint={uploaded && `Now: ${uploaded}. It stays unless you choose another.`}><input name="file" type="file" accept=".pdf,application/pdf" className="block w-full text-sm" /></Field>
        ) : <LetterChoice templates={templates} typed={typed} templateId={templateId} uploaded={uploaded} source="the terms above" salary={!!agencies} />}
      </fieldset>
    </OfferUpload>
  );
}
