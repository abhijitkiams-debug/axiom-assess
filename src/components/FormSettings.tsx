"use client";
import { useRef, useState, type ReactNode } from "react";
import { keepForm } from "@/app/console/opening-actions";
import { FIELDS, formOf, KIND_LABEL, KINDS, QUESTION_LABEL, QUESTIONS_MOST, RULE_LABEL, STEPS, type Job, type Kind, type QuestionKind, type Rule, type Setting } from "@/lib/candidates/form";
import type { Day } from "@/lib/people/fields";
import ApplyForm from "./ApplyForm";
import { ActionForm, Submit } from "./forms";
import { Card, Field } from "./ui";

type Q = { at: string; key: string | null; words: string; hint: string; kind: QuestionKind; choices: string; asks: Kind | ""; rule: Rule }; // choices: one a line
const RULES = Object.entries(RULE_LABEL) as [Rule, string][];
const picks = (k: QuestionKind) => k === "ONE" || k === "MANY";
const lines = (s: string) => s.split("\n").map((c) => c.trim()).filter(Boolean);

/** One line of a list: what is asked, and whether. */
const Row = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2.5">
    <span className="min-w-0 flex-1 basis-56 break-words text-sm font-medium text-ink-900">{label}{hint && <span className="block text-xs font-normal text-ink-500">{hint}</span>}</span>
    {children}
  </label>
);

