import { notFound, redirect } from "next/navigation";
import Link from "@/components/Link";
import { isId, isSuperAdmin } from "@/lib/access";
import { prisma } from "@/lib/db";
import { PAGE } from "@/lib/people/access";
import { FIELD_LABEL, showDay } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { staffPapers } from "@/lib/people/paper-list";
import { readsPapers, whoOwes, type Owes } from "@/lib/people/papers";
import { Badge, Card, Empty, Field, PageHeader, Pager, pageOf } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Papers" };

const WHAT = { all: "Anything", missing: "Missing", check: "To check", ending: "Runs out" } as const;
const IS: Record<keyof typeof WHAT, (x: Owes) => boolean> = { all: () => true, missing: (x) => x.missing.length > 0, check: (x) => x.waiting.length > 0, ending: (x) => x.ending.length > 0 };
const KINDS = ["DEPARTMENT", "LOCATION"] as const;

/** Everybody who owes a paper, sent one, or has one that runs out (employee-profile FR-11). */
export default async function StaffPapersDue({ searchParams: s }: { searchParams: { what?: string; page?: string } & Partial<Record<(typeof KINDS)[number], string>> }) {
  const { viewer, user } = await requirePeople("EMPLOYEES", "SEE"), admin = isSuperAdmin(user);
  if (!readsPapers(user)) notFound();
  if (!(await staffPapers()).on) redirect(admin ? "/console/employees/papers/setup" : "/console/employees");
  const what = s.what && Object.hasOwn(WHAT, s.what) ? (s.what as keyof typeof WHAT) : "all", page = pageOf(s.page);
  const chosen = Object.fromEntries(KINDS.flatMap((k) => (isId(s[k]) ? [[k, s[k]]] : []))) as Partial<Record<(typeof KINDS)[number], string>>;
  const [all, items] = await Promise.all([whoOwes(viewer), prisma.orgItem.findMany({ where: { kind: { in: [...KINDS] } }, orderBy: { name: "asc" }, select: { id: true, kind: true, name: true } })]);
  const found = all.filter((x) => IS[what](x) && (!chosen.DEPARTMENT || x.departmentId === chosen.DEPARTMENT) && (!chosen.LOCATION || x.locationId === chosen.LOCATION));
  const name = new Map(items.map((i) => [i.id, i.name]));
  const link = (p: number) => `?${new URLSearchParams({ ...chosen, what, page: String(p) })}`;
  return (
    <>
      <PageHeader title="Papers" subtitle="Who still owes one, what to check, and what runs out within 30 days."
        actions={<><Link href="/console/employees" className="btn-ghost">Employees</Link>{admin && <Link href="/console/employees/papers/setup" className="btn-outline">What we ask for</Link>}</>} />
      {all.length === 0 ? <Empty title="Nobody owes a paper" body="Somebody shows here when a paper is missing, waits to be checked, or runs out." /> : (
        <>
          <form className="card mb-6 grid grid-cols-1 items-end gap-3 p-4 sm:grid-cols-[repeat(3,1fr)_auto]">
            <Field label="What"><select name="what" defaultValue={what} className="input">{Object.entries(WHAT).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field>
            {KINDS.map((k) => <Field key={k} label={FIELD_LABEL[k]}><select name={k} defaultValue={chosen[k] ?? ""} className="input"><option value="">Any</option>{items.filter((i) => i.kind === k).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>)}
            <button className="btn-dark">Show</button>
          </form>
          {found.length === 0 ? <Empty title="Nobody matches" body="Try fewer filters." action={<Link href="/console/employees/papers" className="btn-outline">Clear filters</Link>} /> : (
            <Card title={`${found.length.toLocaleString("en-IN")} ${found.length === 1 ? "person" : "people"}`} pad={false}>
              <ul className="divide-y divide-ink-100">
                {found.slice((page - 1) * PAGE, page * PAGE).map((x) => (
                  <li key={x.id} className="grid gap-x-6 gap-y-1 px-5 py-3 text-sm md:grid-cols-[1fr_2fr]">
                    <span className="min-w-0 break-words"><Link href={`/console/employees/${x.id}#p-documents`} className="font-semibold text-ink-900 hover:underline">{x.name}</Link><span className="block text-ink-500">{[x.number, name.get(x.departmentId ?? ""), name.get(x.locationId ?? "")].filter(Boolean).join(" · ")}</span></span>
                    <span className="min-w-0 space-y-1 break-words text-ink-700">
                      {x.missing.length > 0 && <span className="block">Missing: {x.missing.join("; ")}.{!x.agreed && " They haven’t agreed to send papers yet."}</span>}
                      {x.waiting.length > 0 && <span className="block">To check: {x.waiting.join("; ")}.</span>}
                      {x.ending.map((e) => <span key={e.name} className="flex flex-wrap items-baseline gap-x-2">{e.name}, {e.left < 0 ? "ran out" : "runs out"} {showDay(e.on)} <Badge tone={e.left <= 7 ? "red" : "amber"}>{e.left < 0 ? "Expired" : e.left === 0 ? "Today" : `${e.left} ${e.left === 1 ? "day" : "days"} left`}</Badge></span>)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Pager page={page} total={found.length} size={PAGE} link={link} />
        </>
      )}
    </>
  );
}
