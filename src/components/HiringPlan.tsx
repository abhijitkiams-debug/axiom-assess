"use client";

import { useId, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/app/console/actions";
import { saveHiringPlan, saveRoundSettings } from "@/app/console/plan-actions";
import { Notice } from "@/components/forms";
import { useReadOnly } from "@/components/ReadOnly";
import { Card, Field } from "@/components/ui";
import { LENGTHS } from "@/lib/interviews";
import { willHappen, type RoundPlan, type RoundSettings } from "@/lib/plan/rules";

/** `iq`: its score is the IQ number, not one out of 100. */
export type Range = { iq: boolean; min: number; max: number };
export type TestChoice = { id: string; title: string; published: boolean; range: Range };
/** `hours`: has said when they take interviews. The plan asks nobody who hasn't. */
export type Who = { id: string; name: string; hours: boolean };

const numberOr = (s: string) => (s.trim() === "" ? null : Number(s));

/** What a round is set to. `asks`: the plan moves people somewhere in these rounds, so it arranges the interviews too. `fixed`: people are in, so only who may interview and the days can change. */
function Settings({ kind, x, set, range, staff, asks, first, last, fixed }: { asks: boolean; kind: RoundPlan["kind"]; x: RoundSettings; set: (x: Partial<RoundSettings>) => void; range?: Range; staff: Who[]; first: boolean; last: boolean; fixed?: boolean }) {
  const name = useId();
  const test = kind === "TEST";
  return (
    <div className="space-y-4">
      <fieldset disabled={fixed}>
        <legend className="label">Who moves people on</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name={name} checked={!!x.moves} onChange={() => set({ moves: "PLAN" })} /> By itself</label>
          <label className="flex items-center gap-2"><input type="radio" name={name} checked={!x.moves} onChange={() => set({ moves: null })} /> HR decides</label>
        </div>
        <p className="mt-2 text-sm text-ink-700" aria-live="polite">{test && x.moves && x.mark === null ? "Enter the pass mark." : willHappen({ kind, ...x }, last, first)}</p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {test ? (
          <Field label={x.moves ? "Pass mark" : "Pass mark (optional)"} hint={range && (range.iq ? `This test gives an IQ number, from ${range.min} to ${range.max}, not a percentage.` : `This test is scored from ${range.min} to ${range.max}.`)}>
            <input type="number" inputMode="numeric" className="input" min={range?.min ?? 0} max={range?.max ?? 160} step={1} required={!!x.moves} disabled={fixed} value={x.mark ?? ""} onChange={(e) => set({ mark: numberOr(e.target.value) })} />
          </Field>
        ) : (
          <Field label="Length">
            <select className="input" disabled={fixed} value={x.minutes ?? ""} onChange={(e) => set({ minutes: numberOr(e.target.value) })}><option value="">Not set</option>{LENGTHS.map((m) => <option key={m} value={m}>{m} minutes</option>)}</select>
          </Field>
        )}
        <Field label="Days allowed (optional)" hint="Working days. After that HR is told.">
          <input type="number" inputMode="numeric" className="input" min={1} max={60} step={1} value={x.days ?? ""} onChange={(e) => set({ days: numberOr(e.target.value) })} />
        </Field>
      </div>
      {!test && (
        <>
          <fieldset>
            <legend className="label">Who may interview</legend>
            {staff.length === 0 ? <p className="text-sm text-ink-500">Nobody can interview yet. Add an interviewer under Users.</p> : (
              <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-ink-200 p-3 text-sm">
                {staff.map((s) => <label key={s.id} className="flex items-center gap-2"><input type="checkbox" checked={x.interviewerIds.includes(s.id)} onChange={(e) => set({ interviewerIds: e.target.checked ? [...x.interviewerIds, s.id] : x.interviewerIds.filter((i) => i !== s.id) })} /> {s.name}{asks && !s.hours && <span className="text-xs text-ink-500">no hours yet</span>}</label>)}
              </div>
            )}
            {asks && staff.length > 0 && <p className="mt-2 text-sm text-ink-700" aria-live="polite">{
              !x.interviewerIds.length ? "Choose who may interview, and Axiom finds the times. With nobody chosen, HR sets each interview."
              : staff.some((s) => s.hours && x.interviewerIds.includes(s.id)) ? "Axiom picks one of them and a free time, and asks both. Whoever has no hours yet isn’t asked."
              : "Nobody chosen has given their hours yet, so nobody can be asked. They do that under My interviews."
            }</p>}
          </fieldset>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={fixed} checked={x.proof} onChange={(e) => set({ proof: e.target.checked })} /> Ask the interviewer for a picture as proof</label>
        </>
      )}
    </div>
  );
}

function useSave() {
  const [state, setState] = useState<ActionResult>();
  const [pending, start] = useTransition();
  const save = (work: () => Promise<ActionResult>) => start(async () => setState(await work()));
  return { state, pending, save, clear: () => setState(undefined) };
}

const blank = (kind: RoundPlan["kind"]): RoundPlan => ({ kind, title: "", assessmentId: null, criteria: [], mark: null, minutes: kind === "TEST" ? null : 45, interviewerIds: [], proof: false, days: null, moves: kind === "TEST" ? "PLAN" : null });

/** A job role's rounds, in order. */
export function HiringPlan({ roleId, rounds, tests, staff }: { roleId: string; rounds: RoundPlan[]; tests: TestChoice[]; staff: Who[] }) {
  const [list, setList] = useState(() => rounds.map((r, key) => ({ key, r })));
  const next = useRef(rounds.length);
  const { state, pending, save, clear } = useSave();
  const change = (to: typeof list) => { clear(); setList(to); };
  const set = (i: number, x: Partial<RoundPlan>) => change(list.map((o, j) => (j === i ? { ...o, r: { ...o.r, ...x } } : o)));
  const swap = (i: number, j: number) => change(list.map((o, k) => (k === i ? list[j] : k === j ? list[i] : o)));
  const add = (kind: RoundPlan["kind"]) => change([...list, { key: next.current++, r: blank(kind) }]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(() => saveHiringPlan({ roleId, rounds: list.map((o) => o.r) })); }} className="max-w-3xl space-y-6">
      {list.length === 0 && <Card title="No rounds yet"><p className="text-sm text-ink-500">Add the rounds people go through for this role. A test usually comes first.</p></Card>}
      <ol className="space-y-6">
        {list.map(({ key, r }, i) => {
          const test = tests.find((t) => t.id === r.assessmentId);
          const called = `round ${i + 1}`;
          return (
            <li key={key}>
              <Card title={`Round ${i + 1}: ${r.kind === "TEST" ? "test" : "interview"}`} action={
                <span className="flex gap-1">
                  {/* Always there, never `disabled`: a button that goes while it is pressed takes the keyboard's place with it. */}
                  {([["up", i - 1], ["down", i + 1]] as const).map(([way, to]) => (
                    <button key={way} type="button" className="btn-ghost btn-sm capitalize aria-disabled:cursor-not-allowed aria-disabled:opacity-50" aria-label={`Move ${called} ${way}`} aria-disabled={!list[to]} onClick={() => { if (list[to]) swap(i, to); }}>{way}</button>
                  ))}
                  <button type="button" className="btn-ghost btn-sm" aria-label={`Remove ${called}`} onClick={() => change(list.filter((_, j) => j !== i))}>Remove</button>
                </span>
              }>
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    {r.kind === "TEST" && (
                      <Field label="Test" hint={test && !test.published ? "Not published yet. Nobody can take it until it is." : undefined}>
                        <select className="input" required value={r.assessmentId ?? ""} onChange={(e) => set(i, { assessmentId: e.target.value || null })}><option value="">Choose</option>{tests.map((t) => <option key={t.id} value={t.id}>{t.title}{t.published ? "" : " (draft)"}</option>)}</select>
                      </Field>
                    )}
                    <Field label="Title (optional)"><input className="input" maxLength={120} value={r.title} onChange={(e) => set(i, { title: e.target.value })} placeholder={r.kind === "TEST" ? test?.title ?? "The test’s title" : "Interview"} /></Field>
                  </div>
                  <Settings kind={r.kind} x={r} set={(x) => set(i, x)} range={test?.range} staff={staff} asks={list.some((o) => o.r.moves)} first={i === 0} last={i === list.length - 1} />
                  {r.kind === "INTERVIEW" && <Field label="What they rate" hint="One per line, up to 8. Each gets 1 to 5."><textarea className="input min-h-28" required value={r.criteria.join("\n")} onChange={(e) => set(i, { criteria: e.target.value.split("\n") })} placeholder={"Communication\nExperience"} /></Field>}
                </div>
              </Card>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-outline" onClick={() => add("TEST")}>Add a test</button>
        <button type="button" className="btn-outline" onClick={() => add("INTERVIEW")}>Add an interview</button>
      </div>
      <div className="space-y-3"><button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save plan"}</button><Notice state={state} /></div>
    </form>
  );
}

/** One round of a job or drive. `waiting`: in a job's round 1, how many who applied would enter as soon as it moves by itself. */
export function RoundPlanForm({ roundId, kind, settings, range, staff, planned, first, last, fixed, waiting }: { planned: boolean; roundId: string; kind: RoundPlan["kind"]; settings: RoundSettings; range?: Range; staff: Who[]; first: boolean; last: boolean; fixed: boolean; waiting: number }) {
  const [x, setX] = useState(settings);
  const { state, pending, save, clear } = useSave();
  if (useReadOnly()) return null;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(() => saveRoundSettings({ roundId, ...x })); }} className="space-y-4">
      {fixed && <p className="text-sm text-ink-500">People are already in these rounds, so only {kind === "TEST" ? "the days allowed" : "who may interview and the days allowed"} can change.</p>}
      <Settings kind={kind} x={x} set={(y) => { clear(); setX({ ...x, ...y }); }} range={range} staff={staff} asks={planned || !!x.moves} first={first} last={last} fixed={fixed} />
      {waiting > 0 && x.moves && !settings.moves && <p className="text-sm font-semibold text-ink-900" role="status">{waiting === 1 ? "1 person who applied goes" : `${waiting} people who applied go`} into this round within a minute of saving.</p>}
      <div className="space-y-3"><button className="btn-outline btn-sm" disabled={pending}>{pending ? "Saving…" : "Save"}</button><Notice state={state} /></div>
    </form>
  );
}
