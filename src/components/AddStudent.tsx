"use client";
import { useState } from "react";
import { addStudent } from "@/app/console/actions";
import CollegePicker, { type AddedCollege } from "./CollegePicker";
import { ActionForm, Submit } from "./forms";
import { Signs, type ImportResult } from "./ImportCandidates";
import Link from "./Link";
import { Field } from "./ui";

/** One student, by the rules of the file (experienced-candidates FR-2). `pick` is off for an Organisation Admin: theirs is decided on the server. */
export default function AddStudent({ colleges, pick, canAdd, roles }: { colleges: AddedCollege[]; pick: boolean; canAdd: boolean; roles: { id: string; name: string }[] }) {
  const [chosen, setChosen] = useState<string[]>(pick ? [] : colleges.slice(0, 1).map((c) => c.id));
  const of = colleges.find((c) => c.id === chosen[0]);
  return (
    <ActionForm
      action={addStudent}
      className="space-y-4"
      render={(s) => {
        const d = s?.data as (Partial<ImportResult> & { here?: string }) | undefined;
        return d?.here ? <Link href={`/console/candidates/${d.here}`} className="text-sm font-semibold text-brand-700 hover:underline">Open their page</Link> : d?.preview && <Signs d={d as ImportResult} />;
      }}
    >
      {pick && <div><span className="label">Organisation</span><CollegePicker name="collegeId" mode="single" colleges={colleges} value={chosen} onChange={setChosen} canAdd={canAdd} /></div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input name="name" className="input" required maxLength={120} autoComplete="off" /></Field>
        <Field label="Roll number" hint="They sign in with the organisation’s code and this."><input name="roll number" className="input" required maxLength={40} autoComplete="off" /></Field>
      </div>
      <Field label="Email (optional)"><input name="email" type="email" className="input" maxLength={200} autoComplete="off" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Branch (optional)" hint="A new one is added to the organisation."><input name="department" list="branches" className="input" maxLength={60} autoComplete="off" /></Field>
        <Field label="Batch (optional)"><input name="batch" list="batches" className="input" maxLength={60} autoComplete="off" /></Field>
      </div>
      <datalist id="branches">{of?.departments?.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="batches">{of?.batches?.map((x) => <option key={x} value={x} />)}</datalist>
      {roles.length > 0 && (
        <fieldset>
          <legend className="label">Job roles (optional)</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-700">{roles.map((r) => <label key={r.id} className="flex items-center gap-2"><input type="checkbox" name="roles" value={r.name} className="h-4 w-4 accent-brand-600" />{r.name}</label>)}</div>
        </fieldset>
      )}
      <Submit pending="Adding…">Add student</Submit>
    </ActionForm>
  );
}
