import Link from "next/link";
import { prisma } from "@/lib/db";
import { listPeople, PAGE } from "@/lib/people/access";
import { COLUMN, FIELD_LABEL, KINDS, showDay, STATUS_LABEL, toDay, TYPE_LABEL } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { Badge, Card, Empty, Facts, PageHeader, Pager, pageOf, peopleTone, Search } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "My team" };

/** Everyone who reports to the viewer, directly or not: their work details today, and nothing to change. */
export default async function MyTeam({ searchParams: s }: { searchParams: { q?: string; page?: string } }) {
  const { viewer } = await requireEmployee();
  const [q, page] = [typeof s.q === "string" ? s.q.slice(0, 120) : "", pageOf(s.page)];
  const [{ rows, total }, items] = await Promise.all([
    listPeople(viewer, { asOf: viewer.today, q, status: "current", page, team: true }),
    prisma.orgItem.findMany({ select: { id: true, name: true } }),
  ]);
  const name = new Map(items.map((i) => [i.id, i.name]));
  return (
    <>
      <PageHeader title="My team" subtitle="Everyone who reports to you, directly or through someone else." />
      {viewer.reports.length === 0 ? <Empty title="Nobody reports to you" body="People appear here from the day they do." /> : (
        <>
          <Search q={q} placeholder="Name, number or email" />
          {rows.length === 0 ? <Empty title="Nobody matches" action={<Link href="/my/team" className="btn-outline">Show everyone</Link>} /> : (
            <Card pad={false}>
              <ul className="divide-y divide-ink-100">
                {rows.map((p) => (
                  <li key={p.id}>
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-400">
                        <span className="min-w-0 flex-1 basis-56"><span className="block break-words font-semibold">{p.name}</span><span className="text-ink-500">{[name.get(p.designationId ?? ""), name.get(p.departmentId ?? ""), name.get(p.locationId ?? "")].filter(Boolean).join(" · ")}</span></span>
                        <span className="text-ink-500">Reports to {p.managerId === viewer.employeeId ? "you" : p.managerName}</span>
                        <Badge tone={peopleTone(p.status)}>{STATUS_LABEL[p.status]}</Badge>
                      </summary>
                      <div className="px-5 pb-5 pt-1">
                        <Facts rows={[["Number", p.number], ["Work email", p.workEmail], ["Joined", showDay(toDay(p.joinedOn))], [FIELD_LABEL.EMPLOYMENT_TYPE, p.employmentType && TYPE_LABEL[p.employmentType]], ...KINDS.map((k): [string, string | undefined] => [FIELD_LABEL[k], name.get(p[COLUMN[k]] ?? "")])]} />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Pager page={page} total={total} size={PAGE} link={(n) => `?${new URLSearchParams({ ...(q && { q }), page: String(n) })}`} />
        </>
      )}
    </>
  );
}
