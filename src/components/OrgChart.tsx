import Link from "@/components/Link";
import { redirect } from "next/navigation";
import type { Viewer } from "@/lib/people/access";
import { chartOn, departmentsOn, type Chart, type ChartDepartment, type ChartPerson } from "@/lib/people/chart";
import { findOn, LEVEL, openedFrom, openText, type Opened as Open } from "@/lib/people/chart-view";
import { isDay, showDay } from "@/lib/people/fields";
import Face from "./Face";
import Opened from "./Opened";
import PrintButton from "./PrintButton";
import { Badge, Card, cx, Empty, Field, PageHeader, Tabs } from "./ui";

export type ChartQuery = { open?: string; who?: string; q?: string; on?: string; view?: string };
/** Our own people, and those on an agency's payroll beside them (field-hiring D10). */
export const people = (n: number, offRole = 0) => `${n.toLocaleString("en-IN")} ${n === 1 ? "person" : "people"}${offRole ? ` and ${offRole.toLocaleString("en-IN")} off-role` : ""}`;
export const reports = (p: ChartPerson) => (p.direct ? `${p.direct.toLocaleString("en-IN")} direct${p.all > p.direct ? `, ${p.all.toLocaleString("en-IN")} in all` : ""}` : null);

/** The chart, under /console for HR and under /my for whoever works here. What may be on it is decided in lib/people/chart; only the address in front differs. */
export default async function OrgChart({ viewer, base, s }: { viewer: Viewer; base: "/console/chart" | "/my/chart"; s: ChartQuery }) {
  const hr = !!viewer.scope, day = hr && isDay(s.on) ? s.on : viewer.today, past = day !== viewer.today;
  const chart = await chartOn(viewer, day), byDepartment = s.view === "department", q = typeof s.q === "string" ? s.q.slice(0, 120).trim() : "";
  const link = (x: ChartQuery) => { const text = new URLSearchParams({ ...(past && { on: day }), ...x }).toString(); return text ? `${base}?${text}` : base; };
  const found = q ? findOn(chart, q) : [];
  if (found.length === 1) redirect(link({ who: found[0].id }));
  const open = openedFrom(chart, s), seen = [...chart.people.values()].filter((p) => p.open), shown = seen.length, offRole = seen.filter((p) => p.offRole).length, count = people(shown - offRole, offRole), me = viewer.employeeId && chart.people.has(viewer.employeeId) ? viewer.employeeId : null;
  const subtitle = !hr ? `${count} working here today.`
    : `${count}${viewer.scope === "all" || (viewer.employed && !past) ? "" : ` in the places you look after, with ${past ? "their managers" : "those above them"}. Every count is of the people you see here`}${past ? `, on ${showDay(day)}` : ""}.`;
  return (
    <>
      <PageHeader title="Organisation chart" subtitle={subtitle}
        actions={<span className="no-print contents">
          {me && !byDepartment && <Link href={link({ who: me })} className="btn-ghost">Show me</Link>}
          {hr && <Link href="/console/chart/gaps" className="btn-outline">Gaps</Link>}
          {shown > 0 && <Link href={`/api/export/chart${past ? `?on=${day}` : ""}`} className="btn-outline">Download</Link>}
          {shown > 0 && !byDepartment && (open.all ? <><Link href={link({})} className="btn-outline">Close all</Link><PrintButton /></> : <Link href={link({ open: "all" })} prefetch={false} className="btn-outline">Print</Link>)}
        </span>} />
      <div className="no-print">
        <Tabs items={[{ href: link({}), label: "By manager" }, { href: link({ view: "department" }), label: "By department" }]} active={byDepartment ? "By department" : "By manager"} />
        <form role="search" className="mb-6 flex flex-wrap items-end gap-3">
          <div className="min-w-0 max-w-md flex-1 basis-56"><Field label="Find someone"><input key={q} name="q" type="search" defaultValue={q} className="input" placeholder="Name, job, department or place" maxLength={120} /></Field></div>
          {hr && <div className="w-44"><Field label="On"><input key={day} name="on" type="date" defaultValue={day} className="input" /></Field></div>}
          {byDepartment && <input type="hidden" name="view" value="department" />}
          <button className="btn-dark">Show</button>
        </form>
      </div>
      {shown === 0 ? (
        !hr ? <Empty title="Not open yet" body="The chart opens on the day you join." />
          : <Empty title={past ? "Nobody worked here then" : "Nobody to show yet"} body={past ? "Try another date." : "The chart draws itself from the manager on each record."} action={<Link href={past ? base : "/console/employees"} className="btn-outline">{past ? "Show today" : "Employees"}</Link>} />
      ) : q ? <Found q={q} found={found} link={link} />
        : byDepartment ? <Departments {...await departmentsOn(viewer, chart)} base={base} on={past ? day : null} />
        : <People c={chart} o={open} link={link} href={hrefFor(base, past ? day : null)} me={me} fix={hr} cut={past} />}
    </>
  );
}

