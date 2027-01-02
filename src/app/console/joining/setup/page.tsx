import Link from "next/link";
import { prisma } from "@/lib/db";
import { deskChoices, deskSaid } from "@/lib/desks/desks";
import { joiningSetup, OWNERS } from "@/lib/offers/setup";
import { managerChoices, pickLabel } from "@/lib/people/access";
import { TYPE_LABEL } from "@/lib/people/fields";
import { requireMover } from "@/lib/people/guard";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { TaskFields } from "@/components/JoiningForms";
import Opened from "@/components/Opened";
import { Card, Field, PageHeader } from "@/components/ui";
import { removeFromSetup, saveJoiningDocument, saveSetupTask } from "../../offer-actions";

export const dynamic = "force-dynamic";

const PAGE = "/console/joining/setup";
const when = (days: number) => (days === 0 ? "On the joining date" : `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"} ${days < 0 ? "before" : "after"}`);

/** What everyone who accepts is asked for, and what is done for them. Each joining keeps the lists as they were when it started. */
export default async function JoiningSetup({ searchParams: s }: { searchParams: { document?: string; task?: string; saved?: string } }) {
  const { viewer } = await requireMover("JOINING");
  const [{ documents, tasks }, people, desks] = await Promise.all([joiningSetup(), managerChoices(viewer), deskChoices()]);
  const names = new Map((await prisma.employee.findMany({ where: { id: { in: tasks.flatMap((t) => t.ownerId ?? []) } }, select: { id: true, number: true, name: true } })).map((p) => [p.id, pickLabel(p)]));
  const [d, t] = [documents.find((x) => x.id === s.document), tasks.find((x) => x.id === s.task)];
  const row = (list: "documents" | "tasks", x: { id: string; name: string }, line: string) => (
    <li key={x.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
      <span className="min-w-0 flex-1 basis-48"><span className="block break-words font-medium text-ink-900">{x.name}</span><span className="block break-words text-ink-500">{line}</span></span>
      <Link href={`${PAGE}?${list === "tasks" ? "task" : "document"}=${x.id}`} scroll={false} className="btn-ghost btn-sm">Edit<span className="sr-only"> {x.name}</span></Link>
      <ActionButton action={removeFromSetup.bind(null, list, x.id)} confirm={`Remove ${x.name} from this list? People who are already joining keep it.`}>Remove<span className="sr-only"> {x.name}</span></ActionButton>
    </li>
  );
  const form = (title: string, key: string | undefined, body: React.ReactNode) => { const card = <Card title={title}>{body}</Card>; return key ? <Opened key={key}>{card}</Opened> : card; };
  const cancel = <Link href={PAGE} scroll={false} className="btn-ghost">Cancel</Link>;
  return (
    <>
      <PageHeader title="Documents and tasks" subtitle="What everyone is asked for, and what is done for them, from the day they accept. Changes count for whoever accepts next." actions={<Link href="/console/joining" className="btn-outline">Joining</Link>} />
      {s.saved && !d && !t && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card title="Documents to ask for" pad={false}>
            {documents.length === 0 ? <p className="p-5 text-sm text-ink-500">None. Joiners aren’t asked for any document.</p>
              : <ul className="divide-y divide-ink-100">{documents.map((x) => row("documents", x, `${x.required ? "Required" : "Optional"}, ${x.types?.length ? x.types.map((k) => TYPE_LABEL[k]).join(", ") : "everyone"}. ${x.why}`))}</ul>}
          </Card>
          {form(d ? `Edit ${d.name}` : "Add a document", d?.id, (
            <ActionForm key={d?.id ?? documents.length} action={saveJoiningDocument} className="space-y-4">
              {d && <input type="hidden" name="id" value={d.id} />}
              <Field label="Document"><input name="name" className="input" maxLength={100} defaultValue={d?.name} placeholder="Cancelled cheque" autoComplete="off" required /></Field>
              <Field label="Why you ask for it"><input name="why" className="input" maxLength={200} defaultValue={d?.why} placeholder="To set up your pay." autoComplete="off" required /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="required" value="1" defaultChecked={d?.required ?? true} /> Required</label>
              <fieldset>
                <legend className="label">Only for (none means everyone)</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">{Object.entries(TYPE_LABEL).map(([k, label]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="types" value={k} defaultChecked={d?.types?.some((x) => x === k)} /> {label}</label>)}</div>
              </fieldset>
              <div className="flex gap-2"><Submit>{d ? "Save" : "Add document"}</Submit>{d && cancel}</div>
            </ActionForm>
          ))}
        </div>
        <div className="space-y-6">
          <Card title="Tasks" pad={false}>
            {tasks.length === 0 ? <p className="p-5 text-sm text-ink-500">None yet. Add what has to be ready, such as a laptop or a desk.</p>
              : <ul className="divide-y divide-ink-100">{[...tasks].sort((a, b) => a.days - b.days).map((x) => row("tasks", x, `${x.ownerId ? names.get(x.ownerId) ?? "Someone who is gone" : x.owner === "DESK" ? deskSaid(desks, x) : OWNERS[x.owner]}. ${when(x.days)}`))}</ul>}
          </Card>
          {form(t ? `Edit ${t.name}` : "Add a task", t?.id, (
            <ActionForm key={t?.id ?? tasks.length} action={saveSetupTask}>
              {t && <input type="hidden" name="id" value={t.id} />}
              <TaskFields people={people} desks={desks} value={t} person={t?.ownerId && names.get(t.ownerId)} />
              <div className="mt-5 flex gap-2"><Submit>{t ? "Save" : "Add task"}</Submit>{t && cancel}</div>
            </ActionForm>
          ))}
        </div>
      </div>
    </>
  );
}
