import Link from "next/link";
import { isHiringAdmin, MANDATE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { fieldLists, MANDATE_KINDS } from "@/lib/field/lists";
import { assignees, codeOf, listMandates, MANDATE_STATUS, mandateFilter, type MandateFilter, type MandateRow } from "@/lib/field/mandates";
import { paperSetup } from "@/lib/field/paper-list";
import { reachOf } from "@/lib/field/reach";
import { latePeople, STAGE_NAME, STAGES, stageName } from "@/lib/field/stage";
import { companyToday, PAGE } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { ActionForm, Submit } from "@/components/forms";
import { withQuery } from "@/components/HomeFilters";
import { OpenRows } from "@/components/HomeRows";
import { AssigneeOptions } from "@/components/MandateForm";
import TickAll from "@/components/TickAll";
import { Badge, Card, cx, Empty, Field, PageHeader, Pager } from "@/components/ui";
import { giveMandates } from "../mandate-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mandates" };

const HERE = "/console/mandates", FEW = 10;
const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Employees page
const n = (x: number, one: string, many = `${one}s`) => `${x.toLocaleString("en-IN")} ${x === 1 ? one : many}`;
/** The filters as they stand in the address; the usual ones aren't written. */
const query = (f: MandateFilter) => ({ q: f.q, status: f.status === "OPEN" ? "" : f.status, lender: f.lender, state: f.state, assignee: f.assignee, kind: f.kind, late: f.late ? "1" : "" });

/** Every mandate the reader has, and first who in them has waited too long (field-hiring FR-A2, FR-A4). A recruiter's first page. */
export default async function Mandates({ searchParams: s }: { searchParams: Record<string, string | string[] | undefined> }) {
  const u = await requireRole(...MANDATE_ROLES), reach = await reachOf(u), hr = isHiringAdmin(u);
  if (!reach) return (
    <>
      <PageHeader title="Mandates" />
      <Empty title="Field hiring is switched off" body={u.role === "SUPER_ADMIN" ? "Switch it on in Settings to open mandates and give them to recruiters." : "A Company Admin switches it on in Settings."} action={u.role === "SUPER_ADMIN" && <Link href="/console/settings" className="btn-outline">Settings</Link>} />
    </>
  );
  const today = await companyToday(), f = mandateFilter(s), q = query(f), asked = Object.values(q).some(Boolean);
  const [list, late, items, people, papers] = await Promise.all([listMandates(u, f, today), latePeople(reach, today), fieldLists(), hr ? assignees() : [], paperSetup()]);
  const { rows, total } = list ?? { rows: [], total: 0 }, shown = s.people === "all" ? late : late.slice(0, FEW);
  const table = <Table rows={rows} hr={hr} />;
  return (
    <>
      <PageHeader title="Mandates" subtitle={hr ? "What lenders need, city by city, and how far each one is." : "The ones given to you. Add people, and take them through the rounds."}
        actions={<><Link href={`${HERE}/figures`} className="btn-ghost">Figures</Link><Link href={`${HERE}/backed-out`} className="btn-ghost">Backed out</Link><Link href={`${HERE}/exceptions`} className="btn-ghost">Exceptions</Link>{papers.on && <Link href={`${HERE}/papers`} className="btn-ghost">Papers</Link>}{hr && <><Link href={`${HERE}/setup`} className="btn-ghost">Setup</Link><Link href={`${HERE}/import`} className="btn-outline">Import</Link><Link href={`${HERE}/new`} className="btn-primary">New mandate</Link></>}</>} />
      {late.length > 0 && (
        <Card title={`${n(late.length, "person", "people")} past a stage’s time`} className="mb-6" pad={false}>
          <OpenRows rows={shown.map((p) => ({ id: p.id, what: p.name, detail: `${codeOf(p.number)}, ${stageName(p.stage, p.round)}`, who: hr ? p.assignee ?? "HR" : null, since: p.since, word: "Since", late: true, lateBy: p.lateBy, href: `${HERE}/${p.mandateId}/${p.id}` }))} />
          {shown.length < late.length && <p className="border-t border-ink-100 px-5 py-3 text-sm"><Link href={withQuery(HERE, { ...q, people: "all" })} className="font-semibold text-brand-700 hover:underline">Show all {late.length.toLocaleString("en-IN")}</Link></p>}
        </Card>
      )}
      <form role="search" className="mb-6 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Search"><input key={f.q} name="q" type="search" className="input" defaultValue={f.q} placeholder="City, lender or M-00012" maxLength={80} /></Field>
        <Pick name="status" label="Status" now={f.status} all="all" of={Object.entries(MANDATE_STATUS)} />
        {/* The whole list names lenders a recruiter has nothing to do with: they search. */}
        {hr && <Pick name="lender" label="Lender" now={f.lender} of={items.filter((i) => i.kind === "LENDER").map((i) => [i.id, i.name])} />}
        <Pick name="state" label="State" now={f.state} of={items.filter((i) => i.kind === "STATE").map((i) => [i.id, i.name])} />
        <Pick name="kind" label="For" now={f.kind} of={Object.entries(MANDATE_KINDS)} />
        {hr && <Pick name="assignee" label="Assignee" now={f.assignee} of={[["none", "Nobody"], ...people.map((p): [string, string] => [p.id, p.name])]} />}
        <label className="flex items-center gap-2 py-2.5 text-sm"><input key={String(f.late)} type="checkbox" name="late" value="1" defaultChecked={f.late} className="h-4 w-4 accent-brand-600" /> Past the target date</label>
        <span className="flex gap-2"><button className="btn-dark">Show</button>{asked && <Link href={HERE} className="btn-ghost">Clear</Link>}</span>
      </form>
      {rows.length === 0 ? (
        asked ? <Empty title="No mandates match" body="Try fewer filters." action={<Link href={HERE} className="btn-outline">Show open mandates</Link>} />
          : hr ? <Empty title="No open mandates" body="Open one, or bring in the sheet you have." action={<Link href={`${HERE}/new`} className="btn-primary">New mandate</Link>} />
            : <Empty title="No mandates yet" body="They show here as soon as HR gives you one." />
      ) : hr ? (
        <ActionForm action={giveMandates}>
          {table}
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-64"><Field label="Give the ticked ones to"><select name="to" className="input" required defaultValue=""><option value="">Choose</option><AssigneeOptions people={people} /><option value="none">Nobody</option></select></Field></div>
            <Submit className="btn-outline">Give</Submit>
            <TickAll name="mandate">All on this page</TickAll>
          </div>
        </ActionForm>
      ) : table}
      <Pager page={f.page} total={total} size={PAGE} link={(page) => withQuery(HERE, { ...q, page: String(page) })} />
    </>
  );
}

