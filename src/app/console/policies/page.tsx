import Link from "@/components/Link";
import { showDay } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { acceptances, mayPublish, policyList } from "@/lib/policies/policies";
import { Badge, Card, cx, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Policies" };

const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Employees page

export default async function Policies({ searchParams: s }: { searchParams: { saved?: string } }) {
  const { viewer } = await requirePeople("LETTERS", "SEE");
  const [list, rows] = await Promise.all([policyList(viewer), acceptances(viewer)]);
  const of = Map.groupBy(rows, (r) => r.policyId), writes = mayPublish(viewer);
  return (
    <>
      <PageHeader title="Policies" subtitle={writes ? "What everyone should know, and who has accepted it." : "Who has accepted what, among the people you look after."} actions={<>{rows.length > 0 && <Link href="/api/export/policies" className="btn-ghost">Download</Link>}{writes && list.length > 0 && <Link href="/console/policies/new" className="btn-primary">New policy</Link>}</>} />
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {list.length === 0 ? <Empty title="No policies yet" body={writes ? "Write the first one, or upload it as a PDF. Nobody sees it until you publish it." : "They appear here once they are published."} action={writes && <Link href="/console/policies/new" className="btn-primary">New policy</Link>} /> : (
        <Card pad={false}>
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Policy</th><th scope="col">Version</th><th scope="col">Accepted</th><th scope="col">Late</th><th scope="col">State</th></tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {list.map((p) => {
                const mine = of.get(p.id) ?? [], late = mine.filter((r) => r.state === "late").length;
                return (
                  <tr key={p.id} className="block px-1 py-2.5 md:table-row md:p-0">
                    <td className={CELL}><Link href={`/console/policies/${p.id}`} className="break-words font-semibold hover:underline">{p.name}</Link><div className="break-words text-xs text-ink-500">{p.group?.name ?? "Everyone"}</div></td>
                    <td className={CELL}>{p.now ? `${p.now.number}, from ${showDay(p.now.startsOn)}` : "Not published"}</td>
                    <td className={cx(CELL, "tabular-nums")}>{mine.length ? <><span className="md:hidden">Accepted: </span>{mine.filter((r) => r.state === "accepted").length} of {mine.length}</> : p.now && !p.now.mustAccept ? "To read only" : <span className="max-md:hidden">—</span>}</td>
                    <td className={cx(CELL, "tabular-nums")}>{late > 0 ? <span className="font-semibold text-rose-700"><span className="md:hidden">Late: </span>{late}</span> : <span className="max-md:hidden">0</span>}</td>
                    <td className={CELL}>
                      <span className="flex flex-wrap gap-1">
                        {p.retired && <Badge>Retired</Badge>}
                        {p.draft && <Badge tone="brand">Draft</Badge>}
                        {!p.retired && p.now && <Badge tone={p.now.startsOn > viewer.today ? "gray" : "green"}>{p.now.startsOn > viewer.today ? "Starts later" : "Published"}</Badge>}
                        {!p.retired && p.now?.reviewOn && p.now.reviewOn <= viewer.today && <Badge tone="amber">Look at it again</Badge>}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
