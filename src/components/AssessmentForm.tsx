"use client";
import { useState } from "react";
import { ActionForm, Submit } from "./forms";
import { saveAssessment } from "@/app/console/actions";
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/bank/types";
import type { ProctoringConfig } from "@/lib/engine/config";
import type { CollegeGroups } from "@/lib/groups";
import GroupPicker from "./GroupPicker";

export interface AssessmentFormValues {
  id?: string;
  title: string;
  description: string;
  instructions: string;
  durationMinutes: number;
  questionCount: number;
  negativeMarking: number;
  categoryMix: Record<string, number>;
  difficultyMix: Record<string, number>;
  startsAt: string; // yyyy-mm-ddThh:mm (IST)
  endsAt: string;
  certificateEnabled: boolean;
  showReview: boolean;
  proctoring: ProctoringConfig;
  subjectMix: Record<string, number>;
  iqWeight: number;
  kind: "APTITUDE" | "DSA_LLD";
  dsaCount: number;
  groups: { colleges: string[]; branches: string[]; batches: string[] };
}

export interface SubjectOption {
  id: string;
  name: string;
  marksCorrect: number;
  marksWrong: number;
  passPercent: number | null;
  available: number;
  active: boolean;
}

function Toggle({ name, label, hint, defaultChecked }: { name: string; label: string; hint?: string; defaultChecked: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-ink-100 p-3 hover:bg-ink-50">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 h-4 w-4 accent-brand-600" />
      <span>
        <span className="block text-sm font-semibold text-ink-800">{label}</span>
        {hint && <span className="block text-xs text-ink-500">{hint}</span>}
      </span>
    </label>
  );
}

