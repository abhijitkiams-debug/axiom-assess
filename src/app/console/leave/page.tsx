import Link from "@/components/Link";
import { Part } from "@/components/ReadOnly";
import { isHiringAdmin, manages } from "@/lib/access";
import { prisma } from "@/lib/db";
import { yearEnd } from "@/lib/leave/entries";
import { needMore, waitingFor } from "@/lib/leave/requests";
import { dayCount, showDays, showSpan, STATE_LABEL, STATE_TONE, type State } from "@/lib/leave/show";
import { balancesList, leaveList } from "@/lib/leave/views";
import { PAGE, type Viewer } from "@/lib/people/access";
import { addDays, isDay, showDay } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { ActionForm, Submit } from "@/components/forms";
import LeaveApprovals from "@/components/LeaveApprovals";
import { Badge, Card, cx, Empty, Field, PageHeader, Pager, pageOf, Search, Tabs } from "@/components/ui";
import { confirmYearEnd } from "../leave-actions";

export const dynamic = "force-dynamic";

const HERE = "/console/leave";
const TABS = { waiting: "Waiting", requests: "All leave", balances: "Balances", year: "Year end" } as const;
type Tab = keyof typeof TABS;
type Query = Partial<Record<"tab" | "q" | "from" | "to" | "state" | "on" | "page", string>>;
const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Employees page
const ROW = "block px-1 py-2.5 md:table-row md:p-0";
const text = (x: unknown) => (typeof x === "string" ? x.slice(0, 120) : "");
const download = (what: string, from: string, to: string) => `/api/export/leave?${new URLSearchParams({ what, from, to })}`;

export default async function LeavePage({ searchParams: s }: { searchParams: Query }) {
  const { viewer, user } = await requirePeople("TIME", "SEE");
  const tabs = Object.entries(TABS).filter(([k]) => k !== "year" || manages(user, "TIME")); // nothing but a form
  const tab = (tabs.find(([k]) => k === s.tab)?.[0] ?? "waiting") as Tab;
  return (
    <>
      <PageHeader title="Leave" subtitle="Who is away, who has asked, and what everyone has left." actions={viewer.scope === "all" && <><Link href={`${HERE}/opening`} className="btn-outline">Opening balances</Link><Link href={`${HERE}/setup`} className="btn-outline">Policies and holidays</Link></>} />
      <Tabs items={tabs.map(([k, label]) => ({ href: k === "waiting" ? HERE : `${HERE}?tab=${k}`, label }))} active={TABS[tab]} />
      {tab === "waiting" ? <Part edits={isHiringAdmin(user)}><WaitingTab viewer={viewer} /></Part> : tab === "requests" ? <RequestsTab viewer={viewer} s={s} /> : tab === "balances" ? <BalancesTab viewer={viewer} s={s} /> : <YearTab viewer={viewer} s={s} />}
    </>
  );
}

async function WaitingTab({ viewer }: { viewer: Viewer }) {
  const [rows, lacking] = await Promise.all([waitingFor(viewer, true), needMore(viewer)]);
  return (
    <>
      {lacking.length > 0 && (
        <Card title="Leave that now covers too few days" className="mb-6" pad={false}>
          <p className="px-5 pt-4 text-sm text-ink-500">A holiday or work pattern changed after these were asked, so some days inside them are working days now. Nothing was taken. Record the missing days, or cancel the leave.</p>
          <ul className="mt-2 divide-y divide-ink-100">
            {lacking.map((r) => <li key={r.id} className="px-5 py-3 text-sm"><Link href={`${HERE}/${r.employeeId}`} className="break-words font-semibold hover:underline">{r.name}</Link>, {showDay(r.fromDay)} to {showDay(r.toDay)}: {dayCount(r.days)} missing</li>)}
          </ul>
        </Card>
      )}
      <LeaveApprovals rows={rows} />
    </>
  );
}

