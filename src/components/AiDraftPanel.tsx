"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { ActionForm, Submit } from "./forms";
import { aiDraft, aiDraftSubject, saveAiDrafts, saveSubjectDrafts, type ActionResult } from "@/app/console/actions";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "@/lib/bank/types";

type Draft = { stem: string; options: string[]; correctIndex: number; explanation: string };

type DraftData = { category?: Category; subjectId?: string; difficulty: number; questions: Draft[] };

function Drafts({ data }: { data: DraftData }) {
  const [keep, setKeep] = useState<boolean[]>(data.questions.map(() => true));
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-4">
      {data.questions.map((q, i) => (
        <label key={i} className={`block cursor-pointer rounded-xl border p-4 ${keep[i] ? "border-brand-300 bg-brand-50/40" : "border-ink-100 opacity-60"}`}>
          <div className="flex items-start gap-3">
            <input type="checkbox" checked={keep[i]} onChange={() => setKeep(keep.map((k, j) => (j === i ? !k : k)))} className="mt-1 h-4 w-4 accent-brand-600" />
            <div className="min-w-0">
              <p className="whitespace-pre-wrap text-sm font-medium">{q.stem}</p>
              <ol className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                {q.options.map((o, k) => <li key={k} className={k === q.correctIndex ? "font-semibold text-emerald-700" : "text-ink-600"}>{"abcde"[k]}) {o}{k === q.correctIndex && " ✓"}</li>)}
              </ol>
              <p className="mt-2 text-xs text-ink-500">{q.explanation}</p>
            </div>
          </div>
        </label>
      ))}
      <button
        type="button"
        className="btn-primary"
        disabled={pending || !keep.some(Boolean)}
        onClick={() => start(async () => {
          const questions = data.questions.filter((_, i) => keep[i]);
          const r = (data.subjectId
            ? await saveSubjectDrafts({ subjectId: data.subjectId, difficulty: data.difficulty, questions })
            : await saveAiDrafts({ category: data.category!, difficulty: data.difficulty, questions })) as ActionResult;
          setMsg(r?.message ?? r?.error ?? "");
        })}
      >
        {pending ? "Saving…" : `Save ${keep.filter(Boolean).length} selected as inactive drafts`}
      </button>
      {msg && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p>}
    </div>
  );
}

export default function AiDraftPanel({ enabled, subjects }: { enabled: boolean; subjects: { id: string; name: string }[] }) {
  const [mode, setMode] = useState<"iq" | "subject">("iq");
  if (!enabled) {
    return (
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
        AI is not configured, so drafting is unavailable. Choose a provider and key in <Link href="/console/settings" className="underline">Settings</Link>. Uploading an Excel sheet still works.
      </p>
    );
  }
  const tabs = (
    <div className="mb-4 flex gap-2" role="group" aria-label="Drafting mode">
      {([["iq", "IQ category"], ["subject", "Subject"]] as const).map(([m, label]) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={mode === m ? "btn-primary btn-sm" : "btn-outline btn-sm"}>{label}</button>
      ))}
    </div>
  );
  if (mode === "subject") {
    return (
      <>
        {tabs}
        <ActionForm
          key="subject"
          action={aiDraftSubject}
          className="space-y-4"
          render={(s) => (s?.data ? <Drafts key={JSON.stringify(s.data).length} data={s.data as DraftData} /> : null)}
        >
          {subjects.length === 0 ? (
            <p className="text-sm text-ink-600">No active subjects yet. Create one under Subjects first.</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div><label className="label">Subject</label><select name="subjectId" className="input" required>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                <div><label className="label">Difficulty</label><select name="difficulty" className="input" defaultValue="3">{[1, 2, 3, 4, 5].map((d) => <option key={d}>{d}</option>)}</select></div>
                <div><label className="label">How many</label><input name="count" type="number" min={1} max={20} defaultValue={5} className="input" /></div>
              </div>
              <div><label className="label">What the test needs</label><textarea name="requirements" maxLength={2000} required className="input" placeholder="e.g. Java collections and exceptions for a fresher backend role" /></div>
              <Submit pending="Drafting… this can take a few minutes">Generate drafts</Submit>
            </>
          )}
        </ActionForm>
      </>
    );
  }
  return (
    <>
    {tabs}
    <ActionForm
      key="iq"
      action={aiDraft}
      className="space-y-4"
      render={(s) => (s?.data ? <Drafts key={JSON.stringify(s.data).length} data={s.data as DraftData} /> : null)}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Domain</label><select name="category" className="input">{CATEGORIES.filter((c) => c !== "ABSTRACT_MATRIX" && c !== "SPATIAL_REASONING").map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></div>
        <div><label className="label">Difficulty</label><select name="difficulty" className="input" defaultValue="3">{[1, 2, 3, 4, 5].map((d) => <option key={d}>{d}</option>)}</select></div>
        <div><label className="label">How many</label><input name="count" type="number" min={1} max={10} defaultValue={5} className="input" /></div>
      </div>
      <div><label className="label">Guidance (optional)</label><textarea name="guidance" className="input" placeholder="e.g. focus on multi-step percentage problems set in a business context" /></div>
      <Submit pending="Drafting with Claude… this can take a minute">Generate drafts</Submit>
    </ActionForm>
    </>
  );
}