export default function AssessmentForm({ v, locked, subjects = [], groupOptions, collegeAdmin, canAddCollege }: {
  v: AssessmentFormValues;
  locked?: boolean;
  subjects?: SubjectOption[];
  groupOptions: CollegeGroups[];
  collegeAdmin: boolean;
  canAddCollege: boolean;
}) {
  const [diff, setDiff] = useState(v.difficultyMix);
  const [iqCount, setIqCount] = useState(v.questionCount);
  const [subj, setSubj] = useState<Record<string, number>>(v.subjectMix);
  const [weight, setWeight] = useState(v.iqWeight);
  const [kind, setKind] = useState(v.kind);
  const [duration, setDuration] = useState<number | string>(v.durationMinutes);
  const [durationTouched, setDurationTouched] = useState(false);
  const [dsaCount, setDsaCount] = useState(v.dsaCount);
  const dsa = kind === "DSA_LLD";
  const hasSubjects = Object.values(subj).some((n) => n > 0);
  const both = hasSubjects && iqCount > 0;
  const total = Object.values(diff).reduce((a, b) => a + Number(b || 0), 0);
  return (
    <ActionForm
      action={saveAssessment}
      className="space-y-8"
      render={(s) =>
        s?.error?.startsWith("This removes ") && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirmRemoval" className="h-4 w-4 accent-brand-600" />
            Remove them
          </label>
        )
      }
    >
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <section>
        <h3 className="mb-3 text-sm font-semibold">Test type {locked && <span className="font-normal text-amber-600">(locked)</span>}</h3>
        <input type="hidden" name="kind" value={kind} />
        <div role="radiogroup" aria-label="Test type" className="grid gap-3 sm:grid-cols-2">
          {([["APTITUDE", "Aptitude & subjects", "Reasoning questions by category, plus optional subjects."], ["DSA_LLD", "DSA + LLD", "Three fixed variants. Each candidate takes one: 25 medium DSA and LLD questions, 4 points each, 100 in all."]] as const).map(([k, label, hint]) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} disabled={locked} onClick={() => { setKind(k); if (!v.id && !durationTouched) setDuration(k === "DSA_LLD" ? 30 : v.durationMinutes); }} className={`rounded-xl border p-3 text-left transition ${kind === k ? "border-brand-500 bg-brand-50" : "border-ink-100 hover:bg-ink-50"} disabled:cursor-not-allowed disabled:opacity-60`}>
              <span className="block text-sm font-semibold text-ink-800">{label}</span>
              <span className="block text-xs text-ink-500">{hint}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="grid gap-5 md:grid-cols-2">
        <div className="md:col-span-2">
          <label className="label">Title</label>
          <input name="title" className="input" defaultValue={v.title} required maxLength={160} />
        </div>
        <div className="md:col-span-2">
          <label className="label">Description</label>
          <textarea name="description" className="input min-h-[70px]" defaultValue={v.description} maxLength={2000} />
        </div>
        <div className="md:col-span-2">
          <label className="label">Candidate instructions</label>
          <textarea name="instructions" className="input min-h-[90px]" defaultValue={v.instructions} maxLength={4000} />
        </div>
        <div>
          <label className="label">Opens (IST)</label>
          <input type="datetime-local" name="startsAt" className="input" defaultValue={v.startsAt} required />
        </div>
        <div>
          <label className="label">Closes (IST)</label>
          <input type="datetime-local" name="endsAt" className="input" defaultValue={v.endsAt} required />
        </div>
        <div>
          <label className="label">Duration (minutes)</label>
          <input type="number" name="durationMinutes" className="input" value={duration} onChange={(e) => { setDuration(e.target.value); setDurationTouched(true); }} min={5} max={300} required />
        </div>
        {dsa ? (
          <div>
            <label className="label" htmlFor="dsa-count">DSA questions {locked && <span className="normal-case text-amber-600">(locked)</span>}</label>
            <input id="dsa-count" type="number" name="dsaCount" className="input" value={dsaCount} onChange={(e) => setDsaCount(Number(e.target.value))} min={0} max={25} step={1} required readOnly={locked} aria-describedby="dsa-split" />
            <span id="dsa-split" className="mt-1 block text-xs text-ink-400">LLD questions: {Math.max(0, 25 - (Number.isFinite(dsaCount) ? dsaCount : 0))} · 25 questions · 4 points each · 100 points</span>
          </div>
        ) : (<>
        <div>
          <label className="label">{subjects.length ? "IQ questions per candidate" : "Questions per candidate"} {locked && <span className="normal-case text-amber-600">(locked)</span>}</label>
          <input type="number" name="questionCount" className="input" value={iqCount} onChange={(e) => setIqCount(Number(e.target.value))} min={hasSubjects ? 0 : 5} max={200} required readOnly={locked} />
          {hasSubjects && <span className="mt-1 block text-xs text-ink-400">0 makes this a subject-only test.</span>}
        </div>
        <div>
          <label className="label">Negative marking per wrong answer</label>
          <input type="number" step="0.05" name="negativeMarking" className="input" defaultValue={v.negativeMarking} min={0} max={1} />
          <span className="mt-1 block text-xs text-ink-400">Affects the raw score only. IQ is estimated from the pattern of answers.</span>
        </div>
        </>)}
      </section>

      <GroupPicker options={groupOptions} value={v.groups} collegeAdmin={collegeAdmin} canAdd={canAddCollege} />

      {!dsa && (<>
      <section>
        <h3 className="mb-1 text-sm font-semibold">Category weighting</h3>
        <p className="mb-3 text-xs text-ink-500">Relative weights (0 = exclude). Questions are apportioned across categories by weight.{locked && " Locked because candidates have started."}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORIES.map((c) => (
            <label key={c} className="rounded-xl border border-ink-100 p-3">
              <span className="block text-xs font-semibold text-ink-700">{CATEGORY_LABEL[c]}</span>
              <input type="number" name={`cat_${c}`} min={0} max={10} defaultValue={v.categoryMix[c] ?? 0} className="input mt-2" readOnly={locked} />
            </label>
          ))}
        </div>
      </section>

      {subjects.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-semibold">Subjects</h3>
          <p className="mb-3 text-xs text-ink-500">Questions per candidate from each subject, added to the IQ questions. Leave 0 to skip a subject.{locked && " Locked because candidates have started."}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {subjects.map((s) => (
              <label key={s.id} className="rounded-xl border border-ink-100 p-3">
                <span className="block text-xs font-semibold text-ink-700">{s.name}{!s.active && <span className="ml-2 font-normal text-amber-600">(inactive: activate it to publish)</span>}</span>
                <span className="block text-xs text-ink-500">+{s.marksCorrect} correct, -{s.marksWrong} wrong{s.passPercent != null && `, pass ${s.passPercent}%`}</span>
                <span className={`block text-xs ${(subj[s.id] ?? 0) > s.available ? "text-amber-600" : "text-ink-400"}`}>{s.available} active questions available</span>
                <input type="number" name={`subj_${s.id}`} min={0} max={200} className="input mt-2" value={subj[s.id] ?? 0} onChange={(e) => setSubj({ ...subj, [s.id]: Number(e.target.value) })} readOnly={locked} />
              </label>
            ))}
          </div>
          {both && (
            <div className="mt-4 max-w-md">
              <label className="label">Ranking weight: IQ {weight}% / subjects {100 - weight}%</label>
              <input type="range" name="iqWeight" min={0} max={100} step={1} value={weight} onChange={(e) => setWeight(Number(e.target.value))} className="w-full accent-brand-600" />
            </div>
          )}
        </section>
      )}

      <section>
        <h3 className="mb-1 text-sm font-semibold">Difficulty distribution <span className={`ml-2 text-xs font-normal ${total === 100 ? "text-ink-400" : "text-amber-600"}`}>total {total}% {total !== 100 && "(normalised automatically)"}</span></h3>
        <div className="grid grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map((d) => (
            <label key={d} className="rounded-xl border border-ink-100 p-3">
              <span className="block text-xs font-semibold text-ink-700">Level {d}</span>
              <input type="number" name={`diff_${d}`} min={0} max={100} className="input mt-2" value={diff[String(d)] ?? 0} onChange={(e) => setDiff({ ...diff, [String(d)]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
      </section>
      </>)}

      <section>
        <h3 className="mb-3 text-sm font-semibold">Proctoring</h3>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          <Toggle name="webcam" label="Webcam monitoring" hint="Face presence, multiple faces, camera covered" defaultChecked={v.proctoring.webcam} />
          <Toggle name="microphone" label="Microphone monitoring" hint="Sustained speech / noise detection" defaultChecked={v.proctoring.microphone} />
          <Toggle name="fullscreen" label="Require full screen" hint="Leaving full screen is flagged" defaultChecked={v.proctoring.fullscreen} />
          <Toggle name="identityCheck" label="Identity photo" hint="Capture a photo before starting" defaultChecked={v.proctoring.identityCheck} />
          <Toggle name="blockCopyPaste" label="Block copy / paste" hint="Also flags right-click and dev-tools keys" defaultChecked={v.proctoring.blockCopyPaste} />
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label className="label">Snapshot interval (seconds, 0 = off)</label>
            <input type="number" name="snapshotIntervalSec" className="input" defaultValue={v.proctoring.snapshotIntervalSec} min={0} max={600} />
          </div>
          <div>
            <label className="label">End the attempt after this many flags (0 = never)</label>
            <input type="number" name="maxViolations" className="input" defaultValue={v.proctoring.maxViolations} min={0} max={100} />
          </div>
          <div>
            <label className="label">Noise sensitivity (1–5)</label>
            <input type="number" name="noiseSensitivity" className="input" defaultValue={v.proctoring.noiseSensitivity} min={1} max={5} />
          </div>
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <Toggle name="certificateEnabled" label="Issue certificates" hint="Candidates can download a verifiable certificate once results are published" defaultChecked={v.certificateEnabled} />
        <Toggle name="showReview" label="Allow answer review" hint="Candidates see correct answers and explanations after results are published" defaultChecked={v.showReview} />
      </section>

      <div className="flex justify-end border-t border-ink-100 pt-6">
        <Submit>{v.id ? "Save changes" : "Create assessment"}</Submit>
      </div>
    </ActionForm>
  );
}
