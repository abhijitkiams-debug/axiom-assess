"use client";
import { useState } from "react";
import DownloadCredentials from "./DownloadCredentials";
import { ActionForm, Submit } from "./forms";
import { importStudents } from "@/app/console/actions";
import { SendFromToken } from "./SendCredentials";
import CollegePicker from "./CollegePicker";

export type ImportResult = { created: number; updated: number; rejectedCount: number; rejected: { row: number; reason: string }[]; credentials: string; preview: { name: string; loginId: string; email?: string }[]; newBranches: string[]; newBatches: string[] };

type College = { id: string; name: string; code: string };

/** The new sign-ins, shown this once: as a download or by email. */
export const Signs = ({ d }: { d: ImportResult }) => (
  <>
    {d.preview.length > 0 && <ul className="text-xs text-ink-600">{d.preview.map((p) => <li key={p.loginId}><span className="font-mono">{p.loginId}</span> · {p.name}</li>)}</ul>}
    {d.credentials && <DownloadCredentials token={d.credentials} />}
    {d.credentials && <SendFromToken token={d.credentials} />}
  </>
);

/** An Organisation Admin's upload always goes to their own organisation, decided on the server; everyone else picks one. Only HR may add one here. */
export default function ImportCandidates({ colleges, pick, canAdd }: { colleges: College[]; pick: boolean; canAdd: boolean }) {
  const [chosen, setChosen] = useState<string[]>([]);
  return (
    <ActionForm
      action={importStudents}
      className="space-y-4"
      render={(s) => {
        const d = s?.data as ImportResult | undefined;
        if (!d) return null;
        return (
          <div className="space-y-3">
            {d.newBranches.length > 0 && <p className="text-xs text-ink-600">New branches: {d.newBranches.join(", ")}</p>}
            {d.newBatches.length > 0 && <p className="text-xs text-ink-600">New batches: {d.newBatches.join(", ")}</p>}
            {d.rejected.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-semibold text-ink-600">Rejected rows{d.rejectedCount > d.rejected.length ? ` (first ${d.rejected.length} of ${d.rejectedCount})` : ""}</div>
                <ul className="max-h-40 overflow-y-auto rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{d.rejected.map((e) => <li key={e.row}>Row {e.row}: {e.reason}</li>)}</ul>
              </div>
            )}
            <Signs d={d} />
          </div>
        );
      }}
    >
      {pick && (
        <div>
          <span className="label">Organisation</span>
          <CollegePicker name="collegeId" mode="single" colleges={colleges} value={chosen} onChange={setChosen} canAdd={canAdd} />
        </div>
      )}
      <div>
        <label className="label" htmlFor="students-file">Excel or CSV file</label>
        <input id="students-file" type="file" name="file" accept=".xlsx,.csv,text/csv" disabled={pick && !chosen[0]} className="block w-full text-sm disabled:opacity-50 file:mr-3 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
        <a className="mt-1 inline-block text-xs underline" href="/api/templates/students.xlsx">Download template</a>
      </div>
      <div>
        <label className="label" htmlFor="students-csv">…or paste CSV</label>
        <textarea id="students-csv" name="csv" className="input h-32 font-mono text-xs" placeholder={"name,roll number,email,department,batch\nAsha Rao,CSE101,asha@college.edu,CSE,2026"} />
        <span className="mt-1 block text-xs text-ink-400">Required: name, roll number. Optional: email, department (branch), batch. New branches and batches are added to the organisation. Passwords are generated; students sign in with their login ID (organisation code-roll number).{pick && " To change only job roles, upload just roll number and roles (no name column): existing students' roles are replaced, nothing else changes and no one is added or removed."}</span>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="resetExisting" /> Reset passwords for existing candidates</label>
      <Submit pending="Importing…" disabled={pick && !chosen[0]}>Import students</Submit>
    </ActionForm>
  );
}
