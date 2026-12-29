"use client";
import { useRef, useState } from "react";
import { policiesOn } from "@/app/my/help-actions";
import type { AskChoice } from "@/lib/desks/questions";
import { Field } from "./ui";

const list = (names: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(names);

/** What it is about, who will get it and who can read it, and the policies that may answer it already: all before it is sent. */
export default function AskFields({ kinds }: { kinds: AskChoice[] }) {
  const [id, setId] = useState(""), [priv, setPriv] = useState(false), [policies, setPolicies] = useState<{ id: string; name: string }[]>([]);
  const k = kinds.find((x) => x.id === id), secret = priv || !!k?.private, goes = k && (secret ? k.priv : k.ordinary), last = useRef("");
  async function look(subject: string) {
    last.current = subject;
    const found = await policiesOn(subject).catch(() => []); // a hint: without it the question can still be asked
    if (last.current === subject) setPolicies(found);
  }
  return (
    <div className="space-y-4">
      <Field label="Kind of question">
        <select name="kindId" className="input" value={id} onChange={(e) => setId(e.target.value)} required>
          <option value="">Choose</option>
          {[...new Set(kinds.map((x) => x.desk))].map((desk) => <optgroup key={desk} label={desk}>{kinds.filter((x) => x.desk === desk).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
        </select>
      </Field>
      <Field label="What it is about"><input name="subject" className="input" maxLength={150} placeholder="Payslip for October" autoComplete="off" required onBlur={(e) => void look(e.target.value)} /></Field>
      <div role="status">
        {policies.length > 0 && (
          <div className="rounded-lg bg-ink-50 px-4 py-3 text-sm">
            <p className="font-medium text-ink-800">This may already answer it</p>
            <ul className="mt-1 space-y-1">{policies.map((p) => <li key={p.id}><a href={`/my/documents/${p.id}`} target="_blank" className="break-words font-semibold text-brand-700 hover:underline">{p.name}<span className="sr-only"> (opens in a new tab)</span></a></li>)}</ul>
          </div>
        )}
      </div>
      <Field label="Your question"><textarea name="text" className="input min-h-32" maxLength={5000} required /></Field>
      <Files />
      {!k?.private && <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="private" value="1" checked={priv} onChange={(e) => setPriv(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" /> Private: only who answers it and who leads the desk can read it</label>}
      <p role="status" className="text-sm text-ink-700">
        {k && (!goes ? (secret ? `Nobody at ${k.desk} may read a private question from you. Choose another desk.` : `Nobody is on ${k.desk} now. HR sees that it waits.`) : (
          <>
            {goes.away ? `Everyone who could answer is away today. It waits for ${goes.name}.` : `Goes to ${goes.name}. You get an answer within ${k.days} working ${k.days === 1 ? "day" : "days"}.`}
            {" "}{secret ? `Only you, ${list(k.readers)} can read it.` : `Everyone on ${k.desk} can read it, and HR who look after everyone.`}
          </>
        ))}
      </p>
    </div>
  );
}

export const Files = () => <Field label="Files (optional)" hint="PDF, JPG or PNG. Up to five, 5 MB each."><input name="file" type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="input" /></Field>;