type Href = (p: ChartPerson) => string | null;
/** A profile is of today. On another day a name leads to the record as it was then, and to nothing where the reader may see only a name. */
const hrefFor = (base: string, on: string | null): Href => (p) => (!p.open ? null : on ? `/console/employees/${p.id}?on=${on}` : `${base}/people/${p.id}`);

function Found({ q, found, link }: { q: string; found: ChartPerson[]; link: (x: ChartQuery) => string }) {
  if (!found.length) return <Empty title={`Nobody matches “${q}”`} body="Try part of a name, or a department." action={<Link href={link({})} className="btn-outline">Back to the chart</Link>} />;
  return (
    <Card title={`${people(found.length)} found`} pad={false}>
      <ul className="divide-y divide-ink-100">
        {found.slice(0, LEVEL).map((p) => <li key={p.id} className="px-5 py-3 text-sm"><Link href={link({ who: p.id })} prefetch={false} className="font-semibold hover:underline">{p.name}</Link> <span className="text-ink-500">{[p.job, p.department, p.location].filter(Boolean).join(" · ")}</span></li>)}
        {found.length > LEVEL && <li className="px-5 py-3 text-sm text-ink-500">And {found.length - LEVEL} more. Type a little more of the name.</li>}
      </ul>
    </Card>
  );
}

