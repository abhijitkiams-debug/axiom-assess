"use client";
import { ActionForm, Submit } from "./forms";
import { importQuestions } from "@/app/console/actions";

type Result = { imported: number; aiRated: number; defaulted: number; rejectedCount: number; rejected: { row: number; reason: string }[] };

export default function ImportQuestions({ subjectId, aiOn }: { subjectId: string; aiOn: boolean }) {
  return (
    <ActionForm
      action={importQuestions}
      className="space-y-4"
      render={(s) => {
        const d = s?.data as Result | undefined;
        if (!d?.rejected.length) return null;
        return (
          <div>
            <div className="mb-1 text-xs font-semibold text-ink-600">Rejected rows{d.rejectedCount > d.rejected.length ? ` (first ${d.rejected.length} of ${d.rejectedCount})` : ""}</div>
            <ul className="max-h-40 overflow-y-auto rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{d.rejected.map((e) => <li key={e.row}>Row {e.row}: {e.reason}</li>)}</ul>
          </div>
        );
      }}
    >
      <input type="hidden" name="subjectId" value={subjectId} />
      <div>
        <label className="label">Excel or CSV file</label>
        <input type="file" name="file" accept=".xlsx,.csv,text/csv" required className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
        <a className="mt-1 inline-block text-xs underline" href="/api/templates/questions.xlsx">Download template</a>
        <span className="mt-1 block text-xs text-ink-400">
          Up to 2,000 rows, 5 MB. Blank difficulty is {aiOn ? "rated 1–5 by AI" : "set to 3 (AI is off; configure it under Settings to rate automatically)"}.
        </span>
      </div>
      <Submit pending="Importing…">Import questions</Submit>
    </ActionForm>
  );
}
