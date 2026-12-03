"use client";
import DownloadCredentials from "./DownloadCredentials";
import { ActionForm, Submit } from "./forms";
import { importStudents } from "@/app/console/actions";
import { SendFromToken } from "./SendCredentials";

type Result = { created: number; updated: number; rejectedCount: number; rejected: { row: number; reason: string }[]; credentials: string; preview: { name: string; loginId: string; email?: string }[] };

export default function ImportCandidates({ isHr }: { isHr: boolean }) {
  return (
    <ActionForm
      action={importStudents}
      className="space-y-4"
      render={(s) => {
        const d = s?.data as Result | undefined;
        if (!d) return null;
        return (
          <div className="space-y-3">
            {d.rejected.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-semibold text-ink-600">Rejected rows{d.rejectedCount > d.rejected.length ? ` (first ${d.rejected.length} of ${d.rejectedCount})` : ""}</div>
                <ul className="max-h-40 overflow-y-auto rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{d.rejected.map((e) => <li key={e.row}>Row {e.row}: {e.reason}</li>)}</ul>
              </div>
            )}
            {d.preview.length > 0 && (
              <ul className="text-xs text-ink-600">{d.preview.map((p) => <li key={p.loginId}><span className="font-mono">{p.loginId}</span> · {p.name}</li>)}</ul>
            )}
            {d.credentials && <DownloadCredentials token={d.credentials} />}
            {d.credentials && <SendFromToken token={d.credentials} />}
          </div>
        );
      }}
    >
      <div>
        <label className="label">Excel or CSV file</label>
        <input type="file" name="file" accept=".xlsx,.csv,text/csv" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
        <a className="mt-1 inline-block text-xs underline" href="/api/templates/students.xlsx">Download template</a>
      </div>
      <div>
        <label className="label">…or paste CSV</label>
        <textarea name="csv" className="input h-32 font-mono text-xs" placeholder={"name,roll number,college code,email\nAsha Rao,CSE101,NIT,asha@college.edu"} />
        <span className="mt-1 block text-xs text-ink-400">Required: name, roll number{isHr ? ", college code" : " (your college is used automatically)"}. Optional: email, department, batch. Passwords are generated; students sign in with their login ID (college code-roll number).</span>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="resetExisting" /> Reset passwords for existing students</label>
      <Submit pending="Importing…">Import students</Submit>
    </ActionForm>
  );
}
