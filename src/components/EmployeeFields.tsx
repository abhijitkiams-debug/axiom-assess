import { Field as Labelled } from "@/components/ui";
import { ALWAYS, FIELD_LABEL, TYPE_LABEL, type Field, type Kind } from "@/lib/people/fields";

/** What may be chosen: unretired structure, and people as "E-0142 · Meera Rao". */
export type Choices = { items: Partial<Record<Kind, { id: string; name: string }[]>>; people: string[] };

const optionsFor = (field: Field, c: Choices) =>
  field === "EMPLOYMENT_TYPE" ? Object.entries(TYPE_LABEL).map(([id, name]) => ({ id, name })) : field === "MANAGER" ? [] : c.items[field] ?? [];

/** One value of an employee. `blank` is what leaving it alone means; `clearable` offers None where a person can do without. */
export function ValueInput({ field, name = field, choices, blank, clearable, value, required }: { field: Field; name?: string; choices: Choices; blank: string; clearable?: boolean; value?: string; required?: boolean }) {
  const none = clearable && !ALWAYS.includes(field);
  return (
    <Labelled label={FIELD_LABEL[field]}>
      {field === "MANAGER" ? (
        <>
          <input name={name} list="managers" className="input" defaultValue={value} placeholder={blank} autoComplete="off" required={required} />
          <span className="mt-1 block text-xs text-ink-500">Type a name or number and pick from the list.{none ? " Type None for no manager." : ""}</span>
        </>
      ) : (
        <select name={name} className="input" defaultValue={value ?? ""} required={required}>
          <option value="">{blank}</option>
          {none && <option value="none">None</option>}
          {optionsFor(field, choices).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      )}
    </Labelled>
  );
}

/** The list behind every manager box on the page. */
export const ManagerList = ({ people }: { people: string[] }) => <datalist id="managers">{people.map((p) => <option key={p} value={p} />)}</datalist>;
