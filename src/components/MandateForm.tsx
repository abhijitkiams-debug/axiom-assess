import { keepMandate } from "@/app/console/mandate-actions";
import { fieldLists, MANDATE_KINDS } from "@/lib/field/lists";
import { assignees, PRIORITIES, type OneMandate } from "@/lib/field/mandates";
import { paperSetup } from "@/lib/field/paper-list";
import { structureChoices } from "@/lib/people/access";
import { ActionForm, Submit } from "./forms";
import { Field } from "./ui";

/** Who mandates can go to. HR is named as such, as two people may share a name. */
export const AssigneeOptions = ({ people }: { people: Awaited<ReturnType<typeof assignees>> }) => <>{people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.role !== "RECRUITER" && p.role !== "STAFF" && " (HR)"}</option>)}</>;

/** A new mandate, or the details of one. What it already has stays on offer, though taken off the list since. */
export default async function MandateForm({ m, today }: { m?: OneMandate; today: string }) {
  const [items, people, places, papers] = await Promise.all([fieldLists(), assignees(), structureChoices(), paperSetup()]);
  const has = [m?.cityId, m?.lenderId], shown = items.filter((i) => !i.off || has.includes(i.id)), states = items.filter((i) => i.kind === "STATE");
  const Structure = ({ name, label, kind, now }: { name: string; label: string; kind: "LEGAL_ENTITY" | "LOCATION"; now?: string | null }) => (
    <Field label={label}><select name={name} className="input" required defaultValue={now ?? (places[kind]?.length === 1 ? places[kind][0].id : "")}><option value="">Choose</option>{now && !places[kind]?.some((p) => p.id === now) && <option value={now}>As it is (off the list)</option>}{places[kind]?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
  );
  return (
    <ActionForm action={keepMandate} className="max-w-3xl">
      {m && <><input type="hidden" name="id" value={m.id} /><input type="hidden" name="kind" value={m.kind} /></>}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {!m && <Field label="For" hint="It decides the rounds, so it can’t change later."><select name="kind" className="input" required defaultValue=""><option value="">Choose</option>{Object.entries(MANDATE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>}
        <Field label="How many people"><input name="places" type="number" inputMode="numeric" min={1} max={1000} required className="input" defaultValue={m?.places} /></Field>
        <Field label="Lender"><select name="lenderId" className="input" required defaultValue={m?.lenderId ?? ""}><option value="">Choose</option>{shown.filter((i) => i.kind === "LENDER").map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>
        <Field label="City"><select name="cityId" className="input" required defaultValue={m?.cityId ?? ""}><option value="">Choose</option>{states.map((s) => { const cities = shown.filter((i) => i.parentId === s.id); return cities.length > 0 && <optgroup key={s.id} label={s.name}>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>; })}</select></Field>
        <Field label="Open date"><input name="openOn" type="date" max={today} required className="input" defaultValue={m?.openOn ?? today} /></Field>
        <Field label="Target date"><input name="targetOn" type="date" required className="input" defaultValue={m?.targetOn} /></Field>
        <Field label="Assignee (optional)"><select name="assigneeId" className="input" defaultValue={m?.assigneeId ?? ""}><option value="">Nobody yet</option>{m?.assigneeId && !people.some((p) => p.id === m.assigneeId) && <option value={m.assigneeId}>{m.assignee} (can’t be given one now)</option>}<AssigneeOptions people={people} /></select></Field>
        <Field label="Priority"><select name="priority" className="input" defaultValue={m?.priority ?? "NORMAL"}>{Object.entries(PRIORITIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Structure name="entityId" label="Legal entity they join" kind="LEGAL_ENTITY" now={m?.opening.entityId} />
        <Structure name="locationId" label="Our location" kind="LOCATION" now={m?.opening.locationId} />
      </div>
      {papers.on && (
        <>
          <input type="hidden" name="asks verification" value="yes" />
          <label className="mt-4 flex items-start gap-3 text-sm"><input type="checkbox" name="verification" value="yes" defaultChecked={m?.verification} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" /><span>The lender wants a police verification of everyone<span className="mt-0.5 block text-xs text-ink-500">It can follow up to seven days after the offer is accepted.</span></span></label>
        </>
      )}
      <div className="mt-5"><Submit>{m ? "Save" : "Open the mandate"}</Submit></div>
    </ActionForm>
  );
}
