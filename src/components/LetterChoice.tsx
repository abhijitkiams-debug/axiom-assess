"use client";
import { useState } from "react";
import { Field } from "@/components/ui";
import { blanks, knownBlanks, PAY_BLANKS, type Purpose } from "@/lib/offers/letter";

export type Template = { id: string; name: string; body: string };

/** A letter from a template, which asks for whatever the terms don't already say, or an uploaded one. letterFrom reads it. */
export default function LetterChoice({ templates, typed = {}, templateId = "", uploaded, source, purpose = "OFFER", salary }: { templates: Template[]; typed?: Record<string, string>; templateId?: string; uploaded?: string; source: string; purpose?: Purpose; /** It is recorded beside the offer, so the letter doesn't ask for it. */ salary?: boolean }) {
  const [from, setFrom] = useState<"template" | "file">(uploaded || !templates.length ? "file" : "template");
  const [chosen, setChosen] = useState(templateId || (templates.length === 1 ? templates[0].id : ""));
  const asks = blanks(templates.find((t) => t.id === chosen)?.body ?? "", [...knownBlanks(purpose), ...(salary ? PAY_BLANKS : [])]);
  return (
    <>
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
          {chosen && <p className="text-sm text-ink-500 sm:col-span-2">Names, dates and places come from {source}. {salary && "The salary comes from what you record beside the offer. "}{asks.length ? "What you type here is kept encrypted and appears only in the letter." : "This letter asks for nothing else."}</p>}
        </div>
      ) : (
        <div className="mt-4">
          <Field label="PDF, up to 5 MB"><input name="file" type="file" accept=".pdf,application/pdf" className="block w-full text-sm" /></Field>
          {uploaded && <p className="mt-2 break-words text-sm text-ink-500">Now: {uploaded}. It stays unless you choose another.</p>}
        </div>
      )}
    </>
  );
}
