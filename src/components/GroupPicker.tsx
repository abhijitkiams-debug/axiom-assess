"use client";
import { useState } from "react";
import CollegePicker, { type AddedCollege } from "./CollegePicker";
import { expandGroups, mergeValues, type CollegeGroups } from "@/lib/groups";

export type GroupsValue = { colleges: string[]; branches: string[]; batches: string[] };
type Props = { options: CollegeGroups[]; value: GroupsValue; collegeAdmin: boolean; canAdd: boolean };

const lc = (s: string) => s.toLowerCase();
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.some((y) => lc(x) === lc(y)));

function Choices({ legend, name, all, chosen, onChange, codesFor }: {
  legend: string;
  name: string;
  all: string[];
  chosen: string[];
  onChange: (v: string[]) => void;
  codesFor: (v: string) => string;
}) {
  const on = (v: string) => chosen.some((c) => lc(c) === lc(v));
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      {chosen.map((v) => <input key={v} type="hidden" name={name} value={v} />)}
      {all.length === 0 ? (
        <p className="text-xs text-ink-500">All. No {lc(legend)}es yet: upload students or add them on the organisation.</p>
      ) : (
        <details className="card p-0">
          <summary className="cursor-pointer px-3 py-2 text-sm">{chosen.length ? chosen.join(", ") : "All"}</summary>
          <div className="max-h-56 space-y-1 overflow-y-auto p-3">
            {all.map((v) => (
              <label key={v} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={on(v)} onChange={(e) => onChange(e.target.checked ? [...chosen, v] : chosen.filter((c) => lc(c) !== lc(v)))} />
                {v}{codesFor(v) && <span className="text-xs text-ink-400">{codesFor(v)}</span>}
              </label>
            ))}
          </div>
        </details>
      )}
    </fieldset>
  );
}

/** "Who takes this": colleges × branches × batches. The server re-derives the rows; this only previews them. */
export default function GroupPicker({ options, value, collegeAdmin, canAdd }: Props) {
  const [extra, setExtra] = useState<CollegeGroups[]>([]);
  const [colleges, setColleges] = useState(value.colleges);
  const [branches, setBranches] = useState(value.branches);
  const [batches, setBatches] = useState(value.batches);
  const all = [...options, ...extra.filter((x) => !options.some((o) => o.id === x.id))];
  const chosen = all.filter((c) => colleges.includes(c.id));
  const listOf = (key: "branches" | "batches") => mergeValues(...chosen.map((c) => c[key]));
  const branchList = listOf("branches");
  const batchList = listOf("batches");
  // Only values the chosen colleges still have are posted, so what is shown is what is saved.
  const keep = (vs: string[], list: string[]) => vs.filter((v) => list.some((l) => lc(l) === lc(v)));
  const pickedBranches = keep(branches, branchList);
  const pickedBatches = keep(batches, batchList);
  const codes = (key: "branches" | "batches") => (v: string) =>
    chosen.length > 1 ? chosen.filter((c) => c[key].some((h) => lc(h) === lc(v))).map((c) => c.code).join(", ") : "";
  const g = expandGroups(chosen, pickedBranches, pickedBatches);
  const code = (id: string) => all.find((c) => c.id === id)?.code ?? "";
  // The server leaves an existing assessment's assignments alone unless this is posted.
  const changed = !sameSet(colleges, value.colleges) || !sameSet(branches, value.branches) || !sameSet(batches, value.batches);

  const onColleges = (ids: string[], added?: AddedCollege) => {
    if (added) setExtra((p) => [...p, { id: added.id, name: added.name, code: added.code, branches: mergeValues(added.departments ?? []), batches: mergeValues(added.batches ?? []) }]);
    setColleges(ids);
  };

  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold">Who takes this</h3>
      <p className="mb-3 text-xs text-ink-500">Leave Branch or Batch empty for All.</p>
      {changed && <input type="hidden" name="groupsChanged" value="1" />}
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          {collegeAdmin ? (
            <>
              <span className="label">Organisation</span>
              {colleges.map((id) => <input key={id} type="hidden" name="colleges" value={id} />)}
              <p className="text-sm">{chosen.map((c) => `${c.name} (${c.code})`).join(", ")}</p>
            </>
          ) : (
            <fieldset>
              <legend className="label">Organisation</legend>
              <CollegePicker name="colleges" mode="multi" colleges={all} value={colleges} onChange={onColleges} canAdd={canAdd} />
            </fieldset>
          )}
        </div>
        <Choices legend="Branch" name="branches" all={branchList} chosen={pickedBranches} onChange={setBranches} codesFor={codes("branches")} />
        <Choices legend="Batch" name="batches" all={batchList} chosen={pickedBatches} onChange={setBatches} codesFor={codes("batches")} />
      </div>
      <div role="status" className="mt-3 space-y-1 text-xs text-ink-500">
        {chosen.length === 0 ? (
          <p className="text-amber-600">Choose at least one organisation.</p>
        ) : (
          <>
            <p>Creates {g.rows.length} group{g.rows.length === 1 ? "" : "s"}{g.rows.length ? ": " : "."}{g.rows.map((r) => [code(r.collegeId), r.department || "All", r.batch || "All"].join("·")).join(", ")}</p>
            {g.skipped.map((s) => <p key={s} className="text-amber-600">{s}</p>)}
          </>
        )}
      </div>
    </section>
  );
}
