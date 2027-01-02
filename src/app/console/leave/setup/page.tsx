import Link from "next/link";
import type { ReactNode } from "react";
import { prisma } from "@/lib/db";
import { addDays, showDay, toDay, type Day } from "@/lib/people/fields";
import { requireMover } from "@/lib/people/guard";
import { policyState, withoutPolicy } from "@/lib/time/setup";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import Opened from "@/components/Opened";
import PatternWeeks from "@/components/PatternWeeks";
import { Badge, Card, Empty, Field, PageHeader, Tabs } from "@/components/ui";
import { addStartingPolicy, copyHolidayYear, copyLeavePolicy, dropHoliday, dropPattern, moveInOrder, saveHolidayDay, saveLeavePolicy, saveLeaveType, saveWorkPattern } from "../../leave-actions";
import Policy, { PolicyFields } from "./Policy";

export const dynamic = "force-dynamic";

const HERE = "/console/leave/setup";
const TABS = { policies: "Policies", types: "Kinds of leave", patterns: "Work patterns", holidays: "Holidays" } as const;
type Tab = keyof typeof TABS;
type Query = Partial<Record<"tab" | "policy" | "rule" | "edit" | "at" | "year" | "saved", string>>;

/** What everyone gets, when they work and when nobody does. For those who look after everyone. */
export default async function LeaveSetup({ searchParams: s }: { searchParams: Query }) {
  const { viewer } = await requireMover("TIME");
  const { today } = viewer;
  if (s.policy) return <Policy id={s.policy} rule={s.rule} saved={!!s.saved} today={today} />;
  const tab: Tab = s.tab && s.tab in TABS ? (s.tab as Tab) : "policies";
  return (
    <>
      <PageHeader title="Policies and holidays" subtitle="What leave people get, which days they work, and which days are holidays." actions={<Link href="/console/leave" className="btn-ghost">Leave</Link>} />
      <Tabs items={Object.entries(TABS).map(([k, label]) => ({ href: k === "policies" ? HERE : `${HERE}?tab=${k}`, label }))} active={TABS[tab]} />
      {s.saved && !s.edit && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {tab === "policies" ? <Policies today={today} without={await withoutPolicy(viewer, today)} /> : tab === "types" ? <Types edit={s.edit} /> : tab === "patterns" ? <Patterns edit={s.edit} today={today} /> : <Holidays s={s} today={today} />}
    </>
  );
}

const Two = ({ list, form }: { list: ReactNode; form: ReactNode }) => <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]"><div className="min-w-0 space-y-6">{list}</div><div className="min-w-0">{form}</div></div>;
/** A form card that takes the keyboard when a link opened it to edit something. */
const FormCard = ({ title, editing, children }: { title: string; editing?: string; children: ReactNode }) => (editing ? <Opened key={editing}><Card title={title}>{children}</Card></Opened> : <Card title={title}>{children}</Card>);
const Cancel = ({ to }: { to: string }) => <Link href={`${HERE}?tab=${to}`} scroll={false} className="btn-ghost">Cancel</Link>;

/** Up and down in a list where the order decides. */
function Order({ list, id, name, first, last }: { list: "policy" | "pattern" | "type"; id: string; name: string; first: boolean; last: boolean }) {
  return (
    <>
      {!first && <ActionButton action={moveInOrder.bind(null, list, id, -1)} className="btn-ghost btn-sm">Up<span className="sr-only">: {name}</span></ActionButton>}
      {!last && <ActionButton action={moveInOrder.bind(null, list, id, 1)} className="btn-ghost btn-sm">Down<span className="sr-only">: {name}</span></ActionButton>}
    </>
  );
}

const groups = () => prisma.peopleGroup.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });

