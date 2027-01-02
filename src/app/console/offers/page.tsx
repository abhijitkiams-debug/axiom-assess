import Link from "@/components/Link";
import { listOffers, otherApprovers } from "@/lib/offers/access";
import { OFFER_LABEL, OFFER_STATES, OFFER_TONE, type OfferState } from "@/lib/offers/terms";
import { PAGE } from "@/lib/people/access";
import { showDay, toDay } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { Badge, Card, cx, Empty, PageHeader, Pager, pageOf, Tabs } from "@/components/ui";

export const dynamic = "force-dynamic";

const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Employees page

export default async function Offers({ searchParams: s }: { searchParams: { q?: string; state?: string; page?: string } }) {
  const { viewer } = await requirePeople("OFFERS", "SEE");
  const state = OFFER_STATES.find((x) => x === s.state) ?? "all";
  const q = typeof s.q === "string" ? s.q.slice(0, 120) : "";
  const page = pageOf(s.page);
  const [{ rows, total, counts }, others] = await Promise.all([listOffers(viewer, { q, state, page }), otherApprovers(viewer)]);
  const link = (x: { state: OfferState | "all"; page?: number }) => `/console/offers?${new URLSearchParams({ ...(q && { q }), ...(x.state !== "all" && { state: x.state }), ...(x.page && { page: String(x.page) }) })}`;
  const label = (x: OfferState) => `${OFFER_LABEL[x]} ${counts[x]}`;
  const day = (d: Date | null) => (d ? showDay(toDay(d)) : "—");
  return (
    <>
      <PageHeader
        title="Offers"
        subtitle={viewer.scope === "all" ? "Every offer needs a second person to approve it before the candidate sees it." : "Offers in the places you look after. A second person approves each one before the candidate sees it."}
        actions={<>{viewer.scope === "all" && <Link href="/console/offers/templates" className="btn-outline">Letter templates</Link>}<Link href="/console/offers/new" className="btn-primary">New offer</Link></>}
      />
      {others === 0 && <p className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900">Nobody else can approve offers yet. A second Company Admin can, or an HR user given access to employees.</p>}
      <form role="search" className="mb-4 flex gap-2">
        {state !== "all" && <input type="hidden" name="state" value={state} />}
        <input key={q} name="q" type="search" aria-label="Search" defaultValue={q} className="input min-w-0 max-w-md flex-1" placeholder="Name or job title" maxLength={120} />
        <button className="btn-dark">Search</button>
      </form>
      <Tabs items={[{ href: link({ state: "all" }), label: "All" }, ...OFFER_STATES.filter((x) => counts[x] || x === state).map((x) => ({ href: link({ state: x }), label: label(x) }))]} active={state === "all" ? "All" : label(state)} />
      {rows.length === 0 ? (
        q || state !== "all"
          ? <Empty title="No offers match" body="Try another name or state." action={<Link href="/console/offers" className="btn-outline">Show all offers</Link>} />
          : <Empty title="No offers yet" body="Start from a drive: open its Leaderboard and choose someone selected. Or add someone hired outside a drive." action={<div className="flex flex-wrap justify-center gap-2"><Link href="/console/drives" className="btn-outline">Open drives</Link><Link href="/console/offers/new" className="btn-primary">Add someone</Link></div>} />
      ) : (
        <Card pad={false}>
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th><th scope="col">Where</th><th scope="col">Joins</th><th scope="col">Answer by</th><th scope="col">Status</th></tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {rows.map((o) => (
                <tr key={o.id} className="block px-1 py-2.5 md:table-row md:p-0">
                  <td className={CELL}><Link href={`/console/offers/${o.id}`} className="break-words font-semibold hover:underline">{o.name}</Link><div className="break-words text-xs text-ink-500">{o.title || "No job title yet"}</div></td>
                  {[["Where", `${o.location}, ${o.entity}`], ["Joins", day(o.joinOn)], ["Answer by", day(o.answerBy)]].map(([k, v]) => <td key={k} className={CELL}><span className="mr-2 text-xs text-ink-500 md:hidden">{k}</span>{v}</td>)}
                  <td className={cx(CELL, "max-md:!pt-1.5")}><Badge tone={OFFER_TONE[o.state]}>{OFFER_LABEL[o.state]}</Badge>{o.state === "WAITING" && !o.mine && <span className="ml-2 text-xs font-semibold text-ink-700">You can approve it</span>}</td>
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
