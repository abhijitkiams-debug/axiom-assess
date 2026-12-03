"use client";
import { ActionForm, Submit } from "./forms";
import { saveSubject } from "@/app/console/actions";

export default function SubjectForm({ s }: { s?: { id: string; name: string; description: string; marksCorrect: number; marksWrong: number; passPercent: number | null } }) {
  return (
    <ActionForm action={saveSubject} className="space-y-4">
      {s && <input type="hidden" name="id" value={s.id} />}
      <div><label className="label">Name</label><input name="name" className="input" defaultValue={s?.name} required maxLength={80} /></div>
      <div><label className="label">Description</label><textarea name="description" className="input" defaultValue={s?.description} maxLength={500} /></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Marks per correct</label><input type="number" name="marksCorrect" className="input" min={0.01} max={100} step="any" defaultValue={s?.marksCorrect ?? 1} required /></div>
        <div><label className="label">Marks deducted per wrong</label><input type="number" name="marksWrong" className="input" min={0} max={100} step="any" defaultValue={s?.marksWrong ?? 0} required /></div>
        <div><label className="label">Pass percentage (optional)</label><input type="number" name="passPercent" className="input" min={0} max={100} step="any" defaultValue={s?.passPercent ?? ""} /></div>
      </div>
      <Submit>{s ? "Save subject" : "Create subject"}</Submit>
    </ActionForm>
  );
}
