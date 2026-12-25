import Link from "next/link";
import { prisma } from "@/lib/db";
import { findPeople, managerChoices, mayManage, pickLabel, structureChoices, type Person, type Viewer } from "@/lib/people/access";
import { findEntry, reportsTo } from "@/lib/people/record";
import { addDays, ALWAYS, COLUMN, FIELD_LABEL, FIELDS, showDay, toDay, type Field as FieldName } from "@/lib/people/fields";
import ChangeForm from "@/components/ChangeForm";
import { ManagerList, ValueInput } from "@/components/EmployeeFields";
import { ActionForm, Submit } from "@/components/forms";
import { Card, Field } from "@/components/ui";
import { changeEmployee, correctEntry, moveTeam, rehireEmployee, saveEmployeeDetails, saveLeaving } from "../../employee-actions";

const PANELS = ["change", "details", "leave", "rehire", "team", "correct"] as const;
type PanelName = (typeof PANELS)[number];
export const isPanel = (x: unknown): x is PanelName => (PANELS as readonly unknown[]).includes(x);

const Why = ({ value }: { value?: string }) => <Field label="Why"><input name="reason" className="input" maxLength={300} defaultValue={value} required /></Field>;

/** One thing at a time, opened above the record. `period` is the latest one, which is what details and leaving change. */
export default async function Panel({ panel, person: p, period, version, viewer, entry, base }: { panel: PanelName; person: Person; period: { joinedOn: Date; noticeFrom: Date | null; lastDay: Date | null; reason: string | null }; version: number; viewer: Viewer; entry?: string; base: string }) {
  const { today } = viewer;
  const needsChoices = panel === "change" || panel === "rehire" || panel === "correct" || panel === "team";
  const [items, people] = needsChoices ? await Promise.all([structureChoices(), managerChoices(viewer)]) : [{}, []];
  const choices = { items, people: people.filter((x) => x !== pickLabel(p)) };
  const who = <><input type="hidden" name="id" value={p.id} /><input type="hidden" name="version" value={version} /></>;
  const cancel = <Link href={base} className="btn-ghost btn-sm" scroll={false}>Cancel</Link>;

  if (panel === "change") {
    return <Card title="Make a change" action={cancel} className="mb-6"><ChangeForm action={changeEmployee} id={p.id} version={version} name={p.name} today={today} from={toDay(period.joinedOn) > today ? toDay(period.joinedOn) : today} choices={choices} /></Card>;
  }

  if (panel === "details") {
    return (
      <Card title="Edit details" action={cancel} className="mb-6">
        <ActionForm action={saveEmployeeDetails}>
          {who}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Name"><input name="name" className="input" maxLength={120} defaultValue={p.name} autoFocus required /></Field>
            <Field label="Work email"><input name="workEmail" type="email" className="input" maxLength={200} defaultValue={p.workEmail ?? ""} /></Field>
            <Field label="Joining date"><input name="joinedOn" type="date" className="input" defaultValue={toDay(period.joinedOn)} required /></Field>
          </div>
          <p className="mt-3 text-sm text-ink-500">For fixing mistakes. The number {p.number} never changes.</p>
          <div className="mt-4"><Submit>Save details</Submit></div>
        </ActionForm>
      </Card>
    );
  }

  if (panel === "leave") {
    const team = (await reportsTo(p.id, today)).length > 0;
    return (
      <Card title="Leaving" action={cancel} className="mb-6">
        {team && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900">People report to {p.name}. <Link href={`${base}?do=team`} className="font-semibold underline">Give them a new manager</Link> first.</p>}
        <ActionForm action={saveLeaving}>
          {who}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Notice from (optional)"><input name="noticeFrom" type="date" className="input" defaultValue={period.noticeFrom ? toDay(period.noticeFrom) : ""} autoFocus /></Field>
            <Field label="Last day"><input name="lastDay" type="date" className="input" defaultValue={period.lastDay ? toDay(period.lastDay) : ""} /></Field>
            <Field label="Why"><input name="reason" className="input" maxLength={300} defaultValue={period.reason ?? ""} /></Field>
          </div>
          <p className="mt-3 text-sm text-ink-500">They work here up to and including the last day. Clear both dates if they are staying.</p>
          <div className="mt-4"><Submit>Save</Submit></div>
        </ActionForm>
      </Card>
    );
  }

  if (panel === "rehire") {
    const last = p.lastDay ? toDay(p.lastDay) : today;
    const boss = p.managerId ? (await findPeople(viewer, [p.managerId], "directory"))[0] : undefined;
    const before = (f: FieldName) => (f === "MANAGER" ? !boss ? "" : boss.status === "left" ? "None" : pickLabel(boss) : p[COLUMN[f]] ?? "");
    return (
      <Card title={`Rehire ${p.name}`} action={cancel} className="mb-6">
        <ActionForm action={rehireEmployee}>
          {who}
          <ManagerList people={choices.people} />
          <p className="mb-4 text-sm text-ink-500">The same record and number carry on. These are the details from before; change what is different now.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New joining date"><input name="joinedOn" type="date" className="input" min={addDays(last, 1)} defaultValue={last < today ? today : addDays(last, 1)} autoFocus required /></Field>
            {FIELDS.map((f) => <ValueInput key={f} field={f} choices={choices} blank="As before" value={before(f)} clearable required={ALWAYS.includes(f)} />)}
          </div>
          <div className="mt-4"><Submit>Rehire</Submit></div>
        </ActionForm>
      </Card>
    );
  }

  if (panel === "team") {
    const all = await reportsTo(p.id, today);
    const team = (await findPeople(viewer, all)).filter((x) => mayManage(viewer, x));
    const at = new Map((await prisma.employee.findMany({ where: { id: { in: team.map((x) => x.id) } }, select: { id: true, version: true } })).map((x) => [x.id, x.version]));
    return (
      <Card title={`Move the people who report to ${p.name}`} action={cancel} className="mb-6">
        {team.length < all.length && <p className="mb-4 text-sm text-ink-700">Some of the people who report to {p.name} are outside your access. Ask a Company Admin to move them.</p>}
        {team.length === 0 ? <p className="text-sm text-ink-500">There is nobody here for you to move.</p> : (
          <ActionForm action={moveTeam}>
            {who}
            <ManagerList people={choices.people} />
            <fieldset>
              <legend className="label">Who moves</legend>
              <div className="grid max-h-64 gap-x-4 overflow-y-auto sm:grid-cols-2">
                {team.map((x) => <label key={x.id} className="flex items-center gap-2 py-1.5 text-sm"><input type="checkbox" name="person" value={`${x.id} ${at.get(x.id)}`} defaultChecked className="h-4 w-4 accent-brand-600" />{x.name}<span className="whitespace-nowrap text-ink-500">{x.number}</span></label>)}
              </div>
            </fieldset>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <ValueInput field="MANAGER" choices={choices} blank="Name or number" required />
              <Field label="From"><input name="startsOn" type="date" className="input" defaultValue={p.lastDay ? addDays(toDay(p.lastDay), 1) : today} required /></Field>
              <Why />
            </div>
            <div className="mt-4"><Submit>Move them</Submit></div>
          </ActionForm>
        )}
      </Card>
    );
  }

  const row = entry ? await findEntry(p.id, entry) : null;
  if (!row) return <Card title="Correct an entry" action={cancel} className="mb-6"><p className="text-sm text-ink-700">That entry has already been corrected or undone.</p></Card>;
  const field = row.field as FieldName;
  // A retired value is no longer in the list, but it is what this entry says.
  if (row.item?.retiredOn && field !== "MANAGER" && field !== "EMPLOYMENT_TYPE") choices.items = { ...items, [field]: [...((items as typeof choices.items)[field] ?? []), row.item] };
  return (
    <Card title={`Correct ${FIELD_LABEL[field].toLowerCase()} from ${showDay(toDay(row.startsOn))}`} action={cancel} className="mb-6">
      <ActionForm action={correctEntry}>
        {who}
        <input type="hidden" name="entry" value={row.id} />
        <ManagerList people={choices.people} />
        <div className="grid gap-4 sm:grid-cols-3">
          <ValueInput field={field} name="value" choices={choices} blank="Choose" clearable required value={row.manager ? pickLabel(row.manager) : row.itemId ?? row.employmentType ?? "none"} />
          <Field label="From"><input name="startsOn" type="date" className="input" defaultValue={toDay(row.startsOn)} required /></Field>
          <Why />
        </div>
        <p className="mt-3 text-sm text-ink-500">For a mistake in what was recorded. The old entry stays in the history, marked as corrected. If something really changed, make a change instead.</p>
        <div className="mt-4"><Submit>Save correction</Submit></div>
      </ActionForm>
    </Card>
  );
}
