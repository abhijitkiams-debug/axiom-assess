import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { findPeople, managerChoices, mayManage, pickLabel, structureChoices, type Person, type Viewer } from "@/lib/people/access";
import { findEntry, reportsTo } from "@/lib/people/record";
import { isId } from "@/lib/access";
import { WHAT } from "@/lib/people/documents";
import { addDays, ALWAYS, COLUMN, FIELD_LABEL, FIELDS, isDay, showDay, toDay, type Field as FieldName } from "@/lib/people/fields";
import type { aboutOf } from "@/lib/people/about";
import AboutForm from "@/components/AboutForm";
import ChangeForm from "@/components/ChangeForm";
import PhotoForm from "@/components/PhotoForm";
import { ManagerList, ValueInput } from "@/components/EmployeeFields";
import { ActionForm, Submit } from "@/components/forms";
import { Card, Field } from "@/components/ui";
import LetterChoice from "@/components/LetterChoice";
import { OfferUpload } from "@/components/OfferForm";
import { probationOf } from "@/lib/exit/probation";
import { EXIT_KINDS, VIEWS } from "@/lib/exit/words";
import { listTemplates } from "@/lib/offers/templates";
import { changeEmployee, correctEntry, moveTeam, rehireEmployee, saveEmployeeDetails } from "../../employee-actions";
import { decideProbation, removeDocument, startExit, startProbation } from "../../exit-actions";

const PANELS = ["change", "details", "exit", "probation", "letter", "write", "promotion", "add", "off", "rehire", "team", "correct", "photo", "about"] as const;
type PanelName = (typeof PANELS)[number];
export const isPanel = (x: unknown): x is PanelName => (PANELS as readonly unknown[]).includes(x);

const Why = ({ value }: { value?: string }) => <Field label="Why"><input name="reason" className="input" maxLength={300} defaultValue={value} required /></Field>;

