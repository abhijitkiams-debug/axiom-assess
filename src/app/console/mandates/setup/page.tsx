import Link from "next/link";
import { redirect } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { MAY_REQUIRE, type MayRequire } from "@/lib/field/details";
import { fieldLists, LISTS, MANDATE_KINDS, required, roleOf, type FieldListItem, type ListKind, type MandateKind } from "@/lib/field/lists";
import { fieldOn } from "@/lib/field/reach";
import { stageDays, WAITS } from "@/lib/field/stage";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { keepItem, keepRequired, keepStageDays, takeOffItem } from "../../mandate-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mandates setup" };

const TITLE: Record<ListKind, string> = { LENDER: "Lenders", CITY: "Cities", AGENCY: "Agencies", STATE: "States" };
const DAYS = { SOURCING: "Sourcing", ROUND: "Each round", OFFER: "Offer", FIRST_VISIT: "First visit" } as const;

/** Lists, what is needed before round 1, and the days each stage may take (field-hiring FR-A1, FR-A6, FR-A12). */
export default async function Setup() {
  const u = await requireRole(...HIRING_ROLES);
  if (!(await fieldOn())) redirect("/console/mandates");
  const kinds = Object.keys(MANDATE_KINDS) as MandateKind[];
  const [items, need, days, roles] = await Promise.all([fieldLists(), required(), stageDays(), Promise.all(kinds.map((k) => roleOf(k)))]);
  const states = items.filter((i) => i.kind === "STATE");
  return (
    <>
      <PageHeader kicker={<Link href="/console/mandates" className="hover:underline">Mandates</Link>} title="Setup" subtitle="What you choose from when you open a mandate, and what each person needs." />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          {(["LENDER", "CITY", "AGENCY", "STATE"] as const).map((kind) => <List key={kind} kind={kind} items={items.filter((i) => i.kind === kind)} states={states} />)}
        </div>
        <div className="min-w-0 space-y-6">
          <Card title="Rounds">
            <p className="mb-3 text-sm text-ink-700">Each kind has its own rounds. Name who interviews, or nobody can be booked.</p>
            <ul className="space-y-2 text-sm">{kinds.map((k, i) => <li key={k}>{roles[i] ? <Link href={`/console/candidates/roles/${roles[i]}`} className="font-semibold text-brand-700 hover:underline">{MANDATE_KINDS[k]}</Link> : `${MANDATE_KINDS[k]}: its role was deleted`}</li>)}</ul>
          </Card>
          <Card title="Needed before round 1">
            <ActionForm action={keepRequired}>
              <p className="mb-3 text-sm text-ink-700">Name, phone and email are always needed.</p>
              <div className="grid gap-x-6 sm:grid-cols-2">
                {(Object.keys(MAY_REQUIRE) as MayRequire[]).map((k) => <label key={k} className="flex items-start gap-3 py-2 text-sm"><input type="checkbox" name={`need ${k}`} value="yes" defaultChecked={need.includes(k)} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />{MAY_REQUIRE[k]}</label>)}
              </div>
              <div className="mt-3"><Submit>Save</Submit></div>
            </ActionForm>
          </Card>
          <Card title="Days a stage may take">
            {u.role === "SUPER_ADMIN" ? (
              <ActionForm action={keepStageDays}>
                <p className="mb-3 text-sm text-ink-700">Working days. After them the person shows as late. A round with its own number of days keeps that.</p>
                <div className="grid grid-cols-2 items-end gap-3">{WAITS.map((w) => <Field key={w} label={DAYS[w]}><input name={w} type="number" inputMode="numeric" min={1} max={60} required className="input" defaultValue={days[w]} /></Field>)}</div>
                <div className="mt-4"><Submit>Save days</Submit></div>
              </ActionForm>
            ) : <p className="text-sm text-ink-700">{WAITS.map((w) => `${DAYS[w]}: ${days[w]}`).join(". ")}. A Company Admin can change them.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}

function List({ kind, items, states }: { kind: ListKind; items: FieldListItem[]; states: FieldListItem[] }) {
  return (
    <Card title={`${TITLE[kind]} (${items.filter((i) => !i.off).length})`} pad={false}>
      <div className="border-b border-ink-100 p-5">
        <ActionForm action={keepItem}>
          <input type="hidden" name="kind" value={kind} />
          <div className="flex flex-wrap items-end gap-3">
            {kind === "CITY" && <div className="w-full sm:w-48"><Field label="State"><select name="parentId" className="input" required defaultValue=""><option value="">Choose</option>{states.filter((s) => !s.off).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field></div>}
            <div className="min-w-0 flex-1 basis-40"><Field label={`New ${LISTS[kind]}`}><input name="name" className="input" required maxLength={80} autoComplete="off" /></Field></div>
            <Submit className="btn-outline">Add</Submit>
          </div>
        </ActionForm>
      </div>
      {items.length === 0 ? <p className="px-5 py-4 text-sm text-ink-500">None yet.</p> : (
        <ul className="relative max-h-80 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label={TITLE[kind]}>
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 py-2.5 text-sm">
              <details className="min-w-0 flex-1 basis-48 py-1">
                <summary className="cursor-pointer break-words">{i.name}{i.parentId && <span className="text-ink-500">, {states.find((s) => s.id === i.parentId)?.name}</span>} {i.off && <Badge>Off the list</Badge>}</summary>
                <ActionForm action={keepItem} className="mt-2">
                  <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={i.id} /><input type="hidden" name="parentId" value={i.parentId ?? ""} />
                  <div className="flex gap-2"><input name="name" aria-label={`New name for ${i.name}`} className="input min-w-0 flex-1" required maxLength={80} defaultValue={i.name} autoComplete="off" /><Submit className="btn-outline btn-sm">Rename</Submit></div>
                </ActionForm>
              </details>
              <ActionButton action={takeOffItem.bind(null, i.id, !i.off)} className="btn-ghost btn-sm">{i.off ? "Put back" : "Take off"}<span className="sr-only"> {i.name}</span></ActionButton>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
