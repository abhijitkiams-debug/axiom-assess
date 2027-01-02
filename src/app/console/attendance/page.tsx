import { notFound } from "next/navigation";
import Link from "@/components/Link";
import { Part } from "@/components/ReadOnly";
import { isHiringAdmin } from "@/lib/access";
import { hours, STATE_LABEL, STATE_TONE, type State } from "@/lib/attendance/day";
import { fixesFor } from "@/lib/attendance/fixes";
import { weekOf } from "@/lib/attendance/limits";
import { hoursWeek } from "@/lib/attendance/overtime";
import { swapsFor } from "@/lib/attendance/rosters";
import { closable, isMonth, monthsOf, monthView, showMonth, type MonthState, type MonthView } from "@/lib/attendance/sheet";
import { markedDays } from "@/lib/attendance/views";
import { PAGE, type Viewer } from "@/lib/people/access";
import { addDays, isDay, showDay } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { DayBadge, DayFacts, Settle } from "@/components/AttendanceView";
import FixApprovals, { OvertimeAnswers, SwapApprovals } from "@/components/FixApprovals";
import { ActionButton } from "@/components/forms";
import TickAll from "@/components/TickAll";
import { Badge, Card, cx, Empty, Field, fmtDate, PageHeader, Pager, pageOf, Search, Tabs } from "@/components/ui";
import { closeAttendance } from "../attendance-actions";

export const dynamic = "force-dynamic";

