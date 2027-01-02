import Link from "@/components/Link";
import { isHiringAdmin, isId } from "@/lib/access";
import { prisma } from "@/lib/db";
import { listPeople, PAGE, type StatusFilter } from "@/lib/people/access";
import { requirePeople, shapes } from "@/lib/people/guard";
import { staffPapers } from "@/lib/people/paper-list";
import { readsPapers } from "@/lib/people/papers";
import { FIELD_LABEL, isDay, showDay, STATUS_LABEL, toDay } from "@/lib/people/fields";
import { Badge, Card, cx, Empty, Field, PageHeader, Pager, pageOf, peopleTone } from "@/components/ui";

export const dynamic = "force-dynamic";

const FILTERS = ["LEGAL_ENTITY", "LOCATION", "DEPARTMENT"] as const;
const STATUSES: [StatusFilter, string][] = [["current", "Everyone but leavers"], ...(Object.entries(STATUS_LABEL) as [StatusFilter, string][]), ["all", "Everyone"]];
/** A table cell; on a phone, one tight line of the person's block. */
const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5";

type Query = { q?: string; on?: string; status?: string; page?: string; moved?: string } & Partial<Record<(typeof FILTERS)[number], string>>;

export default async function Employees({ searchParams: s }: { searchParams: Query }) {
  const { viewer, admin, user } = await requirePeople("EMPLOYEES", "SEE");
  const asOf = isDay(s.on) ? s.on : viewer.today;
  const page = pageOf(s.page);
  const status = STATUSES.find(([v]) => v === s.status)?.[0] ?? "current";
  const q = typeof s.q === "string" ? s.q.slice(0, 120) : "";
  const chosen = Object.fromEntries(FILTERS.flatMap((k) => (isId(s[k]) ? [[k, s[k]]] : []))) as Partial<Record<(typeof FILTERS)[number], string>>;
  const [{ on: papers }, { rows, total }, items] = await Promise.all([
    staffPapers(),
    listPeople(viewer, { asOf, q, status, page, ...chosen }),
    prisma.orgItem.findMany({ orderBy: { name: "asc" }, select: { id: true, kind: true, name: true } }),
  ]);
  const name = new Map(items.map((i) => [i.id, i.name]));
  const of = (id: string | null) => (id ? name.get(id) : null) ?? "—";
  const filtered = !!q || status !== "current" || asOf !== viewer.today || Object.keys(chosen).length > 0;
  const link = (p: number) => `?${new URLSearchParams({ ...chosen, ...(q && { q }), ...(status !== "current" && { status }), ...(asOf !== viewer.today && { on: asOf }), page: String(p) })}`;
  const count = `${total.toLocaleString("en-IN")} ${total === 1 ? "person" : "people"}`;
  return (
    <>
      <PageHeader
        title="Employees"
        subtitle={`${count}${filtered ? " found" : ""}${asOf !== viewer.today ? `, as of ${showDay(asOf)}` : ""}${viewer.scope === "all" ? "." : ", in the places you look after."}`}
        actions={<>{admin && total > 0 && <a href="/api/export/employees" className="btn-ghost">Export everyone</a>}{viewer.scope === "all" && <Link href="/console/employees/import" className="btn-outline">Import</Link>}{shapes(user, viewer) && <Link href="/console/structure" className="btn-outline">Structure</Link>}{isHiringAdmin(user) && total > 0 && <Link href="/console/employees/sign-ins" className="btn-outline">Sign-ins</Link>}{readsPapers(user) && (papers || admin) && <Link href={papers ? "/console/employees/papers" : "/console/employees/papers/setup"} className="btn-outline">Papers</Link>}<Link href="/console/employees/new" className="btn-primary">Add a person</Link></>}
      />
      {s.moved && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved. They are now outside the places you look after.</p>}
      <form className="card mb-6 grid grid-cols-2 items-end gap-3 p-4 xl:grid-cols-[1.6fr_repeat(5,1fr)_auto] max-xl:[&>*:first-child]:col-span-2">
        <Field label="Search"><input name="q" type="search" defaultValue={q} className="input" placeholder="Name, number or email" maxLength={120} /></Field>
        {FILTERS.map((k) => (
          <Field key={k} label={FIELD_LABEL[k]}>
            <select name={k} defaultValue={chosen[k] ?? ""} className="input"><option value="">Any</option>{items.filter((i) => i.kind === k).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
          </Field>
        ))}
        <Field label="Status"><select name="status" defaultValue={status} className="input">{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="As of"><input name="on" type="date" defaultValue={asOf} className="input" /></Field>
        <button className="btn-dark">Show</button>
      </form>
      {rows.length === 0 ? (
        filtered
          ? <Empty title="Nobody matches" body="Try fewer filters, or another date." action={<Link href="/console/employees" className="btn-outline">Clear filters</Link>} />
          : viewer.scope === "all"
            ? <Empty title="No employees yet" body="Move in from a spreadsheet, or add one person." action={<div className="flex flex-wrap justify-center gap-2"><Link href="/console/employees/new" className="btn-outline">Add a person</Link><Link href="/console/employees/import" className="btn-primary">Move in from a spreadsheet</Link></div>} />
            : <Empty title="No employees yet" body="Nobody is in the places you look after." action={<Link href="/console/employees/new" className="btn-primary">Add a person</Link>} />
      ) : (
        <Card pad={false}>
          {/* On a phone each row becomes a short block, so nothing scrolls sideways. */}
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th><th scope="col">Designation</th><th scope="col">Department</th><th scope="col">Location</th><th scope="col">Manager</th><th scope="col">Status</th></tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {rows.map((p) => (
                <tr key={p.id} className="relative block px-1 py-2.5 md:table-row md:p-0">
                  <td className={CELL}>
                    <Link href={`/console/employees/${p.id}${asOf !== viewer.today ? `?on=${asOf}` : ""}`} className="break-words font-semibold hover:underline">{p.name}</Link>
                    <div className="text-xs text-ink-500">{p.number}</div>
                  </td>
                  {[["Designation", of(p.designationId)], ["Department", of(p.departmentId)], ["Location", of(p.locationId)], ["Manager", p.managerName ?? "—"]].map(([label, v]) => [label, v === "—" && p.knownFrom && toDay(p.knownFrom) > asOf ? "Not known here" : v]).map(([label, value]) => (
                    <td key={label} className={value === "—" ? "hidden md:table-cell" : CELL}><span className="mr-2 text-xs text-ink-500 md:hidden">{label}</span>{value}</td>
                  ))}
                  <td className={cx(CELL, "max-md:absolute max-md:right-0 max-md:top-2.5")}><Badge tone={peopleTone(p.status)}>{STATUS_LABEL[p.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Pager page={page} total={total} size={PAGE} link={link} />
    </>
  );
}
