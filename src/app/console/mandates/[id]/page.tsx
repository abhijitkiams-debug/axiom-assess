import Link from "next/link";
import { notFound } from "next/navigation";
import { isHiringAdmin, MANDATE_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { MANDATE_KINDS } from "@/lib/field/lists";
import { MANDATE_STATUS, mandateFor, PRIORITIES, type OneMandate } from "@/lib/field/mandates";
import { peopleIn } from "@/lib/field/people";
import { runsField, worksField, type Reader } from "@/lib/field/reach";
import { STAGE_NAME, stageName, stagesNow } from "@/lib/field/stage";
import { REASONS } from "@/lib/openings/state";
import { companyToday, PAGE } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { withQuery } from "@/components/HomeFilters";
import MandateForm from "@/components/MandateForm";
import { Badge, Card, cx, Empty, Facts, Field, PageHeader, Pager, pageOf, Tabs } from "@/components/ui";
import { endMandate, pauseMandate } from "../../mandate-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mandate" };

const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5";
type Asked = Record<string, string | string[] | undefined>;

/** One mandate: how far its people are, and everyone in it (field-hiring FR-A2, FR-A12). */
export default async function Mandate({ params, searchParams: s }: { params: { id: string }; searchParams: Asked }) {
  const u = await requireAccess("FIELD", "SEE", ...MANDATE_ROLES), today = await companyToday(), m = await mandateFor(u, params.id, today), runs = runsField(u);
  if (!m) notFound();
  const here = `/console/mandates/${m.id}`, details = runs && s.tab === "details";
  return (
    <>
      <PageHeader kicker={<Link href="/console/mandates" className="hover:underline">Mandates</Link>} title={`${m.lender}, ${m.city}`} subtitle={`${m.code}. ${m.places} ${MANDATE_KINDS[m.kind].toLowerCase()}${m.places === 1 ? "" : "s"}, by ${showDay(m.targetOn)}. ${m.filled} filled${m.replaced ? `, ${m.replaced} replaced` : ""}.`}
        actions={<><Badge tone={({ OPEN: "green", HOLD: "amber", FILLED: "brand", CANCELLED: "gray" } as const)[m.status]}>{MANDATE_STATUS[m.status]}</Badge>{m.status === "OPEN" && worksField(u) && <Link href={`${here}/new`} className="btn-primary">Add a person</Link>}</>} />
      {s.saved === "1" && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {m.status === "HOLD" && <p className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900">On hold. Its days stand still, and nobody can be added until HR opens it again.</p>}
      {m.status === "FILLED" && <p className="mb-6 rounded-lg bg-brand-50 px-3 py-2 text-sm text-ink-900">Every place has its first visit{m.closed ? ", and it is closed" : ", so nobody new can be added"}. It opens again if somebody backs out and HR replaces them{runs && !m.closed ? ", or if you ask for more people" : ""}.</p>}
      {m.status === "CANCELLED" && <p className="mb-6 break-words rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900">Cancelled{m.cancelWhy ? `: ${m.cancelWhy}` : "."}</p>}
      {runs && <Tabs items={[{ href: here, label: "People" }, { href: `${here}?tab=details`, label: "Details" }]} active={details ? "Details" : "People"} />}
      {details ? <Details m={m} today={today} hr={isHiringAdmin(u)} /> : <People m={m} s={s} u={u} today={today} here={here} />}
    </>
  );
}

async function People({ m, s, u, today, here }: { m: OneMandate; s: Asked; u: Reader; today: string; here: string }) {
  const stages = await stagesNow(), stage = stages.find((x) => x === s.stage), q = typeof s.q === "string" ? s.q.slice(0, 80) : "", page = pageOf(s.page), all = stages.reduce((n, x) => n + m.stages[x], 0), ready = m.stages.FIRST_VISIT + m.filled;
  const { rows, total } = (await peopleIn(u, m.id, today, { stage, q, page })) ?? { rows: [], total: 0 }, link = (x: Record<string, string | undefined>) => withQuery(here, { stage, q, ...x });
  return (
    <>
      <nav aria-label="Stages" className="card mb-6 grid grid-cols-2 divide-ink-100 overflow-hidden sm:grid-cols-4 lg:grid-flow-col lg:grid-cols-none lg:auto-cols-fr lg:divide-x">
        {[undefined, ...stages].map((x) => (
          <Link key={x ?? "all"} href={link({ stage: x })} aria-current={x === stage ? "page" : undefined} className={cx("px-5 py-4 text-sm hover:bg-ink-50", x === stage && "bg-ink-50 font-semibold")}>
            <span className="block font-display text-2xl font-semibold tabular-nums text-ink-900">{x ? m.stages[x] : all}</span><span className="text-ink-600">{x ? STAGE_NAME[x] : "Everyone"}</span>
          </Link>
        ))}
      </nav>
      {ready > m.places && <p className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900">{ready} accepted for {m.places} {m.places === 1 ? "place" : "places"}.</p>}
      {all > 0 && (
        <form role="search" className="mb-4 flex gap-2">
          {stage && <input type="hidden" name="stage" value={stage} />}
          <input key={q} name="q" type="search" aria-label="Search" defaultValue={q} className="input min-w-0 max-w-md flex-1" placeholder="Name, email or phone" maxLength={80} /><button className="btn-dark">Search</button>
        </form>
      )}
      {rows.length === 0 ? (
        all === 0 ? <Empty title="Nobody yet" body={worksField(u) ? "Add the first person. You can save them half filled." : "People show here once they are added."} action={m.status === "OPEN" && worksField(u) && <Link href={`${here}/new`} className="btn-primary">Add a person</Link>} />
          : <Empty title="Nobody here" body="Try another stage or name." action={<Link href={here} className="btn-outline">Show everyone</Link>} />
      ) : (
        <Card pad={false}>
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Person</th><th scope="col">Phone</th><th scope="col">Stage</th><th scope="col">Since</th><th scope="col">Brought by</th></tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {rows.map((p) => (
                <tr key={p.id} className="block px-1 py-2.5 md:table-row md:p-0">
                  <td className={CELL}><Link href={`${here}/${p.id}`} className="break-words font-semibold hover:underline">{p.name}</Link>{p.email && <div className="break-all text-xs text-ink-500">{p.email}</div>}</td>
                  <td className={cx(CELL, "tabular-nums")}>{p.phone ?? "—"}</td>
                  <td className={CELL}>{p.withdrew ? "Withdrew" : p.stage === "OUT" && p.reason ? `Out: ${REASONS[p.reason]}` : stageName(p.stage, p.round)}</td>
                  <td className={CELL}><span className="mr-2 text-xs text-ink-500 md:hidden">Since</span>{showDay(p.since)}{p.lateBy > 0 && <Badge tone="red" className="ml-2">{p.lateBy} {p.lateBy === 1 ? "day" : "days"} late</Badge>}</td>
                  <td className={cx(CELL, "break-words")}><span className="mr-2 text-xs text-ink-500 md:hidden">Brought by</span>{p.broughtBy ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Pager page={page} total={total} size={PAGE} link={(p) => link({ page: String(p) })} />
    </>
  );
}

function Details({ m, today, hr }: { m: OneMandate; today: string; hr: boolean }) {
  const inside = m.stages.SOURCING + m.stages.ROUND + m.stages.PAPERS + m.stages.OFFER, filled = m.status === "FILLED";
  if (m.closed) return <Card title="Details" className="max-w-2xl"><Facts rows={[["For", MANDATE_KINDS[m.kind]], ["People", m.places], ["Assignee", m.assignee], ["Priority", PRIORITIES[m.priority]], ["Open date", showDay(m.openOn)], ["Target date", showDay(m.targetOn)]]} /></Card>;
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[1fr_360px]">
      <Card title="Details"><MandateForm m={m} today={today} /></Card>
      <div className="space-y-6">
        {hr && <Card title="Rounds"><p className="text-sm text-ink-700">Booking times, scorecards and offers are on <Link href={`/console/openings/${m.openingId}`} className="font-semibold text-brand-700 hover:underline">the job’s own page</Link>.</p></Card>}
        {!filled && <Card title={m.status === "HOLD" ? "On hold" : "Hold"}>
          <p className="mb-4 text-sm text-ink-700">{m.status === "HOLD" ? "Open it again, and its days run on from today." : "Its days stand still, and nobody is added or late, until you open it again."}</p>
          <ActionButton action={pauseMandate.bind(null, m.id, m.status !== "HOLD")} className="btn-outline">{m.status === "HOLD" ? "Open again" : "Put on hold"}</ActionButton>
        </Card>}
        <Card title={filled ? "Close" : "Cancel"}>
          <ActionForm action={endMandate} className="space-y-3">
            <input type="hidden" name="id" value={m.id} />
            {filled ? <p className="text-sm text-ink-700">Every place is filled. Closing it takes it off the list of what is running.</p> : <Field label="Why"><textarea name="why" className="input min-h-20" required maxLength={500} /></Field>}
            {inside > 0 && <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="everyone" value="yes" className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />Turn down whoever is still waiting for an answer</label>}
            {filled ? <Submit className="btn-outline" confirm="Close this mandate?">Close the mandate</Submit> : <Submit className="btn-danger" confirm="Cancel this mandate?">Cancel the mandate</Submit>}
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
