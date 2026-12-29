import Link from "next/link";
import { listExits, type ExitQuery } from "@/lib/exit/exits";
import { probationsDue } from "@/lib/exit/probation";
import { EXIT_KINDS, VIEWS } from "@/lib/exit/words";
import { PAGE, type Viewer } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { Badge, Card, cx, Empty, PageHeader, Pager, pageOf, Search, Tabs } from "@/components/ui";
import { ExitState } from "./ExitState";
import Numbers, { type NumbersQuery } from "./Numbers";

export const dynamic = "force-dynamic";

const HERE = "/console/exits";
type Tab = ExitQuery["show"] | "probation" | "numbers";
const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Employees page
const ROW = "block px-1 py-2.5 md:table-row md:p-0";

export default async function Exits({ searchParams: s }: { searchParams: NumbersQuery & { tab?: string; q?: string } }) {
  const { viewer } = await requirePeople();
  const show = s.tab === "left" || s.tab === "none" ? s.tab : "open";
  const tab: Tab = s.tab === "probation" || s.tab === "numbers" ? s.tab : show;
  const [q, page] = [typeof s.q === "string" ? s.q.slice(0, 120) : "", pageOf(s.page)];
  const [list, due] = await Promise.all([listExits(viewer, { q, show, page }), probationsDue(viewer)]);
  // While searching, the counts are of what matches.
  const label: Record<Tab, string> = { open: `Leaving (${list.counts.open})`, probation: `Probation (${due.length})`, left: "Left", none: `No exit started (${list.counts.none})`, numbers: "Numbers" };
  return (
    <>
      <PageHeader title="Exits" subtitle="Who is leaving, what is still open, and whose probation ends soon." actions={viewer.scope === "all" && <Link href={`${HERE}/setup`} className="btn-outline">Probation, notice and checklist</Link>} />
      <Tabs items={(Object.keys(label) as Tab[]).map((k) => ({ href: k === "open" ? HERE : `${HERE}?tab=${k}`, label: label[k] }))} active={label[tab]} />
      {tab === "numbers" ? <Numbers viewer={viewer} s={s} /> : tab === "probation" ? <Probations due={due} viewer={viewer} /> : (
        <>
          <Search q={q} placeholder="Name or number" tab={tab === "open" ? undefined : tab} />
          {tab === "none" && list.total > 0 && <p className="mb-4 max-w-2xl text-sm text-ink-500">These people have a last day that came with an import or from before exits. Start an exit to get the checklist, letters and wages date.</p>}
          {list.rows.length === 0 ? <Empty title={q ? "Nobody matches" : { open: "Nobody is leaving", left: "Nobody has left yet", none: "Every last day has its exit" }[show]} body={q ? "Try another name." : show === "open" ? "A resignation appears here at once. To start an exit yourself, open the person’s record." : undefined} /> : (
            <Card pad={false}>
              <table className="table block md:table">
                <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th><th scope="col">Last day</th><th scope="col">How</th><th scope="col">Open</th><th scope="col">State</th></tr></thead>
                <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
                  {list.rows.map((r) => (
                    <tr key={r.id ?? r.employeeId} className={ROW}>
                      <td className={CELL}><Link href={r.id ? `${HERE}/${r.id}` : `/console/employees/${r.employeeId}`} className="break-words font-semibold hover:underline">{r.name}</Link><div className="break-words text-xs text-ink-500">{[r.number, r.department, r.location].filter(Boolean).join(" · ")}</div></td>
                      <td className={CELL}>{r.lastDay && r.state !== "ASKED" ? showDay(r.lastDay) : r.asked ? `Asked for ${showDay(r.asked)}` : r.lastDay ? showDay(r.lastDay) : "Not set"}</td>
                      <td className={cx(CELL, "break-words")}>{r.kind ? EXIT_KINDS[r.kind] : "Not recorded"}</td>
                      <td className={CELL}>
                        <span className="flex flex-wrap gap-x-3 gap-y-1">
                          {r.tasks > 0 && <span>{r.tasks === 1 ? "1 task" : `${r.tasks} tasks`}{r.late > 0 && <span className="font-semibold text-rose-700">, {r.late} late</span>}</span>}
                          {r.reports > 0 && <span>{r.reports === 1 ? "1 person reports to them" : `${r.reports} people report to them`}</span>}
                          {r.id && !r.tasks && !r.reports && <span className="text-ink-500">Nothing</span>}
                          {r.id && r.state === "CONFIRMED" && !r.released && show === "left" && <span className="text-ink-500">Letters not released</span>}
                        </span>
                      </td>
                      <td className={CELL}>{r.id ? <ExitState state={r.state} passed={show === "left"} /> : <Link href={`/console/employees/${r.employeeId}?do=exit`} className="btn-outline btn-sm">Start an exit<span className="sr-only"> for {r.name}</span></Link>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          <Pager page={page} total={list.total} size={PAGE} link={(n) => `${HERE}?${new URLSearchParams({ tab, ...(q && { q }), page: String(n) })}`} />
        </>
      )}
    </>
  );
}

function Probations({ due, viewer }: { due: Awaited<ReturnType<typeof probationsDue>>; viewer: Viewer }) {
  if (!due.length) return <Empty title="No probation ends in the next 30 days" body={viewer.scope === "all" ? "Probation starts by itself for people who join, once it is switched on in setup." : "People appear here 30 days before their probation ends."} />;
  return (
    <Card pad={false}>
      <ul className="divide-y divide-ink-100">
        {due.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 text-sm">
            <div className="min-w-0 flex-1 basis-60">
              <p className="break-words"><Link href={`/console/employees/${p.employeeId}`} className="font-semibold hover:underline">{p.name}</Link> <span className="text-ink-500">{p.number}</span></p>
              <p className="text-ink-700">{p.overdue ? "Ended" : "Ends"} {showDay(p.endsOn)}</p>
              <p className="break-words text-ink-500">{p.view ? `${p.viewBy ?? "Their manager"} suggests: ${VIEWS[p.view]}.${p.viewNote ? ` “${p.viewNote}”` : ""}` : p.managerName ? `Waiting for ${p.managerName}’s view.` : "They have no manager to ask."}</p>
            </div>
            {p.overdue && <Badge tone="red">Overdue</Badge>}
            <Link href={`/console/employees/${p.employeeId}?do=probation`} className="btn-outline btn-sm">Decide<span className="sr-only"> on {p.name}</span></Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