/** One thing at a time, opened above the record. `period` is the latest one, which is what details and probation belong to. */
export default async function Panel({ panel, person: p, period, version, viewer, entry, on, file, base, ends, photo, about }: { /** They may open an exit. */ ends: boolean; photo: boolean; about: Awaited<ReturnType<typeof aboutOf>>; panel: PanelName; person: Person; period: { joinedOn: Date }; version: number; viewer: Viewer; entry?: string; /** A promotion's day. */ on?: string; file?: string; base: string }) {
  const { today } = viewer;
  const needsChoices = panel === "change" || panel === "rehire" || panel === "correct" || panel === "team";
  const [items, people] = needsChoices ? await Promise.all([structureChoices(), managerChoices(viewer)]) : [{}, []];
  const choices = { items, people: people.filter((x) => x !== pickLabel(p)) };
  const who = <><input type="hidden" name="id" value={p.id} /><input type="hidden" name="version" value={version} /></>;
  const cancel = <Link href={base} className="btn-ghost btn-sm" scroll={false}>Cancel</Link>;

  if (panel === "change") {
    return <Card title="Make a change" action={cancel} className="mb-6"><ChangeForm action={changeEmployee} id={p.id} version={version} name={p.name} today={today} from={toDay(period.joinedOn) > today ? toDay(period.joinedOn) : today} choices={choices} /></Card>;
  }

  if (panel === "photo") return <Card title={`${p.name}’s photo`} action={<Link href={base} className="btn-ghost btn-sm" scroll={false}>Done</Link>}><PhotoForm hr id={p.id} name={p.name} photo={photo} /></Card>;

  if (panel === "about") {
    return <Card title={`About ${p.name}`}>{about?.edits ? <AboutForm key={about.version} id={p.id} version={about.version} about={about.about} back={base} /> : <p className="text-sm text-ink-700">You can’t change this.</p>}</Card>;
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

  if (panel === "exit") {
    return (
      <Card title="Start an exit" action={cancel} className="mb-6">
        <ActionForm action={startExit}>
          <input type="hidden" name="employeeId" value={p.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="How they leave"><select name="kind" className="input" defaultValue="" autoFocus required><option value="">Choose</option>{Object.entries(EXIT_KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field>
            <Field label="Note (optional)"><textarea name="note" className="input" rows={2} maxLength={1000} /></Field>
          </div>
          <p className="mt-3 text-sm text-ink-500">Only HR sees this until you confirm the last day, on the next page. A resignation is different: they and their managers see that at once, without your note.</p>
          <div className="mt-4"><Submit>Start</Submit></div>
        </ActionForm>
      </Card>
    );
  }

  if (panel === "probation") {
    const b = await probationOf(p.id);
    if (!b) {
      return (
        <Card title="Set a probation" action={cancel} className="mb-6">
          <ActionForm action={startProbation}>
            <input type="hidden" name="employeeId" value={p.id} />
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Last day of probation"><input name="endsOn" type="date" className="input" min={addDays(toDay(period.joinedOn), 1)} autoFocus required /></Field><Why /></div>
            <div className="mt-4"><Submit>Set</Submit></div>
          </ActionForm>
        </Card>
      );
    }
    if (b.decision) return <Card title="Probation" action={cancel} className="mb-6"><p className="text-sm text-ink-700">This is already decided.</p></Card>;
    const form = (decision: string, title: string, about: string, button: string, fields: React.ReactNode, style?: string) => (
      <section className="min-w-0">
        <h3 className="font-semibold text-ink-900">{title}</h3>
        <p className="mb-4 mt-1 text-sm text-ink-500">{about}</p>
        <ActionForm action={decideProbation} className="space-y-4">
          <input type="hidden" name="id" value={b.id} /><input type="hidden" name="employeeId" value={p.id} /><input type="hidden" name="decision" value={decision} />
          {fields}
          <Submit className={style}>{button}</Submit>
        </ActionForm>
      </section>
    );
    return (
      <Card title={`Probation, ${b.endsOn < today ? "ended" : "ends"} ${showDay(b.endsOn)}`} action={cancel} className="mb-6">
        <p className="mb-6 break-words text-sm text-ink-700">{b.view ? `Their manager suggests: ${VIEWS[b.view]}.${b.viewNote ? ` “${b.viewNote}”` : ""}` : "Their manager has not given a view yet."}</p>
        <div className="grid gap-8 lg:grid-cols-3">
          {form("CONFIRM", "Confirm", "Probation is over and they stay. You can make their letter next.", "Confirm them", <Field label="Note (optional)"><input name="reason" className="input" maxLength={500} autoComplete="off" /></Field>)}
          {form("EXTEND", "Extend", "Their manager is asked again before the new date.", "Extend", <><Field label="New last day of probation"><input name="endsOn" type="date" className="input" min={addDays(b.endsOn, 1)} required /></Field><Why /></>, "btn-outline")}
          {ends && form("END", "End their job", "This opens an exit. You set the last day there.", "End their job", <><Field label="How it is recorded"><select name="kind" className="input" defaultValue="" required><option value="">Choose</option><option value="DISMISSED">{EXIT_KINDS.DISMISSED}</option><option value="CONTRACT_END">{EXIT_KINDS.CONTRACT_END}</option></select></Field><Why /></>, "btn-danger")}
        </div>
      </Card>
    );
  }

  if (panel === "letter") {
    return (
      <Card title="Make a confirmation letter" action={cancel} className="mb-6">
        <OfferUpload url="/api/employee-files" hidden={{ employeeId: p.id, purpose: "CONFIRMATION" }} button="Make letter" to={`${base}?saved=1`}>
          <LetterChoice templates={await listTemplates("CONFIRMATION")} purpose="CONFIRMATION" source="their record today" />
          <p className="mt-3 text-sm text-ink-500">Only HR sees it until you release it. Read it first.</p>
        </OfferUpload>
      </Card>
    );
  }

  if (panel === "write") {
    return (
      <Card title="Make a letter" action={cancel} className="mb-6">
        <OfferUpload url="/api/employee-files" hidden={{ employeeId: p.id, purpose: "GENERAL" }} button="Make letter" to={`${base}?saved=1`}>
          <div className="mb-5 max-w-md"><Field label="Who is it for? (optional)" hint="Used where the template says so."><input name="forWhom" className="input" maxLength={200} autoComplete="off" /></Field></div>
          <LetterChoice templates={await listTemplates("GENERAL")} purpose="GENERAL" source="their record today" />
          <p className="mt-3 text-sm text-ink-500">Only HR sees it until you release it. Read it first.</p>
        </OfferUpload>
      </Card>
    );
  }

  if (panel === "promotion") {
    const marked = isDay(on) && (await prisma.employmentChange.count({ where: { employeeId: p.id, startsOn: new Date(on), current: true, promotion: true } })) > 0;
    if (!marked) return <Card title="Make a promotion letter" action={cancel} className="mb-6"><p className="text-sm text-ink-700">That change isn’t marked as a promotion. Mark it on the timeline first.</p></Card>;
    return (
      <Card title={`Make a letter for the promotion on ${showDay(on)}`} action={cancel} className="mb-6">
        <OfferUpload url="/api/employee-files" hidden={{ employeeId: p.id, purpose: "PROMOTION", promotedOn: on }} button="Make letter" to={`${base}?saved=1`}>
          <LetterChoice templates={await listTemplates("PROMOTION")} purpose="PROMOTION" source="their record from that day" />
          <p className="mt-3 text-sm text-ink-500">Only HR sees it until you release it. Read it first.{on > today && ` They don’t see this promotion before ${showDay(on)}. If you release the letter now, it tells them.`}</p>
        </OfferUpload>
      </Card>
    );
  }

  if (panel === "add") {
    return (
      <Card title="Add a document" action={cancel} className="mb-6">
        <p className="mb-5 text-sm text-ink-500">For letters and papers from before Axiom, or from elsewhere.</p>
        <OfferUpload url="/api/employee-files" hidden={{ employeeId: p.id }} button="Add document" to={`${base}?saved=1`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="What it is"><select name="what" className="input" defaultValue="" required><option value="">Choose</option>{Object.entries(WHAT).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field>
            <Field label="Its day" hint="The date on the document."><input name="day" type="date" className="input" min="1950-01-01" max={today} required /></Field>
            <Field label="Name (for “Something else”)"><input name="name" className="input" maxLength={80} autoComplete="off" /></Field>
            <Field label="PDF, JPG or PNG, up to 5 MB"><input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" className="block w-full text-sm" required /></Field>
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" name="seen" value="1" className="h-4 w-4 accent-brand-600" />They can see it</label>
        </OfferUpload>
      </Card>
    );
  }

  if (panel === "off") {
    const doc = isId(file) ? await prisma.employeeFile.findFirst({ where: { id: file, employeeId: p.id, added: true }, select: { name: true } }) : null;
    if (!doc) return <Card title="Take a document off" action={cancel} className="mb-6"><p className="text-sm text-ink-700">That document was not found. It may be off already.</p></Card>;
    return (
      <Card title={`Take “${doc.name}” off`} action={cancel} className="mb-6">
        <ActionForm action={removeDocument}>
          <input type="hidden" name="id" value={file} /><input type="hidden" name="employeeId" value={p.id} />
          <p className="mb-4 text-sm text-ink-700">Take this document off {p.name}’s record? The file is deleted. This can’t be undone.</p>
          <div className="max-w-md"><Why /></div>
          <div className="mt-4"><Submit className="btn-danger">Take it off</Submit></div>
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
