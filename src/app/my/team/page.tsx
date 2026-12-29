import Link from "next/link";
import { prisma } from "@/lib/db";
import { heldBy } from "@/lib/desks/assets";
import { listPeople, PAGE } from "@/lib/people/access";
import { COLUMN, FIELD_LABEL, KINDS, showDay, STATUS_LABEL, toDay, TYPE_LABEL } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { acceptances } from "@/lib/policies/policies";
import { Badge, Card, cx, Empty, Facts, PageHeader, Pager, pageOf, peopleTone, Search } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "My team" };

const MOST = 50; // people named in the list of policies, those with most late first

/** Everyone who reports to the viewer, directly or not: their work details today, and nothing to change. */
export default async function MyTeam({ searchParams: s }: { searchParams: { q?: string; page?: string } }) {
  const { viewer } = await requireEmployee();
  const [q, page] = [typeof s.q === "string" ? s.q.slice(0, 120) : "", pageOf(s.page)];
  const [{ rows, total }, items, policies] = await Promise.all([
    listPeople(viewer, { asOf: viewer.today, q, status: "current", page, team: true }),
    prisma.orgItem.findMany({ select: { id: true, name: true } }),
    viewer.reports.length ? acceptances(viewer) : [],
  ]);
  const team = new Set(viewer.reports), late = (of: typeof policies) => of.filter((r) => r.state === "late").length;
  const missing = [...Map.groupBy(policies.filter((r) => r.state !== "accepted" && team.has(r.employeeId)), (r) => r.employeeId)].sort((a, b) => late(b[1]) - late(a[1])); // HR who also leads a team sees only the team here
  const name = new Map(items.map((i) => [i.id, i.name])), held = await heldBy(rows.map((p) => p.id));
  return (
    <>
      <PageHeader title="My team" subtitle="Everyone who reports to you, directly or through someone else." />
      {viewer.reports.length === 0 ? <Empty title="Nobody reports to you" body="People appear here from the day they do." /> : (
        <>
          {missing.length > 0 && (
            <Card title={`Policies not accepted yet (${missing.length})`} pad={false} className="mb-6">
              <ul className="max-h-80 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="Policies not accepted yet">
                {missing.slice(0, MOST).map(([id, of]) => (
                  <li key={id} className="px-5 py-3 text-sm">
                    <span className="block break-words font-semibold">{of[0].name}</span>
                    {of.map((r) => <span key={r.policyId} className={cx("block break-words", r.state === "late" ? "text-rose-700" : "text-ink-500")}>{r.policy}{r.due && `, ${r.state === "late" ? "was due" : "by"} ${showDay(r.due)}`}</span>)}
                  </li>
                ))}
                {missing.length > MOST && <li className="px-5 py-3 text-sm text-ink-500">And {missing.length - MOST} more people. HR has the whole list.</li>}
              </ul>
            </Card>
          )}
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
                        <Facts rows={[["Number", p.number], ["Work email", p.workEmail], ["Joined", showDay(toDay(p.joinedOn))], [FIELD_LABEL.EMPLOYMENT_TYPE, p.employmentType && TYPE_LABEL[p.employmentType]], ...KINDS.map((k): [string, string | undefined] => [FIELD_LABEL[k], name.get(p[COLUMN[k]] ?? "")]), ["Holds", held.get(p.id)?.map((h) => `${h.kind} ${h.tag}`).join(", ")]]} />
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
