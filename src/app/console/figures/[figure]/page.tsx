import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { HIRING_ROLES, isId } from "@/lib/access";
import { monthName } from "@/lib/exit/numbers";
import { figureFor, figurePage, funnel, funnelRows, monthsTo, type FunnelQuery } from "@/lib/home/figures";
import { placesFrom } from "@/lib/home/lines";
import { PAGE, viewerFor } from "@/lib/people/access";
import HomeFilters, { withQuery } from "@/components/HomeFilters";
import { FigureRows } from "@/components/HomeRows";
import { Card, cx, Empty, PageHeader, Pager, pageOf } from "@/components/ui";

export const dynamic = "force-dynamic";
type Query = Record<string, string | string[] | undefined>;
const one = (x: unknown) => (isId(x) ? x : undefined);

/** What one figure of the dashboard counts, and each of its months. */
export default async function FigurePage({ params, searchParams: s }: { params: { figure: string }; searchParams: Query }) {
  const v = await viewerFor(await requireRole(...HIRING_ROLES));
  if (params.figure === "funnel") return <Funnel s={s} />;
  const d = figureFor(v, params.figure);
  if (!d) notFound();
  const f = placesFrom(s), page = pageOf(s.page), here = `/console/figures/${d.key}`, month = monthsTo(v.today).find((m) => m === s.month);
  const { now, months, rows } = await figurePage(v, d.key, f, month);
  return (
    <>
      <PageHeader title={d.label} subtitle={d.how} actions={<Link href={withQuery("/console", f)} className="btn-outline">Dashboard</Link>} />
      <HomeFilters path={here} f={f} keep={{ month }} />
      <div className="grid items-start gap-6 lg:grid-cols-[18rem_1fr]">
        <Card title="By month" pad={false}>
          <ul className="divide-y divide-ink-100 text-sm">
            {[{ month: undefined, value: now }, ...months.toReversed()].map((m) => (
              <li key={m.month ?? "now"}>
                <Link href={withQuery(here, { ...f, month: m.month })} aria-current={m.month === month ? "page" : undefined} className={cx("flex justify-between gap-3 px-5 py-2 hover:bg-ink-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-400", m.month === month ? "bg-brand-50 font-semibold text-brand-800" : "text-ink-700")}>
                  <span>{m.month ? monthName(m.month) : d.key === "open" || d.key === "headcount" ? "Now" : "All 12 months"}</span><span className="tabular-nums">{m.value}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <div className="min-w-0">
          {rows.length === 0 ? <Empty title="Nothing to count" body={month ? `Nothing in ${monthName(month)}.` : "It shows here as soon as there is something."} /> : (
            <>
              <Card title={month ? monthName(month) : `${rows.length.toLocaleString("en-IN")} in the list`} pad={false}><FigureRows rows={rows.slice((page - 1) * PAGE, page * PAGE)} /></Card>
              <Pager page={page} total={rows.length} size={PAGE} link={(p) => withQuery(here, { ...f, month, page: String(p) })} />
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** Who one step of the hiring funnel counts. */
async function Funnel({ s }: { s: Query }) {
  const x: FunnelQuery = { ...placesFrom(s), job: one(s.job), source: one(s.source), createdBy: one(s.createdBy) }, page = pageOf(s.page), here = "/console/figures/funnel";
  const round = /^passed:([1-9]\d?)$/.exec(String(s.step))?.[1]; // the jobs at the places chosen may have fewer rounds
  const step = (await funnel(x)).find((t) => t.step === (s.step ?? "")) ?? (round && { step: `passed:${round}`, label: `Passed round ${round}`, total: 0 });
  if (!step) notFound();
  const rows = await funnelRows(x, step.step, page), { job, source, createdBy } = x;
  return (
    <>
      <PageHeader title={`Hiring funnel: ${step.label.toLowerCase()}`} subtitle="Of everyone who applied for a job open now." actions={<Link href={withQuery("/console", x)} className="btn-outline">Dashboard</Link>} />
      <HomeFilters path={here} f={placesFrom(s)} keep={{ job, source, createdBy, step: step.step }} />
      {rows.length === 0 ? <Empty title="Nobody" body="Nobody got this far with these filters." /> : (
        <>
          <Card title={`${step.total.toLocaleString("en-IN")} ${step.total === 1 ? "person" : "people"}`} pad={false}><FigureRows rows={rows} /></Card>
          <Pager page={page} total={step.total} size={PAGE} link={(p) => withQuery(here, { ...x, step: step.step, page: String(p) })} />
        </>
      )}
    </>
  );
}
