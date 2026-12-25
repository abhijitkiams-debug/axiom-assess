"use client";
import { useState, type FormEvent } from "react";
import type { ActionResult } from "@/app/console/actions";
import { ActionForm, Submit } from "@/components/forms";
import { Field as Labelled } from "@/components/ui";
import { FIELD_LABEL, FIELDS, isDay, showDay, type Day } from "@/lib/people/fields";
import { ManagerList, ValueInput, type Choices } from "./EmployeeFields";

/** What changes, from when and why. It says what saving will do before you save. */
export default function ChangeForm({ action, id, version, name, today, from: first, choices }: { action: (s: ActionResult, f: FormData) => Promise<ActionResult>; id: string; version: number; name: string; today: Day; from: Day; choices: Choices }) {
  const [effect, setEffect] = useState("");
  const describe = (e: FormEvent) => {
    const form = (e.target as HTMLInputElement).form;
    if (!form) return;
    const f = new FormData(form);
    const said = FIELDS.flatMap((field) => {
      const v = String(f.get(field) ?? "").trim();
      if (!v) return [];
      const none = v.toLowerCase() === "none";
      if (field === "MANAGER") return [none ? "has no manager" : `reports to ${v.split(" · ")[1] ?? v}`];
      const el = form.elements.namedItem(field) as HTMLSelectElement;
      return [none ? `has no ${FIELD_LABEL[field].toLowerCase()}` : `${FIELD_LABEL[field].toLowerCase()} is ${el.selectedOptions[0].text}`];
    });
    const from = String(f.get("startsOn") ?? "");
    if (!said.length || !isDay(from)) return setEffect("");
    const when = from > today ? " Nothing changes before then." : from < today ? " This changes the record from that date on." : "";
    setEffect(`From ${showDay(from)}, ${name}: ${said.join(", ")}.${when}`);
  };
  return (
    <div onChange={describe}>
      <ActionForm action={action}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={version} />
        <ManagerList people={choices.people} />
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((field) => <ValueInput key={field} field={field} choices={choices} blank="No change" clearable />)}
          <Labelled label="From"><input type="date" name="startsOn" className="input" defaultValue={first} required /></Labelled>
          <Labelled label="Why"><input name="reason" className="input" maxLength={300} placeholder="Team move" required /></Labelled>
        </div>
        <p role="status" className="mt-4 min-h-5 text-sm text-ink-700">{effect}</p>
        <div className="mt-3"><Submit>Save change</Submit></div>
      </ActionForm>
    </div>
  );
}
