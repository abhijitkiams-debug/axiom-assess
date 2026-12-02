"use client";
import { useState, useTransition } from "react";
import { ActionForm, Submit } from "./forms";
import { aiDraft, saveAiDrafts, type ActionResult } from "@/app/console/actions";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "@/lib/bank/types";

type Draft = { stem: string; options: string[]; correctIndex: number; explanation: string };

function Drafts({ data }: { data: { category: Category; difficulty: number; questions: Draft[] } }) {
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
          const r = (await saveAiDrafts({ ...data, questions: data.questions.filter((_, i) => keep[i]) })) as ActionResult;
          setMsg(r?.message ?? r?.error ?? "");
        })}
      >
        {pending ? "Saving…" : `Save ${keep.filter(Boolean).length} selected as inactive drafts`}
      </button>
      {msg && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p>}
    </div>
  );
}

export default function AiDraftPanel({ enabled }: { enabled: boolean }) {
  return (
    <ActionForm
      action={aiDraft}
      className="space-y-4"
      render={(s) => (s?.data ? <Drafts key={JSON.stringify(s.data).length} data={s.data as { category: Category; difficulty: number; questions: Draft[] }} /> : null)}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Domain</label><select name="category" className="input">{CATEGORIES.filter((c) => c !== "ABSTRACT_MATRIX" && c !== "SPATIAL_REASONING").map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></div>
        <div><label className="label">Difficulty</label><select name="difficulty" className="input" defaultValue="3">{[1, 2, 3, 4, 5].map((d) => <option key={d}>{d}</option>)}</select></div>
        <div><label className="label">How many</label><input name="count" type="number" min={1} max={10} defaultValue={5} className="input" /></div>
      </div>
      <div><label className="label">Guidance (optional)</label><textarea name="guidance" className="input" placeholder="e.g. focus on multi-step percentage problems set in a business context" /></div>
      <Submit pending="Drafting with Claude… this can take a minute">{enabled ? "Generate drafts" : "Generate drafts (AI not configured)"}</Submit>
    </ActionForm>
  );
}
