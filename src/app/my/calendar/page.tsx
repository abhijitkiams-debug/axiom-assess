import Link from "next/link";
import { TEAM_PAGE, teamAway, type TeamRow } from "@/lib/leave/requests";
import { isDay, showDay } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { Card, cx, Empty, PageHeader, pageOf, Pager, Tabs } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calendar" };

type Is = TeamRow["days"][number]["is"];
const MARK: Record<Is, [mark: string, label: string, look: string]> = {
  away: ["A", "Away", "bg-brand-50 font-semibold text-brand-700"], half: ["½", "Away half the day", "bg-brand-50 font-semibold text-brand-700"],
  holiday: ["H", "Holiday", "bg-emerald-50 font-semibold text-emerald-700"], off: ["–", "Day off", "bg-ink-50 text-ink-500"], work: ["", "Working", ""],
};
const by = (month: string, n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);
const weekday = (day: string) => new Date(day).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });

/** Who in the team is away, and never why. */
export default async function TeamCalendar({ searchParams: s }: { searchParams: { month?: string; who?: string; page?: string } }) {
  const { viewer } = await requireEmployee();
  const month = typeof s.month === "string" && /^20\d\d-/.test(s.month) && isDay(`${s.month}-01`) ? s.month : viewer.today.slice(0, 7);
  const who = s.who === "reports" && viewer.reports.length ? "reports" : "colleagues";
  const page = pageOf(s.page);
  const { total, rows } = await teamAway(viewer, month, who, page);
  const link = (m: string, w: string = who, n = w === who ? page : 1) => `/my/calendar?${new URLSearchParams({ month: m, ...(w === "reports" && { who: w }), ...(n > 1 && { page: String(n) }) })}`;
  const days = rows[0]?.days.map((d) => d.day) ?? [];
  const tab = { colleagues: "My team", reports: "People under me" };
  const events = days.map((day, i) => {
    const on = rows.map((r) => ({ name: r.name, ...r.days[i] }));
    return { day, away: on.filter((x) => x.is === "away" || x.is === "half"), holidays: [...Map.groupBy(on.filter((x) => x.is === "holiday"), (x) => x.holiday ?? "Holiday")] };
  }).filter((e) => e.away.length || e.holidays.length);
  return (
    <>
      <PageHeader title="Calendar" subtitle={new Date(`${month}-01`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}
        actions={<><Link href={link(by(month, -1))} className="btn-outline">Previous month</Link><Link href={link(by(month, 1))} className="btn-outline">Next month</Link></>} />
      {viewer.reports.length > 0 && <Tabs items={(["colleagues", "reports"] as const).map((w) => ({ href: link(month, w), label: tab[w] }))} active={tab[who]} />}
      {rows.length === 0 ? <Empty title="Nobody to show" body="People appear here once they work with you." /> : (
        <>
          <div className="md:hidden">
            {events.length === 0 ? <Empty title="Nobody is away this month" /> : (
              <Card pad={false}>
                <ul className="divide-y divide-ink-100">
                  {events.map((e) => (
                    <li key={e.day} className="px-5 py-3 text-sm">
                      <p className="font-semibold">{weekday(e.day)} {showDay(e.day)}</p>
                      {e.holidays.map(([name, on]) => <p key={name} className="break-words text-ink-700">Holiday: {name}{on.length < rows.length && ` (${on.map((x) => x.name).join(", ")})`}</p>)}
                      {e.away.length > 0 && <p className="break-words text-ink-700">Away: {e.away.map((x) => `${x.name}${x.is === "half" ? " (half the day)" : ""}`).join(", ")}</p>}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
          <Card pad={false} className="hidden md:block">
            <div className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-400" tabIndex={0} role="region" aria-label="Who is away, day by day">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th scope="col" className="sticky left-0 bg-white px-4 py-2 text-left font-semibold">Name</th>
                    {days.map((d) => <th key={d} scope="col" aria-current={d === viewer.today ? "date" : undefined} className={cx("px-0.5 py-2 text-center font-medium", d === viewer.today ? "text-brand-700 underline" : "text-ink-500")}><span className="block" aria-hidden>{weekday(d).slice(0, 2)}</span>{Number(d.slice(8))}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, n) => (
                    <tr key={n} className="border-t border-ink-100">
                      <th scope="row" className="sticky left-0 max-w-48 truncate bg-white px-4 py-2 text-left font-medium" title={r.name}>{r.name}</th>
                      {r.days.map((d) => { const [mark, label, look] = MARK[d.is]; return <td key={d.day} title={d.holiday ?? (d.is === "work" ? undefined : label)} className={cx("border-l border-ink-100 text-center", look)}><span aria-hidden>{mark}</span><span className="sr-only">{d.holiday ?? label}</span></td>; })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">A: away. ½: away half the day. H: holiday. –: day off.</p>
          </Card>
        </>
      )}
      <Pager page={page} total={total} size={TEAM_PAGE} link={(n) => link(month, who, n)} />
    </>
  );
}