async function RequestsTab({ viewer, s }: { viewer: Viewer; s: Query }) {
  const year = viewer.today.slice(0, 4);
  const [q, page, from, to] = [text(s.q), pageOf(s.page), isDay(s.from) ? s.from : `${year}-01-01`, isDay(s.to) ? s.to : `${year}-12-31`];
  const state = s.state && s.state in STATE_LABEL ? (s.state as State) : undefined;
  const { rows, total } = await leaveList(viewer, { from, to, q, state, page });
  const link = (n: number) => `${HERE}?${new URLSearchParams({ tab: "requests", from, to, ...(q && { q }), ...(state && { state }), page: String(n) })}`;
  return (
    <>
      <form role="search" className="mb-4 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto]">
        <input type="hidden" name="tab" value="requests" />
        <Field label="Name or number"><input key={q} name="q" type="search" className="input" defaultValue={q} maxLength={120} /></Field>
        <Field label="From"><input key={from} type="date" name="from" className="input" defaultValue={from} /></Field>
        <Field label="To"><input key={to} type="date" name="to" className="input" defaultValue={to} /></Field>
        <Field label="State"><select key={state} name="state" className="input" defaultValue={state ?? ""}><option value="">Any</option>{Object.entries(STATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <button className="btn-dark">Search</button>
      </form>
      <p className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm"><Link href={download("leave", from, to)} className="font-semibold text-brand-700 hover:underline">Download all leave for these dates</Link><Link href={download("waiting", from, to)} className="font-semibold text-brand-700 hover:underline">Download what is waiting</Link></p>
      {rows.length === 0 ? <Empty title="No leave matches" body="Try other dates or another name." /> : (
        <Card pad={false}>
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th><th scope="col">Kind</th><th scope="col">When</th><th scope="col">Days</th><th scope="col">State</th></tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {rows.map((r) => (
                <tr key={r.requestId} className={ROW}>
                  <td className={CELL}><Link href={`${HERE}/${r.id}`} className="break-words font-semibold hover:underline">{r.name}</Link><div className="text-xs text-ink-500">{r.number}</div></td>
                  <td className={cx(CELL, "break-words")}>{r.type}</td>
                  <td className={CELL}>{showSpan(r)}</td>
                  <td className={cx(CELL, "tabular-nums")}>{r.days}<span className="md:hidden"> {r.days === 1 ? "day" : "days"}</span>{r.paid && r.unpaid > 0 && <span className="text-ink-500">, {r.unpaid} unpaid</span>}</td>
                  <td className={CELL}><Badge tone={STATE_TONE[r.state]}>{STATE_LABEL[r.state]}</Badge></td>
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

async function BalancesTab({ viewer, s }: { viewer: Viewer; s: Query }) {
  const [q, page] = [text(s.q), pageOf(s.page)];
  const on = isDay(s.on) && s.on >= viewer.today && s.on < addDays(viewer.today, 732) ? s.on : viewer.today;
  const { rows, types, total } = await balancesList(viewer, on, q, page);
  const link = (n: number) => `${HERE}?${new URLSearchParams({ tab: "balances", on, ...(q && { q }), page: String(n) })}`;
  return (
    <>
      <form role="search" className="mb-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="tab" value="balances" />
        <div className="min-w-0 flex-1 basis-48"><Field label="Name or number"><input key={q} name="q" type="search" className="input" defaultValue={q} maxLength={120} /></Field></div>
        <Field label="On"><input key={on} type="date" name="on" min={viewer.today} className="input" defaultValue={on} /></Field>
        <button className="btn-dark">Show</button>
      </form>
      <p className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm"><Link href={download("balances", viewer.today, on)} className="font-semibold text-brand-700 hover:underline">Download everyone’s balances</Link><Link href={download("entries", "2000-01-01", on)} className="font-semibold text-brand-700 hover:underline">Download everything that makes them up</Link></p>
      {rows.length === 0 ? <Empty title="Nobody matches" body="Try another name." /> : (
        <Card pad={false}>
          <div className="md:overflow-x-auto">
            <table className="table block md:table">
              <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th>{types.map((t) => <th key={t.id} scope="col">{t.name}</th>)}</tr></thead>
              <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
                {rows.map((r) => (
                  <tr key={r.id} className={ROW}>
                    <td className={CELL}><Link href={`${HERE}/${r.id}`} className="break-words font-semibold hover:underline">{r.name}</Link><div className="text-xs text-ink-500">{r.number}{!r.policy && ", no leave policy"}</div></td>
                    {types.map((t) => <td key={t.id} className={cx(CELL, "tabular-nums", !r.left[t.id] && "max-md:!hidden")}><span className="mr-2 text-xs text-ink-500 md:hidden">{t.name}</span>{r.left[t.id] ? showDays(r.left[t.id]) : r.policy ? "0" : "—"}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Pager page={page} total={total} size={PAGE} link={link} />
    </>
  );
}

async function YearTab({ viewer, s }: { viewer: Viewer; s: Query }) {
  const q = text(s.q).trim().toLowerCase();
  const [all, types] = await Promise.all([yearEnd(viewer), prisma.leaveType.findMany({ select: { id: true, name: true } })]);
  const name = new Map(types.map((t) => [t.id, t.name]));
  const people = [...Map.groupBy(all.filter((x) => !q || `${x.name} ${x.number}`.toLowerCase().includes(q)), (x) => x.employeeId).values()];
  const shown = people.slice(0, PAGE);
  // The form stays when the list empties, so that "Confirmed for 12 people" is still read.
  return (
    <>
      {all.length > 0 && <p className="mb-4 max-w-2xl text-sm text-ink-500">These leave years have ended. Balances already count what is shown. Confirm to make it final, or write how many days to carry instead.</p>}
      {all.length > 0 && <Search q={text(s.q)} placeholder="Name or number" tab="year" />}
      <ActionForm action={confirmYearEnd}>
        {!all.length ? <Empty title="No leave year waits for you" body="When someone’s leave year ends with days left, what carries over and what lapses appears here for you to confirm." />
        : !shown.length ? <Empty title="Nobody matches" body="Try another name." /> : <>
          <Card pad={false}>
            <ul className="divide-y divide-ink-100">
              {shown.map((rows) => (
                <li key={rows[0].employeeId} className="px-5 py-4 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" name="id" value={rows[0].employeeId} defaultChecked className="h-4 w-4 accent-brand-600" /><span className="min-w-0 break-words font-semibold">{rows[0].name}</span><span className="text-ink-500">{rows[0].number}</span></label>
                  <ul className="mt-2 space-y-2 pl-6">
                    {rows.map((x) => (
                      <li key={`${x.typeId} ${x.year}`} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span className="min-w-0 flex-1 basis-60 break-words">{name.get(x.typeId)}, year to {showDay(x.to)}: {showDays(x.left)} left. {[x.carry ? `${showDays(x.carry)} carry over` : "", x.encash ? `${showDays(x.encash)} for encashment` : "", x.lapse ? `${showDays(x.lapse)} lapse` : ""].filter(Boolean).join(", ")}.</span>
                        <label className="flex items-center gap-2 text-ink-500">Carry instead<input name={`carry ${x.employeeId} ${x.typeId} ${x.year}`} inputMode="decimal" className="input !w-20" placeholder={showDays(x.carry)} aria-label={`Days of ${name.get(x.typeId)} ${x.name} carries instead`} autoComplete="off" /></label>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </Card>
          <div className="mt-4 flex flex-wrap items-center gap-3"><Submit confirm="Confirm this for everyone ticked? It can only be corrected person by person afterwards.">Confirm for everyone ticked</Submit>{people.length > shown.length && <span className="text-sm text-ink-500">{(people.length - shown.length).toLocaleString("en-IN")} more people follow once these are done.</span>}</div>
        </>}
      </ActionForm>
    </>
  );
}
