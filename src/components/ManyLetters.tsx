"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { checkLetters, makeLetters, releaseSeveral } from "@/app/console/letter-actions";
import { Notice } from "@/components/forms";
import { useReadOnly } from "@/components/ReadOnly";
import TickAll from "@/components/TickAll";
import { Card, Field } from "@/components/ui";
import type { Template } from "@/components/LetterChoice";
import type { Left } from "@/lib/exit/requests";
import { blanks, knownBlanks } from "@/lib/offers/letter";

const STEP = 25; // what the server takes at a time
type Plan = { ready: string[]; left: Left[]; sample: { name: string; text: string } | null };
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);
const letters = (n: number) => (n === 1 ? "1 letter" : `${n} letters`);

function LeftOut({ left }: { left: Left[] }) {
  if (!left.length) return null;
  return (
    <div className="text-sm">
      <p className="font-semibold text-ink-900">Left out: {left.length}</p>
      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto text-ink-700">{left.map((l) => <li key={l.id} className="break-words">{l.name && <span className="font-medium">{l.name}: </span>}{l.why}</li>)}</ul>
    </div>
  );
}

/** One letter to several people: who gets it is checked first, then they are made a few at a time. */
export default function ManyLetters({ templates, choices }: { templates: Template[]; choices: { id: string; name: string; number: string }[] }) {
  const router = useRouter(), form = useRef<HTMLFormElement>(null);
  const [chosen, setChosen] = useState(templates.length === 1 ? templates[0].id : "");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ made: number; left: Left[] } | null>(null);
  const asks = blanks(templates.find((t) => t.id === chosen)?.body ?? "", knownBlanks("GENERAL"));
  const read = () => {
    const f = new FormData(form.current!);
    return { templateId: chosen, forWhom: String(f.get("forWhom") ?? ""), typed: Object.fromEntries(asks.map((k) => [k, String(f.get(`blank ${k}`) ?? "")])), ids: f.getAll("ids").map(String) };
  };
  async function check() {
    const x = read();
    setDone(null);
    setPlan(null);
    if (!x.templateId || !x.ids.length) return setError(x.templateId ? "Choose at least one person." : "Choose a template.");
    setError("");
    setBusy("Checking…");
    try {
      const r = await checkLetters(x);
      if ("error" in r) setError(r.error); else setPlan(r);
    } catch { setError("It couldn’t be checked. Try again."); }
    setBusy("");
  }
  async function make({ ready, left }: Plan) {
    const x = read(), out = [...left];
    let made = 0;
    setError("");
    try {
      for (let i = 0; i < ready.length; i += STEP) {
        setBusy(`Making ${Math.min(i + STEP, ready.length)} of ${ready.length}…`);
        const r = await makeLetters({ ...x, ids: ready.slice(i, i + STEP) });
        if ("error" in r) { setError(r.error); break; }
        made += r.made.length;
        out.push(...r.left);
      }
    } catch { setError(`It stopped after ${letters(made)}. Check again and go on: only the missing ones are made.`); }
    setPlan(null);
    setDone({ made, left: out });
    setBusy("");
    router.refresh();
  }
  return (
    <form ref={form} onSubmit={(e) => { e.preventDefault(); void check(); }} onChange={() => { setPlan(null); setDone(null); }} className="grid items-start gap-6 lg:grid-cols-2">
      <fieldset disabled={!!busy} className="contents">
        <Card title={`People (${choices.length})`}>
          <TickAll name="ids">Everyone in this list</TickAll>
          <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto border-t border-ink-100 pt-3 text-sm">
            {choices.map((p) => <li key={p.id}><label className="flex items-start gap-2"><input type="checkbox" name="ids" value={p.id} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" /><span className="min-w-0 break-words">{p.name} <span className="text-ink-500">{p.number}</span></span></label></li>)}
          </ul>
        </Card>
        <Card title="The letter">
          <div className="space-y-4">
            <Field label="Template"><select className="input" value={chosen} onChange={(e) => setChosen(e.target.value)}><option value="">Choose</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
            <Field label="Who is it for? (optional)" hint="Used where the template says so. Left empty: whom it may concern."><input name="forWhom" className="input" maxLength={200} autoComplete="off" /></Field>
            {asks.map((k) => <Field key={k} label={k} hint="The same for everyone."><input name={`blank ${k}`} className="input" maxLength={2000} autoComplete="off" /></Field>)}
            <button className="btn-outline">Check who gets it</button>
            <p role="status" className="text-sm text-ink-700">{busy}</p>
            <Notice state={error ? { error } : undefined} />
            {plan && (
              <div className="space-y-4 border-t border-ink-100 pt-4">
                {plan.sample && <div><p className="text-sm font-semibold text-ink-900">How {plan.sample.name}’s reads</p><p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-line break-words rounded-lg bg-ink-50 p-4 text-sm text-ink-800">{plan.sample.text}</p></div>}
                <LeftOut left={plan.left} />
                {plan.ready.length > 0 ? <button type="button" className="btn-primary" onClick={() => make(plan)}>Make {letters(plan.ready.length)}</button> : <p className="text-sm text-ink-700">Nobody is left to make it for.</p>}
              </div>
            )}
            {done && (
              <div className="space-y-4 border-t border-ink-100 pt-4">
                <p role="status" className="text-sm text-ink-900">Made for {people(done.made)}. {done.made > 0 && <>Only HR sees them until you <Link href="/console/letters?tab=release" className="font-semibold text-brand-700 hover:underline">release them</Link>.</>}</p>
                <LeftOut left={done.left} />
              </div>
            )}
          </div>
        </Card>
      </fieldset>
    </form>
  );
}

/** Releases every letter in the list, a few at a time. */
export function ReleaseAll({ ids }: { ids: string[] }) {
  const router = useRouter(), looks = useReadOnly();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ released: number; left: Left[] } | null>(null);
  async function go() {
    if (!window.confirm(`Release ${letters(ids.length)}? Each person can open theirs from then on. This can’t be taken back.`)) return;
    const left: Left[] = [];
    let released = 0;
    setError("");
    try {
      for (let i = 0; i < ids.length; i += STEP) {
        setBusy(`Releasing ${Math.min(i + STEP, ids.length)} of ${ids.length}…`);
        const r = await releaseSeveral(ids.slice(i, i + STEP));
        if ("error" in r) { setError(r.error); break; }
        released += r.released;
        left.push(...r.left);
      }
    } catch { setError(`It stopped after ${letters(released)}. Press again for the rest.`); }
    setDone({ released, left });
    setBusy("");
    router.refresh();
  }
  return (
    <div className="mb-4 space-y-3">
      {ids.length > 1 && !looks && <button type="button" className="btn-primary" onClick={go} disabled={!!busy}>{busy || `Release all ${ids.length}`}</button>}
      <p role="status" className="text-sm text-ink-700">{done && `Released ${letters(done.released)}.`}</p>
      <Notice state={error ? { error } : undefined} />
      {done && <LeftOut left={done.left} />}
    </div>
  );
}
