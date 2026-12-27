"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Notice } from "@/components/forms";
import { Field } from "@/components/ui";
import { blanks } from "@/lib/offers/letter";
import { ALWAYS, FIELDS, type Field as FieldName } from "@/lib/people/fields";
import { ManagerList, ValueInput, type Choices } from "./EmployeeFields";

const MAX_BYTES = 5 * 1024 * 1024; // the server checks again

/** A form with a file in it: sends it, then goes to the offer. */
export function OfferUpload({ url, hidden, button, children }: { url: string; hidden: Record<string, string | number>; button: string; children: ReactNode }) {
  const router = useRouter();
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
        router.push(`/console/offers/${said.id}?saved=1`);
        router.refresh();
        return; // still busy until the page changes, so it can't be sent twice
      }
      setError(said.error ?? "It wasn’t saved. Try again.");
    } catch {
      setError("It wasn’t saved. Check your connection and try again.");
    }
    setBusy(false);
  }
  return (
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

export type OfferValues = { name: string; title: string; joinOn: string; answerBy: string } & Partial<Record<FieldName, string>>;
type Template = { id: string; name: string; body: string };

/** The terms and the letter of an offer. Choosing a template asks for whatever the terms don't already say. */
export default function OfferForm({ hidden, button, values, choices, templates, typed = {}, templateId = "", uploaded }: {
  hidden: Record<string, string | number>; button: string; values: OfferValues; choices: Choices; templates: Template[]; typed?: Record<string, string>; templateId?: string; uploaded?: string;
}) {
  const [from, setFrom] = useState<"template" | "file">(uploaded || !templates.length ? "file" : "template");
  const [chosen, setChosen] = useState(templateId || (templates.length === 1 ? templates[0].id : ""));
  const asks = blanks(templates.find((t) => t.id === chosen)?.body ?? "");
  return (
    <OfferUpload url="/api/offers" hidden={hidden} button={button}>
      <ManagerList people={choices.people} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name, as in the letter"><input name="name" className="input" maxLength={120} defaultValue={values.name} autoComplete="off" required /></Field>
        <Field label="Job title"><input name="title" className="input" maxLength={120} defaultValue={values.title} autoComplete="off" /></Field>
        {FIELDS.map((f) => <ValueInput key={f} field={f} choices={choices} value={values[f]} blank={ALWAYS.includes(f) ? "Choose" : "Not set"} required={f === "LEGAL_ENTITY" || f === "LOCATION"} />)}
        <Field label="Joining date"><input name="joinOn" type="date" className="input" defaultValue={values.joinOn} /></Field>
        <Field label="Last day to answer"><input name="answerBy" type="date" className="input" defaultValue={values.answerBy} /></Field>
      </div>

      <fieldset className="mt-6 border-t border-ink-100 pt-5">
        <legend className="sr-only">Offer letter</legend>
        <p className="mb-3 text-sm font-semibold text-ink-800" aria-hidden>Offer letter</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="letter" value="template" checked={from === "template"} onChange={() => setFrom("template")} disabled={!templates.length} /> From a template</label>
          <label className="flex items-center gap-2"><input type="radio" name="letter" value="file" checked={from === "file"} onChange={() => setFrom("file")} /> Upload a PDF</label>
        </div>
        {!templates.length && <p className="mt-2 text-sm text-ink-500">There are no letter templates yet.</p>}
        {from === "template" ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Template">
              <select name="templateId" className="input" value={chosen} onChange={(e) => setChosen(e.target.value)}>
                <option value="">Choose</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            {asks.map((k) => <Field key={k} label={k}><input name={`blank ${k}`} className="input" maxLength={2000} defaultValue={typed[k]} autoComplete="off" /></Field>)}
            {chosen && <p className="text-sm text-ink-500 sm:col-span-2">Names, dates and places come from the terms above. {asks.length ? "What you type here is kept encrypted and appears only in the letter." : "This letter asks for nothing else."}</p>}
          </div>
        ) : (
          <div className="mt-4">
            <Field label="PDF, up to 5 MB"><input name="file" type="file" accept=".pdf,application/pdf" className="block w-full text-sm" /></Field>
            {uploaded && <p className="mt-2 break-words text-sm text-ink-500">Now: {uploaded}. It stays unless you choose another.</p>}
          </div>
        )}
      </fieldset>
    </OfferUpload>
  );
}
