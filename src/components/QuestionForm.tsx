"use client";
import { ActionForm, Submit } from "./forms";
import { saveQuestion } from "@/app/console/actions";
import { CATEGORIES, CATEGORY_LABEL, type QOption } from "@/lib/bank/types";

export default function QuestionForm({ q }: { q?: { id: string; category: string | null; subjectName?: string | null; difficulty: number; stem: string; options: QOption[]; answer: string; explanation: string; tags: string[]; active: boolean } }) {
  const ids = ["a", "b", "c", "d", "e"];
  return (
    <ActionForm action={saveQuestion} className="space-y-4">
      {q && <input type="hidden" name="id" value={q.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {q?.subjectName ? (
          <div><label className="label">Subject</label><input className="input" value={q.subjectName} readOnly disabled /></div>
        ) : (
          <div><label className="label">Domain</label><select name="category" className="input" defaultValue={q?.category ?? undefined}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></div>
        )}
        <div><label className="label">Difficulty (1–5)</label><input type="number" name="difficulty" min={1} max={5} defaultValue={q?.difficulty ?? 3} className="input" /></div>
      </div>
      <div><label className="label">Question stem</label><textarea name="stem" className="input min-h-[120px]" defaultValue={q?.stem} required /></div>
      <div className="space-y-2">
        <span className="label">Options — select the correct one</span>
        {ids.map((id) => {
          const o = q?.options.find((x) => x.id === id);
          return (
            <div key={id} className="flex items-center gap-3">
              <input type="radio" name="answer" value={id} defaultChecked={q ? q.answer === id : id === "a"} className="h-4 w-4 accent-mint-600" aria-label={`Option ${id} is correct`} />
              <span className="w-4 font-mono text-xs uppercase text-ink-400">{id}</span>
              <input name={`opt_${id}`} className="input" defaultValue={o?.text ?? ""} placeholder={o?.figure ? "(figure option — leave blank to keep the figure)" : `Option ${id.toUpperCase()}`} />
            </div>
          );
        })}
      </div>
      <div><label className="label">Explanation</label><textarea name="explanation" className="input" defaultValue={q?.explanation} /></div>
      <div><label className="label">Tags</label><input name="tags" className="input" defaultValue={q?.tags.join(", ")} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={q?.active ?? true} className="h-4 w-4 accent-brand-600" /> Active (eligible for papers)</label>
      <Submit>{q ? "Save question" : "Create question"}</Submit>
    </ActionForm>
  );
}