/** `cut`: on this day the way up ends at the first manager the reader doesn't look after, who may well have had one. */
function People({ c, o, link, href, me, fix, cut }: { c: Chart; o: Open; link: (x: ChartQuery) => string; href: Href; me: string | null; fix: boolean; cut: boolean }) {
  const title = cut && c.top.some((id) => !c.people.get(id)!.open) ? "Up to the first manager outside your places" : c.top.length > 1 ? `${c.top.length} people with nobody above them` : "From the top";
  const to = (key: string, page: number | null) => link({ ...(o.who && { who: o.who }), open: openText(o, key, page) });
  const team = (key: string, ids: string[], inside: boolean): React.ReactNode => {
    const pages = Math.ceil(ids.length / LEVEL), page = Math.min(o.pages.get(key) ?? 1, pages), first = (page - 1) * LEVEL;
    return (
      <>
        <ul className={cx(inside && "ml-4 border-l border-ink-200 pl-1 sm:ml-[1.1rem] sm:pl-4")}>{(o.all ? ids : ids.slice(first, first + LEVEL)).map((id) => <li key={id}>{row(c.people.get(id)!)}</li>)}</ul>
        {pages > 1 && !o.all && (
          <p className={cx("flex flex-wrap items-center gap-2 py-2 text-sm text-ink-600", inside && "ml-4 pl-3 sm:pl-6")}>
            {first + 1} to {Math.min(first + LEVEL, ids.length)} of {ids.length}
            {page > 1 && <Link href={to(key, page - 1)} prefetch={false} scroll={false} className="btn-outline btn-sm">Previous</Link>}
            {page < pages && <Link href={to(key, page + 1)} prefetch={false} scroll={false} className="btn-outline btn-sm">Next</Link>}
          </p>
        )}
      </>
    );
  };
  const row = (p: ChartPerson) => {
    const mine = c.teams.get(p.id), isOpen = !!mine && (o.all || o.pages.has(p.id)), at = href(p), marked = o.who === p.id;
    const line = (
      <div className={cx("flex items-start gap-2 rounded-lg py-1.5 pr-2 text-sm", marked && "bg-brand-50")}>
        {mine && !o.all ? (
          <Link href={to(p.id, isOpen ? null : 1)} prefetch={false} scroll={false} aria-expanded={isOpen} aria-label={`Team of ${p.name}`} className="grid h-9 w-7 shrink-0 place-items-center rounded-lg text-ink-600 hover:bg-ink-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
            <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={cx("h-4 w-4 transition-transform motion-reduce:transition-none", isOpen && "rotate-90")}><path d="M8 6l4 4-4 4" /></svg>
          </Link>
        ) : <span className="w-7 shrink-0" />}
        <Face id={p.id} name={p.name} photo={p.photo && !o.all} />
        <div className="min-w-0 flex-1 sm:flex sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <span className="break-words font-semibold text-ink-900">{at ? <Link href={at} prefetch={false} className="hover:underline">{p.name}</Link> : p.name}</span>{p.id === me && <Badge className="ml-2">You</Badge>}{p.offRole && <Badge className="ml-2">Off-role</Badge>}
            <span className="block break-words text-ink-600">{[p.job, p.department].filter(Boolean).join(" · ")}</span>
          </div>
          {p.direct > 0 && <span className="shrink-0 tabular-nums text-ink-600">{reports(p)}</span>}
        </div>
      </div>
    );
    return <>{marked ? <Opened key={p.id}>{line}</Opened> : line}{isOpen && team(p.id, mine, true)}</>;
  };
  return (
    <div className="space-y-6">
      {c.top.length > 0 && <Card title={title} className="[&>div]:max-sm:px-2">{team("top", c.top, false)}</Card>}
      {c.managerLeft.map((m, i) => (
        <Card key={i} title={`Manager has left: ${m.name}`} action={fix && <Link href="/console/chart/gaps" className="no-print text-sm font-semibold text-brand-600 hover:underline">Give them a new one</Link>} className="[&>div]:max-sm:px-2">{team(`left${i}`, m.team, false)}</Card>
      ))}
      {c.unknown.length > 0 && <Card title={`Manager not known here on this date (${c.unknown.length})`} className="[&>div]:max-sm:px-2"><p className="mb-3 px-1 text-sm text-ink-600">They came from another system, and what was before that wasn’t brought in.</p>{team("unknown", c.unknown, false)}</Card>}
    </div>
  );
}

function Departments({ departments, none, base, on }: { departments: ChartDepartment[]; none: string[]; base: string; on: string | null }) {
  const within = Map.groupBy(departments, (d) => d.parentId);
  const list = (parent: string | null, inside: boolean): React.ReactNode => (
    <ul className={cx(inside && "ml-2 border-l border-ink-200 pl-3 sm:ml-3 sm:pl-5")}>
      {within.get(parent)?.map((d) => (
        <li key={d.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-sm">
            <span className="min-w-0 break-words"><Link href={`${base}/departments/${d.id}${on ? `?on=${on}` : ""}`} prefetch={false} className="font-semibold text-ink-900 hover:underline">{d.name}</Link>{d.head && <span className="block text-ink-600">Headed by {d.head.name}</span>}</span>
            <span className="tabular-nums text-ink-600">{people(d.all, d.offRole)}{d.all + d.offRole > d.people.length && d.people.length > 0 && `, ${d.people.length} in it directly`}</span>
          </div>
          {within.has(d.id) && list(d.id, true)}
        </li>
      ))}
    </ul>
  );
  if (!departments.length) return <Empty title="No departments yet" body="Add them under Structure, then choose one on each record." />;
  return (
    <Card title={`${departments.length} ${departments.length === 1 ? "department" : "departments"}`}>
      {on && <p className="mb-3 text-sm text-ink-600">Heads are kept for today only, so none are shown here.</p>}
      {list(null, false)}
      {none.length > 0 && <p className="mt-3 border-t border-ink-100 pt-3 text-sm text-ink-600">{people(none.length)} without a department.</p>}
    </Card>
  );
}