const Pick = ({ name, label, now, of, all = "" }: { name: string; label: string; now: string; of: [string, string][]; all?: string }) => (
  <Field label={label}><select key={now} name={name} className="input" defaultValue={now}><option value={all}>All</option>{of.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
);

const Table = ({ rows, hr }: { rows: MandateRow[]; hr: boolean }) => (
  <Card pad={false}>
    <table className="table block md:table">
      <thead className="sr-only md:not-sr-only md:table-header-group"><tr>{hr && <th scope="col"><span className="sr-only">Choose</span></th>}<th scope="col">Mandate</th><th scope="col">Filled</th><th scope="col">In each stage</th><th scope="col">Target</th>{hr && <th scope="col">Assignee</th>}<th scope="col">Status</th></tr></thead>
      <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
        {rows.map((m) => {
          const busy = STAGES.filter((x) => x !== "DONE" && x !== "OUT" && m.stages[x] > 0), late = m.status === "OPEN" && m.toTarget < 0;
          return (
            <tr key={m.id} className="relative block px-1 py-2.5 max-md:pr-12 md:table-row md:p-0">
              {hr && <td className="max-md:absolute max-md:right-1 max-md:top-2 max-md:!border-0 max-md:!p-3 md:w-10">{!m.closed && <input type="checkbox" name="mandate" value={m.id} aria-label={`Choose ${m.code}`} className="h-4 w-4 accent-brand-600" />}</td>}
              <td className={CELL}><Link href={`${HERE}/${m.id}`} className="break-words font-semibold hover:underline">{m.lender}, {m.city}</Link><div className="break-words text-xs text-ink-500">{m.code} · {MANDATE_KINDS[m.kind]} · {m.state}</div></td>
              <td className={cx(CELL, "tabular-nums")}><span className="mr-2 text-xs text-ink-500 md:hidden">Filled</span>{m.filled} of {m.places}{m.replaced > 0 && <div className="text-xs text-ink-500">{m.replaced} replaced</div>}</td>
              <td className={CELL}>{busy.length ? busy.map((x) => `${STAGE_NAME[x]} ${m.stages[x]}`).join(", ") : <span className="text-ink-500">Nobody yet</span>}</td>
              <td className={CELL}><span className={cx(late && "font-semibold text-rose-700")}>{showDay(m.targetOn)}</span>{m.status !== "CANCELLED" && m.status !== "FILLED" && <div className="text-xs text-ink-500">{m.toTarget < 0 ? `${n(-m.toTarget, "day")} past` : m.toTarget === 0 ? "Today" : `${n(m.toTarget, "day")} left`}, open {n(m.daysOpen, "day")}</div>}</td>
              {hr && <td className={cx(CELL, "break-words")}><span className="mr-2 text-xs text-ink-500 md:hidden">Assignee</span>{m.assignee ?? <span className="text-ink-500">Nobody</span>}</td>}
              <td className={cx(CELL, "max-md:!pt-1.5")}><span className="flex flex-wrap gap-1.5"><Badge tone={({ OPEN: "green", HOLD: "amber", FILLED: "brand", CANCELLED: "gray" } as const)[m.status]}>{MANDATE_STATUS[m.status]}</Badge>{m.priority === "HIGH" && <Badge tone="amber">High priority</Badge>}</span></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </Card>
);