async function Policies({ today, without }: { today: Day; without: { id: string; number: string; name: string }[] }) {
  const [policies, all] = await Promise.all([prisma.leavePolicy.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }], include: { group: { select: { name: true } } } }), groups()]);
  return (
    <Two
      list={<>
        {policies.length === 0 ? <Empty title="No leave policy yet" body="Start with ours, which gives at least what we read the law to ask, and change what you like. Nothing counts until you switch it on." action={<ActionButton action={addStartingPolicy} className="btn-primary">Add a starting policy</ActionButton>} /> : (
          <Card title="Policies" pad={false}>
            <p className="border-b border-ink-100 px-5 py-3 text-sm text-ink-500">Everyone gets the first policy in this list that is for them.</p>
            <ul className="divide-y divide-ink-100">
              {policies.map((p, i) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1 basis-48"><Link href={`${HERE}?policy=${p.id}`} className="break-words font-semibold hover:underline">{p.name}</Link><span className="block break-words text-ink-500">{p.group?.name ?? "Everyone except contractors"}. {policyState(p, today)}.</span></span>
                  <Order list="policy" id={p.id} name={p.name} first={i === 0} last={i === policies.length - 1} />
                  <ActionButton action={copyLeavePolicy.bind(null, p.id)}>Copy<span className="sr-only"> {p.name}</span></ActionButton>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {policies.some((p) => p.startsOn) && (
          <Card title="Without a policy today">
            {without.length === 0 ? <p className="text-sm text-ink-500">Nobody. Contractors aren’t counted here.</p> : (
              <>
                <p className="text-sm text-ink-700">{without.length.toLocaleString("en-IN")} {without.length === 1 ? "person has" : "people have"} no leave policy. Contractors aren’t counted here.</p>
                <ul className="mt-3 space-y-1 text-sm">{without.slice(0, 20).map((p) => <li key={p.id} className="break-words"><Link href={`/console/leave/${p.id}`} className="font-semibold hover:underline">{p.name}</Link> <span className="text-ink-500">{p.number}</span></li>)}</ul>
                {without.length > 20 && <p className="mt-2 text-sm text-ink-500">And {(without.length - 20).toLocaleString("en-IN")} more.</p>}
              </>
            )}
          </Card>
        )}
      </>}
      form={<Card title="Add an empty policy"><ActionForm action={saveLeavePolicy} className="space-y-4"><PolicyFields groups={all} /><Submit>Add policy</Submit></ActionForm></Card>}
    />
  );
}

async function Types({ edit }: { edit?: string }) {
  const types = await prisma.leaveType.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }] });
  const t = types.find((x) => x.id === edit);
  return (
    <Two
      list={types.length === 0 ? <Empty title="No kinds of leave yet" body="Add them here, or add the starting policy, which brings the usual ones." /> : (
        <Card pad={false}>
          <ul className="divide-y divide-ink-100">
            {types.map((x, i) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1 basis-48 break-words font-semibold">{x.name}</span>
                {!x.paid && <Badge tone="amber">Unpaid</Badge>}{x.private && <Badge>Private</Badge>}
                <Order list="type" id={x.id} name={x.name} first={i === 0} last={i === types.length - 1} />
                <Link href={`${HERE}?tab=types&edit=${x.id}`} scroll={false} className="btn-ghost btn-sm">Edit<span className="sr-only"> {x.name}</span></Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      form={
        <FormCard title={t ? `Edit ${t.name}` : "Add a kind of leave"} editing={t?.id}>
          <ActionForm key={t?.id ?? types.length} action={saveLeaveType} className="space-y-4">
            {t && <input type="hidden" name="id" value={t.id} />}
            <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={t?.name} placeholder="Volunteering" autoComplete="off" required /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="paid" value="1" defaultChecked={t?.paid ?? true} className="h-4 w-4 accent-brand-600" /> Paid</label>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="private" value="1" defaultChecked={t?.private} className="mt-0.5 h-4 w-4 accent-brand-600" /><span>Private<span className="block text-xs text-ink-500">Managers see the dates, not which leave it is.</span></span></label>
            <div className="flex gap-2"><Submit>{t ? "Save" : "Add"}</Submit>{t && <Cancel to="types" />}</div>
          </ActionForm>
        </FormCard>
      }
    />
  );
}

const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const says = (days: number[]) => Array.from({ length: days.length / 7 }, (_, w) => {
  const works = days.slice(w * 7, w * 7 + 7).flatMap((d, i) => (d ? [`${DAY[i]}${d === 1 ? " (half)" : ""}`] : []));
  return `${days.length > 7 ? `Week ${w + 1}: ` : ""}${works.join(", ") || "off"}.`;
}).join(" ");

async function Patterns({ edit, today }: { edit?: string; today: Day }) {
  const [rows, all] = await Promise.all([prisma.workPattern.findMany({ orderBy: [{ forAll: "asc" }, { position: "asc" }, { id: "asc" }], include: { group: { select: { name: true } } } }), groups()]);
  const p = rows.find((x) => x.id === edit), ordered = rows.filter((x) => !x.forAll);
  const monday = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
  return (
    <Two
      list={rows.length === 0 ? <Empty title="Everyone works Monday to Friday" body="Add a pattern when some people work other days." /> : (
        <Card pad={false}>
          <p className="border-b border-ink-100 px-5 py-3 text-sm text-ink-500">Everyone gets the first pattern in this list that is for them{rows.some((r) => r.forAll) ? "" : ", or else Monday to Friday"}. You can give one person their own on their leave page.</p>
          <ul className="divide-y divide-ink-100">
            {rows.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1 basis-52"><span className="block break-words font-semibold">{x.name}</span><span className="block break-words text-ink-500">{x.forAll ? "Everyone else" : x.group?.name ?? "Only people you give it to"}. {says(x.days)}</span></span>
                {!x.forAll && <Order list="pattern" id={x.id} name={x.name} first={x.id === ordered[0].id} last={x.id === ordered[ordered.length - 1].id} />}
                <Link href={`${HERE}?tab=patterns&edit=${x.id}`} scroll={false} className="btn-ghost btn-sm">Edit<span className="sr-only"> {x.name}</span></Link>
                <ActionButton action={dropPattern.bind(null, x.id)} confirm={`Remove ${x.name}? Leave ahead is counted again.`}>Remove<span className="sr-only"> {x.name}</span></ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      form={
        <FormCard title={p ? `Edit ${p.name}` : "Add a pattern"} editing={p?.id}>
          <ActionForm key={p?.id ?? rows.length} action={saveWorkPattern} className="space-y-4">
            {p && <input type="hidden" name="id" value={p.id} />}
            <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={p?.name} placeholder="Second Saturdays" autoComplete="off" required /></Field>
            <Field label="Who has it"><select name="groupId" className="input" defaultValue={p?.forAll ? "all" : p?.groupId ?? ""}><option value="">Only people I give it to</option><option value="all">Everyone else</option>{all.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
            <PatternWeeks days={p?.days ?? [2, 2, 2, 2, 2, 0, 0]} />
            <Field label="A first week starts on Monday"><input type="date" name="startsOn" className="input" defaultValue={p ? toDay(p.startsOn) : monday} required /></Field>
            {p && <p className="text-sm text-ink-500">Saving counts all leave ahead again.</p>}
            <div className="flex gap-2"><Submit>{p ? "Save" : "Add pattern"}</Submit>{p && <Cancel to="patterns" />}</div>
          </ActionForm>
        </FormCard>
      }
    />
  );
}

async function Holidays({ s, today }: { s: Query; today: Day }) {
  const places = await prisma.orgItem.findMany({ where: { kind: "LOCATION", retiredOn: null }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  if (!places.length) return <Empty title="No locations yet" body="Holidays belong to a location. Add it under Structure first." action={<Link href="/console/structure" className="btn-outline">Open Structure</Link>} />;
  const at = places.find((p) => p.id === s.at) ?? places[0], now = Number(today.slice(0, 4));
  const year = /^20\d\d$/.test(s.year ?? "") ? Number(s.year) : now;
  const rows = await prisma.holiday.findMany({ where: { locationId: at.id, day: { gte: new Date(`${year}-01-01`), lte: new Date(`${year}-12-31`) } }, orderBy: { day: "asc" }, include: { _count: { select: { picks: true } } } });
  const h = rows.find((x) => x.id === s.edit), where = `holidays&at=${at.id}&year=${year}`;
  return (
    <>
      <form className="mb-6 flex flex-wrap items-end gap-3">
        <input type="hidden" name="tab" value="holidays" />
        <Field label="Location"><select key={at.id} name="at" className="input" defaultValue={at.id}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Year"><select key={year} name="year" className="input" defaultValue={year}>{[...new Set([year, now - 1, now, now + 1, now + 2])].sort().map((y) => <option key={y} value={y}>{y}</option>)}</select></Field>
        <button className="btn-dark">Show</button>
      </form>
      <Two
        list={rows.length === 0 ? <Empty title={`No holidays in ${at.name} in ${year}`} body="Add them one by one, or copy last year’s and correct the dates that move." action={<ActionButton action={copyHolidayYear.bind(null, at.id, year - 1, year)} className="btn-outline">Copy from {year - 1}</ActionButton>} /> : (
          <Card title={`${at.name}, ${year}`} pad={false}>
            <ul className="divide-y divide-ink-100">
              {rows.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                  <span className="w-28 text-ink-500">{showDay(toDay(x.day))}</span>
                  <span className="min-w-0 flex-1 basis-32 break-words font-semibold">{x.name}</span>
                  {x.optional && <Badge>Optional{x._count.picks > 0 && `, taken by ${x._count.picks}`}</Badge>}
                  <Link href={`${HERE}?tab=${where}&edit=${x.id}`} scroll={false} className="btn-ghost btn-sm">Edit<span className="sr-only"> {x.name}</span></Link>
                  <ActionButton action={dropHoliday.bind(null, x.id)} confirm={`Remove ${x.name}? Leave ahead is counted again.`}>Remove<span className="sr-only"> {x.name}</span></ActionButton>
                </li>
              ))}
            </ul>
          </Card>
        )}
        form={
          <FormCard title={h ? `Edit ${h.name}` : `Add a holiday in ${at.name}`} editing={h?.id}>
            <ActionForm key={h?.id ?? `${where} ${rows.length}`} action={saveHolidayDay} className="space-y-4">
              {h && <input type="hidden" name="id" value={h.id} />}
              <input type="hidden" name="locationId" value={at.id} />
              <Field label="Date"><input type="date" name="day" className="input" defaultValue={h && toDay(h.day)} required /></Field>
              <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={h?.name} placeholder="Republic Day" autoComplete="off" required /></Field>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="optional" value="1" defaultChecked={h?.optional} className="mt-0.5 h-4 w-4 accent-brand-600" /><span>Optional<span className="block text-xs text-ink-500">People choose it themselves, up to the number in their policy.</span></span></label>
              <div className="flex gap-2"><Submit>{h ? "Save" : "Add holiday"}</Submit>{h && <Cancel to={where} />}</div>
            </ActionForm>
          </FormCard>
        }
      />
    </>
  );
}
