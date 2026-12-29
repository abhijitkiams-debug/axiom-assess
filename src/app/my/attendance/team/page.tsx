import Link from "next/link";
import { notFound } from "next/navigation";
import { isMonth, showMonth } from "@/lib/attendance/sheet";
import { markedDays, personMonth } from "@/lib/attendance/views";
import { PAGE } from "@/lib/people/access";
import { addDays, isDay, showDay } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { DayBadge, DayFacts, Days } from "@/components/AttendanceView";
import { OvertimeAnswers } from "@/components/FixApprovals";
import { Card, Empty, Field, PageHeader, Pager, pageOf } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Team attendance" };

const HERE = "/my/attendance/team", BACK = 31; // days
type Query = Partial<Record<"on" | "q" | "page" | "id" | "month", string>>;

/** The days of those under the viewer: one day of everyone, or one person's month. Corrections are answered under Approvals. */
export default async function TeamAttendance({ searchParams: s }: { searchParams: Query }) {
  const { viewer } = await requireEmployee();
  if (!viewer.reports.length) notFound();
  if (s.id) {
    const month = isMonth(s.month) && s.month <= viewer.today.slice(0, 7) ? s.month : viewer.today.slice(0, 7);
    const m = viewer.reports.includes(s.id) ? await personMonth(viewer, s.id, month) : null;
    if (!m) notFound();
    return (
      <>
        <PageHeader title={<span className="break-words">{m.person.name}</span>} subtitle={`${showMonth(month)} · ${m.person.number}`} actions={<Link href={HERE} className="btn-ghost">Team attendance</Link>} />
        <form className="mb-6 flex flex-wrap items-end gap-3"><input type="hidden" name="id" value={m.person.id} /><Field label="Month"><input type="month" name="month" className="input" defaultValue={month} max={viewer.today.slice(0, 7)} required /></Field><button className="btn-dark">Show</button></form>
        {m.days.length === 0 ? <Empty title="No days in this month" body="They weren’t working here then." /> : <Card pad={false}><Days days={m.days.toReversed()} places={m.places} /></Card>}
      </>
    );
  }
  const on = isDay(s.on) && s.on <= viewer.today ? s.on : viewer.today, q = typeof s.q === "string" ? s.q.slice(0, 120) : "", page = pageOf(s.page);
  const [rows, lately] = await Promise.all([markedDays(viewer, { from: on, to: on, q, team: true }), markedDays(viewer, { from: addDays(viewer.today, -BACK), to: viewer.today, team: true })]);
  const extra = lately.filter((r) => r.day.extra).sort((a, b) => Number(!!a.day.answered) - Number(!!b.day.answered) || (a.day.day < b.day.day ? 1 : -1));
  return (
    <>
      <PageHeader title="Team attendance" subtitle="One day of everyone who reports to you and marks attendance. Open someone to see their month." />
      <form role="search" className="mb-6 flex flex-wrap items-end gap-3">
        <Field label="Day"><input key={on} type="date" name="on" className="input" defaultValue={on} max={viewer.today} /></Field>
        <div className="min-w-0 flex-1 basis-48"><Field label="Name or number"><input key={q} name="q" type="search" className="input" defaultValue={q} maxLength={120} /></Field></div>
        <button className="btn-dark">Show</button>
      </form>
      {rows.length === 0 ? <Empty title={q ? "Nobody matches" : "Nobody in your team marks attendance on this day"} /> : (
        <Card title={showDay(on)} pad={false}>
          <ul className="divide-y divide-ink-100">
            {rows.slice((page - 1) * PAGE, page * PAGE).map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3 text-sm">
                <span className="min-w-0 basis-40 break-words"><Link href={`${HERE}?id=${r.id}`} className="font-semibold hover:underline">{r.name}</Link><span className="block text-ink-500">{r.number}</span></span>
                <div className="min-w-0 flex-1 basis-56 space-y-1"><DayFacts d={r.day} /></div>
                <DayBadge d={r.day} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Pager page={page} total={rows.length} size={PAGE} link={(n) => `${HERE}?${new URLSearchParams({ on, ...(q && { q }), page: String(n) })}`} />
      {extra.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-1 font-display text-xl font-semibold">Overtime</h2>
          <p className="mb-4 max-w-2xl text-sm text-ink-500">From the last {BACK} days. Hours past the shift count as overtime only once you approve them.{extra.length > PAGE && ` The first ${PAGE} are shown; the rest follow once these are answered.`}</p>
          <OvertimeAnswers rows={extra.slice(0, PAGE)} />
        </section>
      )}
    </>
  );
}
