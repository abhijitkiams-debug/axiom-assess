import Link from "@/components/Link";
import { Part } from "@/components/ReadOnly";
import { manages } from "@/lib/access";
import { prisma } from "@/lib/db";
import { deskChoices, deskSaid } from "@/lib/desks/desks";
import { exitSetup } from "@/lib/exit/setup";
import { EXIT_KINDS } from "@/lib/exit/words";
import type { Term } from "@/lib/exit/dates";
import { OWNERS } from "@/lib/offers/setup";
import { managerChoices, pickLabel } from "@/lib/people/access";
import { showDay, TYPE_LABEL } from "@/lib/people/fields";
import { requireMover } from "@/lib/people/guard";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { TaskFields } from "@/components/JoiningForms";
import Opened from "@/components/Opened";
import { Card, Field, PageHeader } from "@/components/ui";
import { dropExitAskTask, dropExitTerm, saveExitAskTask, saveExitTerm, saveProbationStart } from "../../exit-actions";

export const dynamic = "force-dynamic";

const PAGE = "/console/exits/setup";
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const when = (n: number) => (n === 0 ? "On the last day" : `${days(Math.abs(n))} ${n < 0 ? "before" : "after"}`);

/** How long probation and notice are, and what is done when someone leaves. For those who look after everyone. */
export default async function ExitSetup({ searchParams: s }: { searchParams: { term?: string; task?: string; saved?: string } }) {
  const { viewer, user } = await requireMover("EXITS"), both = manages(user, "PROBATION"); // how long probation and notice are belongs to both modules
  const [{ on, terms, tasks }, people, desks, entities] = await Promise.all([exitSetup(), managerChoices(viewer), deskChoices(),prisma.orgItem.findMany({ where: { kind: "LEGAL_ENTITY" }, orderBy: { name: "asc" }, select: { id: true, name: true, retiredOn: true } })]);
  const names = new Map((await prisma.employee.findMany({ where: { id: { in: tasks.flatMap((t) => t.ownerId ?? []) } }, select: { id: true, number: true, name: true } })).map((p) => [p.id, pickLabel(p)]));
  const [term, task] = [terms.find((t) => t.id === s.term), tasks.find((t) => t.id === s.task)];
  const rest = (t: Term) => !t.entityId && !t.employmentType;
  const who = (t: Term) => (rest(t) ? "Everyone else" : [t.entityId && (entities.find((e) => e.id === t.entityId)?.name ?? "An entity that is gone"), t.employmentType && TYPE_LABEL[t.employmentType]].filter(Boolean).join(", "));
  const cancel = <Link href={PAGE} scroll={false} className="btn-ghost">Cancel</Link>;
  const form = (title: string, key: string | undefined, body: React.ReactNode) => { const card = <Card title={title}>{body}</Card>; return key ? <Opened key={key}>{card}</Opened> : card; };
  const row = (id: string, name: string, line: string, edit: string, remove?: React.ReactNode) => (
    <li key={id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
      <span className="min-w-0 flex-1 basis-48"><span className="block break-words font-medium text-ink-900">{name}</span><span className="block break-words text-ink-500">{line}</span></span>
      <Link href={`${PAGE}?${edit}=${id}`} scroll={false} className="btn-ghost btn-sm">Edit<span className="sr-only"> {name}</span></Link>
      {remove}
    </li>
  );
  const number = (name: string, label: string, max: number, value?: number) => <Field label={label}><input name={name} type="number" min={0} max={max} className="input" defaultValue={value} required /></Field>;
  return (
    <>
      <PageHeader title="Probation, notice and checklist" subtitle="Changes count from now on. Probations and exits that have started keep what they have." actions={<Link href="/console/exits" className="btn-outline">Exits</Link>} />
      {s.saved && !term && !task && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      <Part edits={both}><Card title="Probation" className="mb-6">
        <p className="mb-4 text-sm text-ink-700">{on ? `On for everyone who joins on ${showDay(on)} or later.` : "Off. Nobody’s probation starts by itself."} For someone who joined earlier, set a date on their record.</p>
        <ActionForm key={on} action={saveProbationStart} className="flex flex-wrap items-end gap-3 [&>div:last-child]:mt-0 [&>div:last-child]:basis-full [&>div:empty]:hidden">
          <Field label="For those who join from"><input name="on" type="date" className="input" defaultValue={on ?? viewer.today} required /></Field>
          <Submit className={on ? "btn-outline" : "btn-primary"}>{on ? "Change" : "Switch on"}</Submit>
        </ActionForm>
        {on && <ActionForm action={saveProbationStart} className="mt-2"><input type="hidden" name="off" value="1" /><Submit className="btn-ghost btn-sm" confirm="Switch probation off? Those that have started go on.">Switch off</Submit></ActionForm>}
      </Card></Part>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Part edits={both}><Card title="Probation and notice" pad={false}>
            <p className="px-5 pt-4 text-sm text-ink-500">The entry that fits someone most closely counts.</p>
            <ul className="mt-2 divide-y divide-ink-100">
              {terms.map((t) => row(t.id, who(t), `${t.months ? `${t.months} ${t.months === 1 ? "month" : "months"} of probation, ${days(t.noticeDuring)} of notice in it, ${t.noticeAfter} after` : `No probation, ${days(t.noticeAfter)} of notice`}`, "term",
                !rest(t) && <ActionButton action={dropExitTerm.bind(null, t.id)} confirm={`Remove the entry for ${who(t)}?`}>Remove<span className="sr-only"> {who(t)}</span></ActionButton>))}
            </ul>
          </Card></Part>
          {both && form(term? `Edit ${who(term)}` : "Add an entry", term?.id, (
            <ActionForm key={term?.id ?? terms.length} action={saveExitTerm}>
              {term && <input type="hidden" name="id" value={term.id} />}
              <div className="grid gap-4 sm:grid-cols-2">
                {!(term && rest(term)) && <>
                  <Field label="Legal entity"><select name="entityId" className="input" defaultValue={term?.entityId ?? ""}><option value="">Any</option>{entities.filter((e) => !e.retiredOn || e.id === term?.entityId).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
                  <Field label="Employment type"><select name="employmentType" className="input" defaultValue={term?.employmentType ?? ""}><option value="">Any</option>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                </>}
                <div className="sm:col-span-2">{number("months", "Months of probation (0 for none)", 24, term?.months)}</div>
                {number("noticeDuring", "Days of notice in probation", 365, term?.noticeDuring)}
                {number("noticeAfter", "Days of notice after it", 365, term?.noticeAfter)}
              </div>
              <div className="mt-5 flex gap-2"><Submit>{term ? "Save" : "Add entry"}</Submit>{term && cancel}</div>
            </ActionForm>
          ))}
        </div>
        <div className="space-y-6">
          <Card title="Checklist" pad={false}>
            {tasks.length === 0 ? <p className="p-5 text-sm text-ink-500">None. Add what has to be done when someone leaves.</p>
              : <ul className="divide-y divide-ink-100">{[...tasks].sort((a, b) => a.days - b.days).map((t) => row(t.id, t.name, `${t.ownerId ? names.get(t.ownerId) ?? "Someone who is gone" : t.owner === "DESK" ? deskSaid(desks, t) : OWNERS[t.owner]}. ${when(t.days)}. ${t.kinds.length ? t.kinds.map((k) => EXIT_KINDS[k]).join(", ") : "Every exit"}${t.needed ? ". Letters wait for it" : ""}`, "task",
                <ActionButton action={dropExitAskTask.bind(null, t.id)} confirm={`Remove ${t.name} from this list? People who are already leaving keep it.`}>Remove<span className="sr-only"> {t.name}</span></ActionButton>))}</ul>}
          </Card>
          {form(task ? `Edit ${task.name}` : "Add a task", task?.id, (
            <ActionForm key={task?.id ?? tasks.length} action={saveExitAskTask}>
              {task && <input type="hidden" name="id" value={task.id} />}
              <TaskFields around="last day" people={people} desks={desks} value={task} person={task?.ownerId && names.get(task.ownerId)} />
              <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" name="needed" value="1" defaultChecked={task?.needed} className="h-4 w-4 accent-brand-600" /> Letters wait for this</label>
              <fieldset className="mt-4">
                <legend className="label">Only for (none means every exit)</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">{Object.entries(EXIT_KINDS).map(([k, label]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="kinds" value={k} defaultChecked={task?.kinds.some((x) => x === k)} className="h-4 w-4 accent-brand-600" /> {label}</label>)}</div>
              </fieldset>
              <div className="mt-5 flex gap-2"><Submit>{task ? "Save" : "Add task"}</Submit>{task && cancel}</div>
            </ActionForm>
          ))}
        </div>
      </div>
    </>
  );
}
