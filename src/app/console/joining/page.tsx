import { Fragment } from "react";
import Link from "@/components/Link";
import { listJoining, type JoiningRow } from "@/lib/offers/joining";
import { PAGE } from "@/lib/people/access";
import { addDays, showDay, type Day } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { Badge, Card, cx, Empty, PageHeader, Pager, pageOf, Tabs } from "@/components/ui";

export const dynamic = "force-dynamic";

const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Employees page
const some = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
const needed = (r: JoiningRow) => [...(r.details ? ["Personal details"] : []), ...some(r.documents, "document", "documents")].join(", ");
const todo = (r: JoiningRow) => [...(r.stale ? ["Terms to choose again"] : []), ...some(r.toCheck, "document to check", "documents to check"), ...some(r.late, "late task", "late tasks")].join(", ") || "Nothing";
const LETTER = { none: ["No letter yet", "amber"], sent: ["Waiting for signature", "brand"], signed: ["Signed", "green"] } as const;

/** Who joins when, and what is in the way (FR-B7). Then who joined, and whose appointment letter isn't signed (FR-B12). */
export default async function JoiningPage({ searchParams: s }: { searchParams: { q?: string; show?: string; page?: string } }) {
  const { viewer } = await requirePeople("JOINING", "SEE");
  const [q, page, show] = [typeof s.q === "string" ? s.q.slice(0, 120) : "", pageOf(s.page), s.show === "letters" ? "letters" as const : "due" as const];
  const { rows, total, counts } = await listJoining(viewer, { q, show, page });
  const link = (x: { show: string; page?: number }) => `/console/joining?${new URLSearchParams({ ...(q && { q }), ...(x.show === "letters" && { show: x.show }), ...(x.page && { page: String(x.page) }) })}`;
  const sunday = addDays(viewer.today, (7 - new Date(viewer.today).getUTCDay()) % 7);
  const group = (d: Day) => (d < viewer.today ? "Joining date passed" : d <= sunday ? "This week" : "Later");
  const tab = { due: `To join ${counts.due}`, letters: `Joined ${counts.letters}` };
  const due = show === "due";
  return (
    <>
      <PageHeader title="Joining" subtitle="Everyone who accepted an offer, until their first day and their appointment letter." actions={viewer.scope === "all" && <Link href="/console/joining/setup" className="btn-outline">Documents and tasks</Link>} />
      <form role="search" className="mb-4 flex gap-2">
        {!due && <input type="hidden" name="show" value="letters" />}
        <input key={q} name="q" type="search" aria-label="Search" defaultValue={q} className="input min-w-0 max-w-md flex-1" placeholder="Name or job title" maxLength={120} />
        <button className="btn-dark">Search</button>
      </form>
      <Tabs items={[{ href: link({ show: "due" }), label: tab.due }, { href: link({ show: "letters" }), label: tab.letters }]} active={tab[show]} />
      {rows.length === 0 ? (
        q ? <Empty title="Nobody matches" body="Try another name." action={<Link href="/console/joining" className="btn-outline">Show everyone</Link>} />
          : due ? <Empty title="Nobody is about to join" body="People appear here when they accept their offer." action={<Link href="/console/offers" className="btn-outline">Open offers</Link>} />
          : <Empty title="Nobody has joined through an offer yet" body="They appear here once you record them as joined." />
      ) : (
        <Card pad={false}>
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th><th scope="col">Where</th><th scope="col">{due ? "Joins" : "Joined"}</th>{due && <th scope="col">Needed from them</th>}<th scope="col">For HR</th>{!due && <th scope="col">Appointment letter</th>}</tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {rows.map((r, i) => (
                <Fragment key={r.id}>
                  {due && (i === 0 || group(rows[i - 1].joinOn) !== group(r.joinOn)) && <tr className="block md:table-row"><th scope="rowgroup" colSpan={5} className="block bg-ink-50 !py-2 text-left text-xs font-semibold text-ink-700 md:table-cell">{group(r.joinOn)}</th></tr>}
                  <tr className="block px-1 py-2.5 md:table-row md:p-0">
                    <td className={CELL}><Link href={`/console/offers/${r.id}`} className="break-words font-semibold hover:underline">{r.name}</Link>{due && r.hold && <Badge tone="red" className="ml-2">On hold</Badge>}{due && r.ready && <Badge tone="green" className="ml-2">Ready to join</Badge>}<div className="break-words text-xs text-ink-500">{r.title}</div></td>
                    {[["Where", r.location], [due ? "Joins" : "Joined", showDay(r.joinOn)], ...(due ? [["Needed from them", needed(r) || "Nothing"]] : []), ["For HR", todo(due ? r : { ...r, stale: false })]].map(([k, v]) => <td key={k} className={CELL}><span className="mr-2 text-xs text-ink-500 md:hidden">{k}</span>{v}</td>)}
                    {!due && <td className={cx(CELL, "max-md:!pt-1.5")}><Badge tone={LETTER[r.letter][1]}>{LETTER[r.letter][0]}</Badge></td>}
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Pager page={page} total={total} size={PAGE} link={(p) => link({ show, page: p })} />
    </>
  );
}
