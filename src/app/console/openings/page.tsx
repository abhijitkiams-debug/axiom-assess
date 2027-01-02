import Link from "next/link";
import { HIRING_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { diskUsed, FULL, listOpenings, placesFilled } from "@/lib/openings/openings";
import { openingsOf, startsOpenings } from "@/lib/openings/reach";
import { OPENING_LABEL, OPENING_STATES, OPENING_TONE, type OpeningState } from "@/lib/openings/state";
import { companyToday, PAGE } from "@/lib/people/access";
import { showDay, toDay } from "@/lib/people/fields";
import { Badge, Card, cx, Empty, PageHeader, Pager, pageOf, Tabs } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Openings" };

const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Employees page

export default async function Openings({ searchParams: s }: { searchParams: { q?: string; state?: string; page?: string } }) {
  const u = await requireAccess("OPENINGS", "SEE", ...HIRING_ROLES), starts = startsOpenings(u);
  const state = OPENING_STATES.find((x) => x === s.state) ?? "all";
  const q = typeof s.q === "string" ? s.q.slice(0, 120) : "";
  const page = pageOf(s.page);
  const [{ rows, total, counts }, today, disk] = await Promise.all([listOpenings({ q, state, page, within: openingsOf(u) }), companyToday(), u.role === "STAFF" ? 0 : diskUsed()]);
  const link = (x: { state: OpeningState | "all"; page?: number }) => `/console/openings?${new URLSearchParams({ ...(q && { q }), ...(x.state !== "all" && { state: x.state }), ...(x.page && { page: String(x.page) }) })}`;
  const label = (x: OpeningState) => `${OPENING_LABEL[x]} ${counts[x] ?? 0}`;
  return (
    <>
      <PageHeader title="Openings" subtitle="Jobs people outside can apply for. You decide who moves into the rounds." actions={starts && <><Link href="/console/openings/form" className="btn-ghost">Application form</Link><Link href="/console/openings/new" className="btn-primary">New job</Link></>} />
      {disk >= 0.7 && <p className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900">Storage is {Math.round(disk * 100)}% full. {disk >= FULL ? "Nobody can apply until there is more room." : `At ${FULL * 100}% nobody can apply.`} Add disk space on Railway, then update DATABASE_DISK_GB.</p>}
      <form role="search" className="mb-4 flex gap-2">
        {state !== "all" && <input type="hidden" name="state" value={state} />}
        <input key={q} name="q" type="search" aria-label="Search" defaultValue={q} className="input min-w-0 max-w-md flex-1" placeholder="Job title or location" maxLength={120} />
        <button className="btn-dark">Search</button>
      </form>
      <Tabs items={[{ href: link({ state: "all" }), label: "All" }, ...OPENING_STATES.filter((x) => counts[x] || x === state).map((x) => ({ href: link({ state: x }), label: label(x) }))]} active={state === "all" ? "All" : label(state)} />
      {rows.length === 0 ? (
        q || state !== "all"
          ? <Empty title="No jobs match" body="Try another title, location or state." action={<Link href="/console/openings" className="btn-outline">Show all jobs</Link>} />
          : !starts ? <Empty title="No jobs yet" body="The jobs you have access to show here." /> : <Empty title="No jobs yet" body="Create one and share its address." action={<Link href="/console/openings/new" className="btn-primary">New job</Link>} />
      ) : (
        <Card pad={false}>
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Job</th><th scope="col">Applied</th><th scope="col">Filled</th><th scope="col">Last day</th><th scope="col">Status</th></tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {rows.map((o) => (
                <tr key={o.id} className="block px-1 py-2.5 md:table-row md:p-0">
                  <td className={CELL}><Link href={`/console/openings/${o.id}`} className="break-words font-semibold hover:underline">{o.drive.title}</Link><div className="break-words text-xs text-ink-500">{o.location?.name ?? "No location yet"}</div></td>
                  {[["Applied", o._count.applications], ["Filled", `${placesFilled(o)} of ${o.places}`],["Last day", o.lastDay ? showDay(toDay(o.lastDay)) : "Not set"]].map(([k, v]) => <td key={k} className={cx(CELL, "tabular-nums")}><span className="mr-2 text-xs text-ink-500 md:hidden">{k}</span>{v}</td>)}
                  <td className={cx(CELL, "max-md:!pt-1.5")}><Badge tone={OPENING_TONE[o.state as OpeningState]}>{OPENING_LABEL[o.state as OpeningState]}</Badge>{o.state === "OPEN" && o.lastDay && toDay(o.lastDay) < today && <span className="ml-2 text-xs font-semibold text-ink-700">Last day passed</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Pager page={page} total={total} size={PAGE} link={(p) => link({ state, page: p })} />
    </>
  );
}
