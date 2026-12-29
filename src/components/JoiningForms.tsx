"use client";
import { useState } from "react";
import { recordJoined } from "@/app/console/offer-actions";
import { ActionForm, Submit } from "@/components/forms";
import { Field } from "@/components/ui";
import type { DeskChoice } from "@/lib/desks/desks";
import type { TaskInput } from "@/lib/offers/setup";
import type { Field as FieldName } from "@/lib/people/fields";
import { ManagerList, ValueInput, type Choices } from "./EmployeeFields";

/** A task, for the list everyone starts with or for one person. Its days count from the joining date or the last day. taskInput reads it. */
export function TaskFields({ people, desks, value: t, person, around = "joining date" }: { people: string[]; desks: DeskChoice[]; value?: TaskInput; person?: string | null; around?: "joining date" | "last day" }) {
  const joining = around === "joining date";
  const [owner, setOwner] = useState<string>(t?.owner ?? "HR"), [desk, setDesk] = useState(t?.deskId ?? ""), kinds = desks.find((d) => d.id === desk)?.kinds ?? [];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <ManagerList people={people} />
      <div className="sm:col-span-2"><Field label="Task"><input name="name" className="input" maxLength={200} defaultValue={t?.name} placeholder={joining ? "Order a laptop" : "Collect the laptop"} autoComplete="off" required /></Field></div>
      <Field label="Who does it">
        <select name="owner" className="input" value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="HR">HR</option><option value="MANAGER">Their manager</option><option value="PERSON">One person</option>{desks.length > 0 && <option value="DESK">A desk</option>}
        </select>
      </Field>
      {owner === "DESK" && <Field label="Desk"><select name="deskId" className="input" value={desk} onChange={(e) => setDesk(e.target.value)} required><option value="">Choose</option>{desks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>}
      {owner === "DESK" && joining && kinds.length > 0 && <Field label="What to have ready (optional)"><select key={desk} name="kindId" className="input" defaultValue={desk === t?.deskId ? t?.kindId ?? "" : ""}><option value="">Nothing in particular</option>{kinds.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>}
      {owner === "PERSON" && <Field label="Person"><input name="person" list="managers" className="input" defaultValue={person ?? ""} placeholder="Type a name or number" autoComplete="off" required /></Field>}
      <Field label="Days"><input name="days" type="number" min={0} max={365} className="input" defaultValue={Math.abs(t?.days ?? 0)} required /></Field>
      <Field label={joining ? "Before or after they join" : "Before or after they leave"}>
        <select name="when" className="input" defaultValue={(t?.days ?? -1) < 0 ? "before" : "after"}><option value="before">Before the {around}</option><option value="after">After the {around}</option></select>
      </Field>
    </div>
  );
}

/** The first day: a new record, or an old one that opens again. `ask`: terms that can no longer be used. */
export function JoinedForm({ hidden, found, more, ask, choices }: { hidden: Record<string, string | number>; found: { id: string; label: string }[]; more: number; ask: FieldName[]; choices: Choices }) {
  const [before, setBefore] = useState("");
  const pick = (value: string, label: string) => (
    <label key={value} className="flex items-start gap-2 text-sm"><input type="radio" name="rehire" value={value} checked={before === value} onChange={() => setBefore(value)} className="mt-1" /><span className="min-w-0 break-words">{label}</span></label>
  );
  return (
    <ActionForm action={recordJoined}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <fieldset className="space-y-2">
        <legend className="label">Have they worked here before?</legend>
        {pick("", "No, make a new record")}
        {found.map((p) => pick(p.id, `Yes, as ${p.label}`))}
        {pick("other", found.length ? "Yes, with another number" : "Yes, open their old record again")}
      </fieldset>
      {found.length > 0 && <p className="mt-2 text-sm text-ink-500">Suggested because the account, email or phone is the same. You decide.</p>}
      {more > 0 && <p className="mt-2 text-sm text-ink-900">{more === 1 ? "Someone else who left matches too" : `${more} others who left match too`}, outside the places you look after. Ask a Company Admin to check.</p>}
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {before === "" && <Field label="Employee number"><input name="number" className="input" maxLength={32} autoComplete="off" required /></Field>}
        {before === "" && <Field label="Work email (optional)" hint="They need one to sign in."><input name="workEmail" type="email" className="input" maxLength={200} autoComplete="off" /></Field>}
        {before === "other" && <Field label="Their old employee number"><input name="oldNumber" className="input" maxLength={32} autoComplete="off" required /></Field>}
        {ask.map((f) => <ValueInput key={f} field={f} choices={choices} blank="Choose" clearable required />)}
      </div>
      {ask.length > 0 && <p className="mt-2 text-sm text-ink-900">What the offer says can no longer be used, so choose again.</p>}
      {ask.includes("MANAGER") && <ManagerList people={choices.people} />}
      <div className="mt-5"><Submit>Record as joined</Submit></div>
    </ActionForm>
  );
}