/** What the application form asks: of everyone, or for one job (apply-page FR-5 to FR-8). What is changed here can be looked at before it is saved. */
export default function FormSettings({ rows, job, profiles, consent, today }: { rows: Setting[]; job: Job | null; profiles: boolean; consent: string; today: Day }) {
  const live = rows.filter((r) => !r.retiredAt), company = live.filter((r) => !r.openingId), own = live.filter((r) => r.openingId === (job?.id ?? null));
  const [rules, setRules] = useState<Record<string, Rule | null>>({}), [retire, setRetire] = useState<string[]>([]), [takes, setTakes] = useState(profiles), [looking, setLooking] = useState(false);
  const [questions, setQuestions] = useState<Q[]>(own.filter((r) => r.words).sort((a, b) => a.place - b.place).map((r) => ({
    at: r.key, key: r.key, words: r.words!, hint: r.hint ?? "", kind: r.kind as QuestionKind, choices: r.choices.join("\n"), asks: (r.asks ?? "") as Q["asks"], rule: r.rule as Rule,
  })));
  const made = useRef(0), most = QUESTIONS_MOST[job ? "job" : "company"];
  const go = (...ids: string[]) => setTimeout(() => ids.map((id) => document.getElementById(id) as HTMLButtonElement | null).find((el) => el && !el.disabled)?.focus());
  const change = (at: string, x: Partial<Q>) => setQuestions((all) => all.map((q) => (q.at === at ? { ...q, ...x } : q)));
  const move = (i: number, by: 1 | -1) => {
    setQuestions((all) => { const to = [...all]; [to[i], to[i + by]] = [to[i + by], to[i]]; return to; });
    const { at } = questions[i]; go(...(by < 0 ? [`up-${at}`, `down-${at}`] : [`down-${at}`, `up-${at}`]));
  };
  const add = () => { const at = `new-${made.current++}`; setQuestions((all) => [...all, { at, key: null, words: "", hint: "", kind: "TEXT", choices: "", asks: "", rule: "OPTIONAL" }]); go(`words-${at}`); };
  const drop = (q: Q) => { setQuestions((all) => all.filter((x) => x !== q)); if (q.key) setRetire((all) => [...all, q.key!]); go("add"); };

  const said = (from: Setting[], key: string) => from.find((r) => r.key === key)?.rule as Rule | undefined;
  /** What the company says, then what this job does with it. */
  const choice = (key: string, starts: Rule) => {
    const base = said(company, key) ?? starts, now = key in rules ? rules[key] : said(own, key) ?? (job ? null : starts);
    return (
      <select className="input w-auto" value={now ?? ""} onChange={(e) => setRules({ ...rules, [key]: (e.target.value || null) as Rule | null })}>
        {job && <option value="">As for every job ({RULE_LABEL[base].toLowerCase()})</option>}
        {RULES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    );
  };

  /** The rows as they would be once saved. */
  const row = (key: string, x: Partial<Setting>): Setting => ({ id: key, openingId: job?.id ?? null, key, rule: "OPTIONAL", words: null, hint: null, kind: null, choices: [], asks: null, place: 0, retiredAt: null, ...x });
  const draft = () => [
    ...(job ? company : []), ...own.filter((r) => !r.words && !(r.key in rules)), ...Object.entries(rules).flatMap(([key, rule]) => (rule ? [row(key, { rule })] : [])),
    ...questions.filter((q) => q.words.trim()).map((q, place) => row(q.at, { rule: q.rule, words: q.words, hint: q.hint || null, kind: q.kind, choices: picks(q.kind) ? lines(q.choices) : [], asks: q.asks || null, place })),
  ];
  const sent = { profiles: takes, rules, retire, questions: questions.map(({ at: _, ...q }) => ({ ...q, choices: picks(q.kind) ? lines(q.choices) : [], asks: q.asks || null })) };
  const asked = company.filter((r) => r.words).sort((a, b) => a.place - b.place);

  return (
    <>
      {looking && (
        <div className="max-w-3xl">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-brand-50 px-4 py-3 text-sm text-ink-900">
            <p>This is what people see{job ? " for this job" : ""}, with your changes. They aren’t saved yet.</p>
            <button type="button" id="back" className="btn-outline btn-sm" onClick={() => { setLooking(false); go("look"); }}>Back to the settings</button>
          </div>
          <ApplyForm preview to="" today={today} form={formOf(draft(), job)} consent={consent} />
        </div>
      )}
      <div className={looking ? "hidden" : "max-w-3xl"}>
        <ActionForm action={keepForm}>
          <input type="hidden" name="id" value={job?.id ?? ""} /><input type="hidden" name="form" value={JSON.stringify(sent)} />
          <div className="space-y-6">
            <Card title="Ready-made fields">
              <p className="text-sm text-ink-500">Name, email, phone and resume are always asked.</p>
              {STEPS.map((step, i) => {
                const here = FIELDS.filter((f) => f.step === i && !(job && f.only));
                return here.length > 0 && (
                  <fieldset key={step} className="mt-5">
                    <legend className="label">{step}</legend>
                    <div className="divide-y divide-ink-100">
                      {here.map((f) => <Row key={f.key} label={f.label} hint={[!f.starts.FRESHER && "Experienced people only.", f.key === "jobs" && "Always optional for freshers.", f.only && "Only when someone leaves a profile without a job.", f.key === "expectedPay" && f.hint].filter(Boolean).join(" ")}>{choice(f.key, f.starts.EXPERIENCED!)}</Row>)}
                    </div>
                  </fieldset>
                );
              })}
            </Card>

            {job && asked.length > 0 && (
              <Card title="Questions for every job"><div className="divide-y divide-ink-100">{asked.map((r) => <Row key={r.key} label={r.words!} hint={QUESTION_LABEL[r.kind as QuestionKind]}>{choice(r.key, r.rule as Rule)}</Row>)}</div></Card>
            )}

            <Card title={job ? "Questions for this job only" : "Your own questions"}>
              <p className="text-sm text-ink-500">Up to {most}, asked in this order. Changing or retiring one leaves the answers you already have as they are.</p>
              <ol className="mt-4 space-y-4">
                {questions.map((q, i) => (
                  <li key={q.at}>
                    <fieldset className="rounded-xl border border-ink-200 p-4">
                      <legend className="sr-only">Question {i + 1}</legend><div className="space-y-4">
                      <Field label={`Question ${i + 1}`}><input id={`words-${q.at}`} className="input" value={q.words} maxLength={200} required onChange={(e) => change(q.at, { words: e.target.value })} /></Field>
                      <div className="grid gap-4 sm:grid-cols-3">
                        <Field label="Kind of answer" hint={q.key ? "Can’t change once saved." : undefined}><select className="input" value={q.kind} disabled={!!q.key} onChange={(e) => change(q.at, { kind: e.target.value as QuestionKind })}>{Object.entries(QUESTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                        <Field label="Who is asked"><select className="input" value={q.asks} onChange={(e) => change(q.at, { asks: e.target.value as Q["asks"] })}><option value="">Everyone</option>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></Field>
                        <Field label="Needed"><select className="input" value={q.rule} onChange={(e) => change(q.at, { rule: e.target.value as Rule })}>{RULES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                      </div>
                      {picks(q.kind) && <Field label="Choices" hint="One on each line."><textarea className="input" rows={4} value={q.choices} maxLength={2100} required onChange={(e) => change(q.at, { choices: e.target.value })} /></Field>}
                      <Field label="Hint, if it needs one"><input className="input" value={q.hint} maxLength={200} onChange={(e) => change(q.at, { hint: e.target.value })} /></Field>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" id={`up-${q.at}`} className="btn-ghost btn-sm" disabled={i === 0} aria-label={`Move question ${i + 1} up`} onClick={() => move(i, -1)}>Move up</button>
                        <button type="button" id={`down-${q.at}`} className="btn-ghost btn-sm" disabled={i === questions.length - 1} aria-label={`Move question ${i + 1} down`} onClick={() => move(i, 1)}>Move down</button>
                        <button type="button" className="btn-ghost btn-sm" aria-label={`${q.key ? "Retire" : "Remove"} question ${i + 1}`} onClick={() => drop(q)}>{q.key ? "Retire" : "Remove"}</button>
                      </div>
                    </div></fieldset>
                  </li>
                ))}
              </ol>
              <button type="button" id="add" className="btn-outline mt-4" disabled={questions.length >= most} onClick={add}>Add a question</button>
            </Card>

            {!job && (
              <Card title="Profiles without a job">
                <label className="flex items-start gap-3 text-sm text-ink-700"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-600" checked={takes} onChange={(e) => setTakes(e.target.checked)} /><span>People may leave their profile when no open job fits. You find them under Candidates, No job yet.</span></label>
              </Card>
            )}
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Submit>Save</Submit>
            <button type="button" id="look" className="btn-outline" onClick={() => { setLooking(true); go("back"); }}>See the form</button>
          </div>
        </ActionForm>
      </div>
    </>
  );
}
