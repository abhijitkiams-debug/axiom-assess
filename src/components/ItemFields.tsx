"use client";
import { useState } from "react";
import { Field } from "@/components/ui";

type Kind = { id: string; name: string; desk: string; details: { id: string; name: string }[] };
/** An item as it is typed in: its kind says which details to ask for. With `value` the kind is settled. keepItem reads it. */
export default function ItemFields({ kinds, places, today, value }: { kinds: Kind[]; places: { id: string; name: string }[]; today: string; value?: { tag: string; locationId: string | null; details: { id: string; name: string; value: string }[] } }) {
  const [kind, setKind] = useState(kinds.length === 1 ? kinds[0].id : "");
  const details = value?.details ?? (kinds.find((k) => k.id === kind)?.details ?? []).map((d) => ({ ...d, value: "" }));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {!value && <Field label="Kind"><select name="kindId" className="input" value={kind} onChange={(e) => setKind(e.target.value)} required><option value="">Choose</option>{kinds.map((k) => <option key={k.id} value={k.id}>{k.name} ({k.desk})</option>)}</select></Field>}
      <Field label="Tag"><input name="tag" className="input" maxLength={40} defaultValue={value?.tag} placeholder="LAP-0142" autoComplete="off" required /></Field>
      {details.map((d) => <Field key={d.id} label={`${d.name} (optional)`}><input name={`detail ${d.id}`} className="input" maxLength={200} defaultValue={d.value} autoComplete="off" /></Field>)}
      <Field label="Location (optional)"><select name="locationId" className="input" defaultValue={value?.locationId ?? ""}><option value="">None</option>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      {!value && <Field label="In stock since"><input name="on" type="date" className="input" max={today} defaultValue={today} required /></Field>}
    </div>
  );
}