const HERE = "/console/attendance";
const TABS = { day: "One day", settle: "To settle", hours: "Hours", months: "Months" } as const;
type Tab = keyof typeof TABS;
type Query = Partial<Record<"tab" | "q" | "on" | "state" | "page" | "entity" | "month", string>>;
const BACK = 31; // days looked back for what is to settle; months show the rest
const SHOWN = 100;
const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Leave page
const ROW = "block px-1 py-2.5 md:table-row md:p-0";
const text = (x: unknown) => (typeof x === "string" ? x.slice(0, 120) : "");
const count = (n: number, one: string, more: string) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : more}`;
const days = (hundredths: number) => String(hundredths / 100);

export default async function AttendancePage({ searchParams: s }: { searchParams: Query }) {
  const { viewer, user } = await requirePeople("TIME", "SEE"), answers = isHiringAdmin(user);
  const tab: Tab = s.tab && s.tab in TABS ? (s.tab as Tab) : "day";
  return (
    <>
      <PageHeader title="Attendance" subtitle="Who is here, what is unclear, and each month for payroll." actions={<><Link href={`${HERE}/roster`} className="btn-outline">Rosters</Link>{viewer.scope === "all" && <><Link href={`${HERE}/files`} className="btn-outline">Files from a device</Link><Link href={`${HERE}/setup`} className="btn-outline">Rules, shifts and sites</Link></>}</>} />
      <Tabs items={Object.entries(TABS).map(([k, label]) => ({ href: k === "day" ? HERE : `${HERE}?tab=${k}`, label }))} active={TABS[tab]} />
      {tab === "day" ? <DayTab viewer={viewer} s={s} /> : tab === "settle" ? <SettleTab viewer={viewer} s={s} answers={answers} /> : tab === "hours" ? <HoursTab viewer={viewer} s={s} answers={answers} /> : <MonthsTab viewer={viewer} s={s} />}
    </>
  );
}

async function DayTab({ viewer, s }: { viewer: Viewer; s: Query }) {
  const on = isDay(s.on) && s.on <= viewer.today ? s.on : viewer.today, q = text(s.q), page = pageOf(s.page), state = s.state && s.state !== "NONE" && Object.hasOwn(STATE_LABEL, s.state) ? (s.state as State) : undefined;
  const all = await markedDays(viewer, { from: on, to: on, q }), rows = state ? all.filter((r) => r.day.state === state) : all;
  const states = [...Map.groupBy(all, (r) => r.day.state)];
  const link = (x: Record<string, string>) => `${HERE}?${new URLSearchParams({ on, ...(q && { q }), ...x })}`;
  return (
    <>
      <form role="search" className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Day"><input key={on} type="date" name="on" className="input" defaultValue={on} max={viewer.today} /></Field>
        <div className="min-w-0 flex-1 basis-48"><Field label="Name or number"><input key={q} name="q" type="search" className="input" defaultValue={q} maxLength={120} /></Field></div>
        <button className="btn-dark">Show</button>
      </form>
      {states.length > 0 && (
        <nav aria-label="States" className="mb-4 flex flex-wrap gap-2 text-sm">
          <Link href={link({})} aria-current={state ? undefined : "true"} className={cx("btn-sm", state ? "btn-outline" : "btn-dark")}>Everyone {all.length.toLocaleString("en-IN")}</Link>
          {states.map(([k, of]) => <Link key={k} href={link({ state: k })} aria-current={state === k ? "true" : undefined} className={cx("btn-sm", state === k ? "btn-dark" : "btn-outline")}>{STATE_LABEL[k]} {of.length.toLocaleString("en-IN")}</Link>)}
        </nav>
      )}
      {rows.length === 0 ? <Empty title={q || state ? "Nobody matches" : `Nobody marks attendance on ${showDay(on)}`} body={!q && !state && viewer.scope === "all" ? "Choose which groups mark, and how, under Rules, shifts and sites." : undefined} /> : (
        <Card pad={false}>
          <ul className="divide-y divide-ink-100">
            {rows.slice((page - 1) * PAGE, page * PAGE).map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3 text-sm">
                <span className="min-w-0 basis-44 break-words"><Link href={`${HERE}/${r.id}?month=${on.slice(0, 7)}`} className="font-semibold hover:underline">{r.name}</Link><span className="block text-ink-500">{r.number}</span></span>
                <div className="min-w-0 flex-1 basis-56 space-y-1"><DayFacts d={r.day} /></div>
                <DayBadge d={r.day} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Pager page={page} total={rows.length} size={PAGE} link={(n) => link({ ...(state && { state }), page: String(n) })} />
    </>
  );
}

type Unclear = { id: string; number: string; name: string; day: string; why: string; badges?: string[] };
/** Days to tick, with who they are of. */
function Ticks({ rows, more }: { rows: Unclear[]; more?: string }) {
  return (
    <Card pad={false}>
      <div className="border-b border-ink-100 px-5 py-3 empty:hidden"><TickAll name="row">All {rows.length} shown</TickAll></div>
      <ul className="divide-y divide-ink-100">
        {rows.map((r) => (
          <li key={`${r.id} ${r.day}`} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 py-3 text-sm">
            <input type="checkbox" name="row" value={`${r.id} ${r.day}`} aria-label={`Settle ${r.name}, ${showDay(r.day)}`} className="mt-0.5 h-4 w-4 accent-brand-600" />
            <span className="min-w-0 basis-44 break-words"><Link href={`${HERE}/${r.id}?month=${r.day.slice(0, 7)}`} className="font-semibold hover:underline">{r.name}</Link><span className="block text-ink-500">{r.number}</span></span>
            <span className="w-24">{showDay(r.day)}</span>
            <span className="min-w-0 flex-1 basis-40 break-words">{r.why}</span>
            {r.badges?.map((b) => <Badge key={b} tone={b === "Correction asked" ? "brand" : b === STATE_LABEL.ABSENT ? STATE_TONE.ABSENT : "amber"}>{b}</Badge>)}
          </li>
        ))}
      </ul>
      {more && <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">{more}</p>}
    </Card>
  );
}

/** `answers`: whether they may say yes or no to what people ask, which a company-made role never does. */
async function SettleTab({ viewer, s, answers }: { viewer: Viewer; s: Query; answers: boolean }) {
  const q = text(s.q), page = pageOf(s.page);
  const [fixes, swaps, all] = await Promise.all([fixesFor(viewer, true), swapsFor(viewer, true), markedDays(viewer, { from: addDays(viewer.today, -BACK), to: viewer.today, q })]);
  const rows = all.filter((r) => r.day.state === "INCOMPLETE" || r.day.state === "ABSENT").sort((a, b) => (a.day.day < b.day.day ? 1 : a.day.day > b.day.day ? -1 : 0));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  return (
    <div className="space-y-6">
      <Part edits={answers}>
        <SwapApprovals rows={swaps} />
        <FixApprovals rows={fixes} />
      </Part>
      <section>
        <h2 className="mb-1 font-display text-xl font-semibold">Incomplete and absent days</h2>
        <p className="mb-4 max-w-2xl text-sm text-ink-500">From the last {BACK} days. People can ask to correct these themselves. An absent day can stay as it is; an incomplete one has to be settled before its month closes.</p>
        <Search q={q} placeholder="Name or number" tab="settle" />
        {rows.length === 0 ? <Empty title={q ? "Nobody matches" : "Nothing to settle"} body={q ? undefined : "Days with a mark missing, or with no marks and no leave, appear here."} />
          : <div data-looking={!answers || undefined}><Part edits={answers}><Settle><Ticks rows={shown.map(({ day: d, ...r }) => ({ ...r, day: d.day, why: d.why, badges: [STATE_LABEL[d.state], ...(d.asked ? ["Correction asked"] : [])] }))} /></Settle></Part></div>}
        <Pager page={page} total={rows.length} size={PAGE} link={(n) => `${HERE}?${new URLSearchParams({ tab: "settle", ...(q && { q }), page: String(n) })}`} />
      </section>
    </div>
  );
}

/** One week: whose hours are too many, and what may count as overtime (FR-C10). */
async function HoursTab({ viewer, s, answers }: { viewer: Viewer; s: Query; answers: boolean }) {
  const monday = weekOf(isDay(s.on) && s.on <= viewer.today ? s.on : viewer.today), page = pageOf(s.page);
  const { warnings, extra } = await hoursWeek(viewer, monday), rows = extra.toSorted((a, b) => Number(!!a.day.answered) - Number(!!b.day.answered));
  const link = (x: Record<string, string>) => `${HERE}?${new URLSearchParams({ tab: "hours", on: monday, ...x })}`;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form className="flex flex-wrap items-end gap-3"><input type="hidden" name="tab" value="hours" /><Field label="Any day of the week"><input key={monday} type="date" name="on" className="input" defaultValue={monday} max={viewer.today} required /></Field><button className="btn-dark">Show</button></form>
        <span className="flex gap-2"><Link href={link({ on: addDays(monday, -7) })} className="btn-outline btn-sm">Previous week</Link>{addDays(monday, 7) <= viewer.today && <Link href={link({ on: addDays(monday, 7) })} className="btn-outline btn-sm">Next week</Link>}</span>
      </div>
      <h2 className="font-display text-xl font-semibold">{showDay(monday)} to {showDay(addDays(monday, 6))}</h2>
      {warnings.length + extra.length === 0 && <Empty title="Nothing to look at this week" body="Hours past the shift, and weeks with too many hours or no day off, appear here." />}
      {warnings.length > 0 && (
        <Card title={`At the limit: ${count(warnings.length, "person", "people")}`} pad={false}>
          <ul className="max-h-96 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="People at the limit">
            {warnings.map((w) => <li key={w.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm"><span className="min-w-0 flex-1 basis-44 break-words"><Link href={`${HERE}/${w.id}?month=${monday.slice(0, 7)}`} className="font-semibold hover:underline">{w.name}</Link> <span className="text-ink-500">{w.number}</span></span>{w.why.map((x) => <Badge key={x} tone="amber">{x}</Badge>)}</li>)}
          </ul>
          <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">You are warned past 48 hours in a week, when a week has no day of rest, and at 144 hours of approved overtime in a quarter. Nothing is blocked.</p>
        </Card>
      )}
      <Part edits={answers}><OvertimeAnswers rows={rows.slice((page - 1) * PAGE, page * PAGE)} /></Part>
      <Pager page={page} total={rows.length} size={PAGE} link={(n) => link({ page: String(n) })} />
    </div>
  );
}

const MONTH = { running: ["Not over", "gray"], next: ["Ready to look over", "brand"], later: ["After the one before", "gray"], closed: ["Closed", "green"] } as const satisfies Record<MonthState, readonly [string, string]>;

async function MonthsTab({ viewer, s }: { viewer: Viewer; s: Query }) {
  const entities = await closable(viewer);
  if (!entities.length) return <Empty title="No months to close" body="Someone who looks after a whole legal entity closes its months." />;
  const entity = entities.find((e) => e.id === s.entity) ?? entities[0], link = (x: Record<string, string>) => `${HERE}?${new URLSearchParams({ tab: "months", entity: entity.id, ...x })}`;
  const months = await monthsOf(viewer, entity.id);
  if (s.month) {
    if (!isMonth(s.month) || !months.some((m) => m.month === s.month)) notFound();
    return <Month m={await monthView(viewer, entity.id, s.month)} s={s} link={link} />;
  }
  return (
    <>
      {entities.length > 1 && (
        <form className="mb-6 flex flex-wrap items-end gap-3"><input type="hidden" name="tab" value="months" /><div className="min-w-0 basis-72"><Field label="Legal entity"><select key={entity.id} name="entity" className="input" defaultValue={entity.id}>{entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field></div><button className="btn-dark">Show</button></form>
      )}
      <Card title={entity.name} pad={false}>
        <ul className="divide-y divide-ink-100">
          {months.map((m) => (
            <li key={m.month} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
              <Link href={link({ month: m.month })} className="min-w-0 flex-1 basis-40 font-semibold hover:underline">{showMonth(m.month)}</Link>
              {m.closedAt && <span className="text-xs text-ink-500">{fmtDate(m.closedAt)}</span>}
              <Badge tone={MONTH[m.state][1]}>{MONTH[m.state][0]}</Badge>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Month({ m, s, link }: { m: MonthView; s: Query; link: (x: Record<string, string>) => string }) {
  const q = text(s.q).trim().toLowerCase(), page = pageOf(s.page), people = m.people.filter((p) => !q || `${p.name} ${p.number}`.toLowerCase().includes(q));
  const shown = people.slice((page - 1) * PAGE, page * PAGE), over = m.problems.length - SHOWN;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="break-words font-display text-xl font-semibold">{showMonth(m.month)}, {m.entity.name}</h2><p className="text-sm text-ink-500">{m.closed ? `Closed ${fmtDate(m.closedAt)}${m.closedBy ? ` by ${m.closedBy}` : ""}. It can’t change any more.` : m.not ?? "Everything is clear. Close it when you’re ready."}</p></div>
        <span className="flex flex-wrap gap-2">
          <Link href={link({})} className="btn-ghost">Months</Link>
          {m.closed && <Link href={`/api/export/attendance?${new URLSearchParams({ entity: m.entity.id, month: m.month })}`} className="btn-primary">Download for payroll</Link>}
          {m.canClose && <ActionButton action={closeAttendance.bind(null, m.entity.id, m.month)} className="btn-primary" confirm={`Close ${showMonth(m.month)} for ${m.entity.name}? It can’t be opened again. What changes later goes into the next month’s sheet.`}>Close the month</ActionButton>}
        </span>
      </div>
      {m.waiting > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{count(m.waiting, "correction still waits", "corrections still wait")} for an answer. <Link href={`${HERE}?tab=settle`} className="font-semibold underline">Answer them first</Link>, or they go into the next month’s sheet.</p>}
      {m.unanswered > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{count(m.unanswered, "day has", "days have")} hours past the shift that nobody has answered. <Link href={`${HERE}?${new URLSearchParams({ tab: "hours", on: `${m.month}-01` })}`} className="font-semibold underline">Look at them</Link>, or they don’t count as overtime this month.</p>}
      {m.problems.length > 0 && (
        <section>
          <h3 className="mb-3 font-semibold">Unclear: {count(m.problems.length, "day", "days")}</h3>
          <Settle><Ticks rows={m.problems.slice(0, SHOWN).map((p) => ({ ...p, badges: p.asked ? ["Correction asked"] : [] }))} more={over > 0 ? `${count(over, "more day follows", "more days follow")} once these are settled.` : undefined} /></Settle>
        </section>
      )}
      {m.odd.length > 0 && (
        <Card title={`Worth a look: ${count(m.odd.length, "day", "days")}`} pad={false}>
          <ul className="max-h-96 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="Days worth a look">
            {m.odd.slice(0, SHOWN).map((o) => <li key={`${o.id} ${o.day}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm"><Link href={`${HERE}/${o.id}?month=${m.month}`} className="min-w-0 basis-44 break-words font-semibold hover:underline">{o.name}</Link><span className="w-24">{showDay(o.day)}</span><span className="min-w-0 flex-1 basis-40 break-words">{o.why}</span>{o.odd.map((x) => <Badge key={x} tone="amber">{x}</Badge>)}</li>)}
          </ul>
          <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">These don’t stop you. They count as they are.{m.odd.length > SHOWN && ` The first ${SHOWN} are shown.`}</p>
        </Card>
      )}
      {m.corrections.length > 0 && (
        <Card title={`From earlier months: ${count(m.corrections.length, "day", "days")}`} pad={false}>
          <ul className="max-h-96 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="Corrections of earlier months">
            {m.corrections.slice(0, SHOWN).map((c) => <li key={`${c.id} ${c.day}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm"><span className="min-w-0 basis-44 break-words font-semibold">{c.name}</span><span className="w-24">{showDay(c.day)}</span><span className="min-w-0 flex-1 basis-40 break-words">{c.was ? STATE_LABEL[c.was.state] : "Not in a sheet"}, now {STATE_LABEL[c.state].toLowerCase()}. {c.why}</span></li>)}
          </ul>
          {m.corrections.length > SHOWN && <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">The first {SHOWN} are shown. The download of the closed month has them all.</p>}
        </Card>
      )}
      {m.people.length > 0 && (
        <section>
          <h3 className="mb-3 font-semibold">{count(m.people.length, "person", "people")}</h3>
          <form role="search" className="mb-4 flex gap-2">{["tab", "entity", "month"].map((k) => <input key={k} type="hidden" name={k} value={k === "tab" ? "months" : k === "entity" ? m.entity.id : m.month} />)}<input key={q} name="q" type="search" aria-label="Search" defaultValue={text(s.q)} className="input min-w-0 max-w-md flex-1" placeholder="Name or number" maxLength={120} /><button className="btn-dark">Search</button></form>
          {shown.length === 0 ? <Empty title="Nobody matches" body="Try another name." /> : (
            <Card pad={false}>
              <div className="md:overflow-x-auto">
                <table className="table block md:table">
                  <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th>{["Days", "Present", "Absent", "On leave", "Unpaid", "Days off", "Holidays", "Overtime"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                  <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
                    {shown.map((p) => (
                      <tr key={p.id} className={ROW}>
                        <td className={CELL}><Link href={`${HERE}/${p.id}?month=${m.month}`} className="break-words font-semibold hover:underline">{p.name}</Link><div className="text-xs text-ink-500">{p.number}</div></td>
                        {([["Days", String(p.days)], ["Present", days(p.present)], ["Absent", days(p.absent)], ["On leave", days(p.onLeave)], ["Unpaid", days(p.unpaid)], ["Days off", days(p.off)], ["Holidays", days(p.holiday)], ["Overtime", p.overtime ? hours(p.overtime) : "0"]] as const).map(([k, x]) => <td key={k} className={cx(CELL, "tabular-nums", x === "0" && "max-md:!hidden")}><span className="mr-2 text-xs text-ink-500 md:hidden">{k}</span>{x}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          <Pager page={page} total={people.length} size={PAGE} link={(n) => link({ month: m.month, ...(q && { q: text(s.q) }), page: String(n) })} />
        </section>
      )}
    </div>
  );
}
