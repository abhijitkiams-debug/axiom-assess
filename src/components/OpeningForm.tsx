import { keepOpening } from "@/app/console/opening-actions";
import { WORK_MODES } from "@/lib/candidates/form";
import { prisma } from "@/lib/db";
import type { openingFor } from "@/lib/openings/openings";
import { structureChoices } from "@/lib/people/access";
import { toDay } from "@/lib/people/fields";
import { ValueInput, type Choices } from "./EmployeeFields";
import { ActionForm, Submit } from "./forms";
import { Field } from "./ui";

/** A new job, or the details of one. What it already has stays on offer, though retired since. */
export default async function OpeningForm({ o }: { o?: NonNullable<Awaited<ReturnType<typeof openingFor>>> }) {
  const [items, roles] = await Promise.all([
    structureChoices(),
    prisma.jobRole.findMany({ where: { OR: [{ active: true }, { id: o?.drive.roleId ?? "" }] }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const choices: Choices = { items: { ...items }, people: [] };
  for (const [kind, now] of [["LEGAL_ENTITY", o?.entity], ["LOCATION", o?.location], ["DEPARTMENT", o?.department]] as const) {
    if (now?.retiredOn) choices.items[kind] = [...(choices.items[kind] ?? []), { id: now.id, name: `${now.name} (retired)` }];
  }
  return (
    <ActionForm action={keepOpening} className="max-w-3xl">
      {o && <input type="hidden" name="id" value={o.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Job title"><input name="title" className="input" required minLength={2} maxLength={120} defaultValue={o?.drive.title} placeholder="Accounts Executive" autoComplete="off" /></Field>
        <Field label="Job role" hint="Only your team sees this."><select name="roleId" className="input" required defaultValue={o?.drive.roleId ?? ""}><option value="">Choose</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
        <ValueInput field="LOCATION" choices={choices} blank="Not set" value={o?.location?.id} />
        <ValueInput field="LEGAL_ENTITY" choices={choices} blank="Not set" value={o?.entity?.id} />
        <ValueInput field="DEPARTMENT" choices={choices} blank="Not set" value={o?.department?.id} />
        <ValueInput field="EMPLOYMENT_TYPE" choices={choices} blank="Not set" value={o?.employmentType ?? undefined} />
        <Field label="Places to fill"><input name="places" type="number" min={1} max={1000} required className="input" defaultValue={o?.places ?? 1} /></Field>
        <Field label="Last day to apply (optional)" hint="Applications stop at midnight that day."><input name="lastDay" type="date" className="input" defaultValue={o?.lastDay ? toDay(o.lastDay) : ""} /></Field>
      </div>
      <section className="mt-6 border-t border-ink-100 pt-5">
        <h3 className="text-sm font-semibold text-ink-800">At a glance</h3>
        <p className="mb-4 mt-1 text-sm text-ink-500">All optional. People can search by these, and see them at the top of the job.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Who it’s for"><select name="takes" className="input" defaultValue={o?.takes ?? ""}><option value="">Freshers and experienced people</option><option value="FRESHER">Freshers only</option><option value="EXPERIENCED">Experienced people only</option></select></Field>
          <Field label="Work mode"><select name="workMode" className="input" defaultValue={o?.workMode ?? ""}><option value="">Not set</option>{Object.entries(WORK_MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Years of experience, from"><input name="yearsFrom" type="number" min={0} max={60} className="input" defaultValue={o?.yearsFrom ?? ""} /></Field>
          <Field label="Years of experience, to"><input name="yearsTo" type="number" min={0} max={60} className="input" defaultValue={o?.yearsTo ?? ""} /></Field>
          <Field label="Key skills" hint="Up to 20, with a comma between them."><input name="skills" className="input" maxLength={2000} defaultValue={o?.skills.join(", ")} placeholder="Tally, GST" autoComplete="off" /></Field>
          <Field label="Education"><input name="education" className="input" maxLength={120} defaultValue={o?.education ?? ""} placeholder="Any graduate" autoComplete="off" /></Field>
          <Field label="Pay to show" hint="Everyone sees this, just as you type it."><input name="payShown" className="input" maxLength={120} defaultValue={o?.payShown ?? ""} autoComplete="off" /></Field>
        </div>
      </section>
      <div className="mt-6"><Field label="Description" hint="Shown just as you type it. Say what the work is, what you ask for, and how you choose."><textarea name="description" rows={12} className="input" maxLength={10_000} defaultValue={o?.description} /></Field></div>
      <div className="mt-5"><Submit>{o ? "Save" : "Save draft"}</Submit></div>
    </ActionForm>
  );
}
