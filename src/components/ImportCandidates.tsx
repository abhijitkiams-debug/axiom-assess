"use client";
import { ActionForm, Submit } from "./forms";
import { importCandidates } from "@/app/console/actions";

export default function ImportCandidates({ colleges }: { colleges: { id: string; name: string }[] | null }) {
  return (
    <ActionForm
      action={importCandidates}
      className="space-y-4"
      render={(s) => {
        const d = s?.data as { errors: string[]; credentials: string } | undefined;
        if (!d) return null;
        return (
          <div className="space-y-3">
            {d.errors.length > 0 && <ul className="max-h-40 overflow-y-auto rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{d.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
            {d.credentials && (
              <div>
                <div className="mb-1 text-xs font-semibold text-ink-600">Temporary passwords — copy now, they are not shown again</div>
                <textarea readOnly className="input h-32 font-mono text-xs" value={d.credentials} />
                <a className="btn-outline btn-sm mt-2" download="candidate-credentials.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(d.credentials)}`}>Download credentials CSV</a>
              </div>
            )}
          </div>
        );
      }}
    >
      {colleges && (
        <div>
          <label className="label">College</label>
          <select name="collegeId" className="input" required>{colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </div>
      )}
      <div>
        <label className="label">CSV file</label>
        <input type="file" name="file" accept=".csv,text/csv" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
      </div>
      <div>
        <label className="label">…or paste CSV</label>
        <textarea name="csv" className="input h-32 font-mono text-xs" placeholder={"name,email,department,batch,rollNumber\nAsha Rao,asha@college.edu,CSE,2026,CSE101"} />
        <span className="mt-1 block text-xs text-ink-400">Columns: name, email (required); department, batch, rollNumber, password (optional). Missing passwords are generated.</span>
      </div>
      <Submit pending="Importing…">Import candidates</Submit>
    </ActionForm>
  );
}
