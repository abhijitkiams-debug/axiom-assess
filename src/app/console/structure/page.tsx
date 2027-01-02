import Link from "next/link";
import { prisma } from "@/lib/db";
import { managerChoices, pickLabel } from "@/lib/people/access";
import { headsOn } from "@/lib/people/chart";
import { requireStructure } from "@/lib/people/guard";
import { ManagerList } from "@/components/EmployeeFields";
import { FIELD_LABEL, isKind, KIND_PLURAL, KINDS } from "@/lib/people/fields";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, cx, Empty, Field, PageHeader, Tabs } from "@/components/ui";
import { retireStructureItem, saveStructureItem } from "../employee-actions";

export const dynamic = "force-dynamic";

const EXAMPLE = { LEGAL_ENTITY: "Acme India Pvt Ltd", LOCATION: "Bengaluru", DEPARTMENT: "Risk", GRADE: "G4", DESIGNATION: "Senior Analyst", COST_CENTRE: "Operations" };

export default async function Structure({ searchParams }: { searchParams: { kind?: string; edit?: string } }) {
  const { viewer } = await requireStructure();
  const kind = isKind(searchParams.kind) ? searchParams.kind : "LEGAL_ENTITY";
  const [one, many] = [FIELD_LABEL[kind].toLowerCase(), KIND_PLURAL[kind]];
  const [rows, heads] = await Promise.all([
    prisma.orgItem.findMany({ where: { kind }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true, parentId: true, retiredOn: true } }),
    kind === "DEPARTMENT" ? headsOn(viewer.today) : null,
  ]);
  const items = rows.map((i) => ({ ...i, head: heads?.get(i.id) }));
  // Departments sit under the one they belong to. Nothing else has a parent, so the other lists stay flat.
  const under = (parentId: string | null, depth = 0): ((typeof items)[number] & { depth: number })[] => items.filter((i) => i.parentId === parentId).flatMap((i) => [{ ...i, depth }, ...under(i.id, depth + 1)]);
  const editing = items.find((i) => i.id === searchParams.edit);
  return (
    <>
      <PageHeader title="Structure" subtitle="The lists every employee record is built from. Rename anything at any time. Retire it once nobody is in it." actions={<Link href="/console/employees" className="btn-outline">Employees</Link>} />
      <Tabs items={KINDS.map((k) => ({ href: `/console/structure?kind=${k}`, label: KIND_PLURAL[k] }))} active={many} />
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_360px]">
        <Card title={editing ? `Edit ${editing.name}` : `Add a ${one}`} className="xl:order-last">
          <ActionForm key={editing?.id ?? kind} action={saveStructureItem} className="space-y-3">
            <input type="hidden" name="kind" value={kind} />
            {editing && <input type="hidden" name="id" value={editing.id} />}
            <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={editing?.name} placeholder={EXAMPLE[kind]} autoFocus={!!editing} required /></Field>
            <Field label="Code (optional)"><input name="code" className="input" maxLength={20} defaultValue={editing?.code ?? ""} /></Field>
            {kind === "DEPARTMENT" && (
              <Field label="Inside">
                <select name="parentId" className="input" defaultValue={editing?.parentId ?? ""}>
                  <option value="">No other department</option>
                  {items.filter((i) => i.id !== editing?.id && (!i.retiredOn || i.id === editing?.parentId)).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                </select>
              </Field>
            )}
            {kind === "DEPARTMENT" && (
              <>
                <ManagerList people={await managerChoices(viewer)} />
                <Field label="Head (optional)" hint={<span className="text-ink-500">Whom to go to. They need not be anyone’s manager.</span>}><input name="head" list="managers" className="input" defaultValue={editing?.head ? pickLabel(editing.head) : ""} placeholder="Name or number" autoComplete="off" maxLength={200} /></Field>
              </>
            )}
            <div className="flex gap-2">
              <Submit>{editing ? "Save" : `Add ${one}`}</Submit>
              {editing && <Link href={`/console/structure?kind=${kind}`} className="btn-ghost">Cancel</Link>}
            </div>
          </ActionForm>
        </Card>
        {items.length === 0 ? <Empty title={`No ${many.toLowerCase()} yet`} body={`Add the first one, such as ${EXAMPLE[kind]}. You can choose it for people straight away.`} /> : (
          <Card title={many} pad={false}>
            <ul className="divide-y divide-ink-100">
              {under(null).map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-x-2 gap-y-2 px-5 py-3">
                  <span className={cx("min-w-0 flex-1 break-words text-sm font-medium", i.retiredOn ? "text-ink-500" : "text-ink-900")} style={{ paddingLeft: `${Math.min(i.depth, 6) * 1.25}rem` }}>
                    {i.name}{i.parentId && <span className="sr-only">, inside {items.find((x) => x.id === i.parentId)?.name}</span>}{i.code && <span className="ml-2 font-normal text-ink-500">{i.code}</span>}
                    {i.head && <span className="ml-2 font-normal text-ink-500">Headed by {i.head.name}</span>}
                    {i.retiredOn && <Badge className="ml-2">Retired</Badge>}
                  </span>
                  <Link href={`/console/structure?kind=${kind}&edit=${i.id}`} className="btn-ghost btn-sm">Edit<span className="sr-only"> {i.name}</span></Link>
                  <ActionForm action={retireStructureItem} className="contents [&>div:empty]:hidden [&>div]:mt-0 [&>div]:basis-full">
                    <input type="hidden" name="id" value={i.id} />
                    <input type="hidden" name="retired" value={i.retiredOn ? "0" : "1"} />
                    <Submit className="btn-outline btn-sm">{i.retiredOn ? "Bring back" : "Retire"}<span className="sr-only"> {i.name}</span></Submit>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
