"use client";
import { useState } from "react";
import { saveCollege } from "@/app/console/actions";

type College = { id: string; name: string; code: string };
/** A college just added via "+ Add college", with the branches/batches it was saved with. */
export type AddedCollege = College & { departments?: string[]; batches?: string[] };
type Props = {
  name: string;
  mode: "single" | "multi";
  colleges: College[];
  value?: string[];
  onChange?: (ids: string[], added?: AddedCollege) => void;
  canAdd: boolean;
};

const ADD = "__add__";
const FIELDS = [
  ["name", "Organisation name"],
  ["code", "Code (capitals and digits)"],
  ["city", "City"],
  ["departments", "Branches (comma separated)"],
  ["batches", "Batches (comma separated)"],
] as const;

export default function CollegePicker({ name, mode, colleges, value, onChange, canAdd }: Props) {
  const [own, setOwn] = useState<string[]>(value ?? []);
  const [added, setAdded] = useState<College[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const selected = value ?? own; // controlled when `value` is given
  const all = [...colleges, ...added.filter((a) => !colleges.some((c) => c.id === a.id))].sort((a, b) => a.name.localeCompare(b.name));

  const set = (ids: string[], a?: AddedCollege) => {
    setOwn(ids);
    onChange?.(ids, a);
  };

  async function save() {
    setBusy(true);
    setError("");
    const fd = new FormData();
    for (const [k] of FIELDS) fd.set(k, fields[k] ?? "");
    try {
      const r = await saveCollege(undefined, fd);
      const c = r?.ok ? (r.data as AddedCollege) : undefined;
      if (!c) return setError(r?.error ?? "Couldn’t add the organisation. Try again.");
      setAdded((p) => [...p, c]);
      set(mode === "single" ? [c.id] : [...selected, c.id], c);
      setOpen(false);
      setFields({});
    } catch {
      setError("Couldn’t add the organisation. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const stop = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault(); // never submit the outer form
    if (!busy) void save();
  };

  return (
    <div className="space-y-2">
      {selected.map((id) => <input key={id} type="hidden" name={name} value={id} />)}
      {mode === "single" ? (
        <select
          className="input"
          aria-label="Organisation"
          value={selected[0] ?? ""}
          onChange={(e) => (e.target.value === ADD ? setOpen(true) : set(e.target.value ? [e.target.value] : []))}
        >
          <option value="">Choose an organisation</option>
          {all.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
          {canAdd && <option value={ADD}>+ Add organisation</option>}
        </select>
      ) : (
        <details className="card p-0">
          <summary className="cursor-pointer px-3 py-2 text-sm">{selected.length ? `${selected.length} selected` : "Choose organisations"}</summary>
          <div className="max-h-56 space-y-1 overflow-y-auto p-3">
            {all.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(c.id)}
                  onChange={(e) => set(e.target.checked ? [...selected, c.id] : selected.filter((x) => x !== c.id))}
                />
                {c.name} ({c.code})
              </label>
            ))}
            {canAdd && <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(true)}>+ Add organisation</button>}
          </div>
        </details>
      )}
      {open && (
        <div className="card space-y-3 p-4" onKeyDown={stop}>
          {FIELDS.map(([k, l]) => (
            <div key={k}>
              <label className="label" htmlFor={`${name}-new-${k}`}>{l}</label>
              <input id={`${name}-new-${k}`} className="input" value={fields[k] ?? ""} onChange={(e) => setFields({ ...fields, [k]: e.target.value })} />
            </div>
          ))}
          {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
            <button type="button" className="btn-outline btn-sm" disabled={busy} onClick={() => { setOpen(false); setError(""); }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
