import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { isId } from "@/lib/access";
import { agentTrouble } from "@/lib/agent/desk";
import { mayAgent } from "@/lib/agent/setup";
import { prisma } from "@/lib/db";
import { monthName } from "@/lib/exit/numbers";
import { fieldStages } from "@/lib/field/figures";
import { figuresFor, funnel, funnelChoices, type Figure, type FunnelQuery } from "@/lib/home/figures";
import { homeFor, homeViewer, oldest, placesFrom, type Places } from "@/lib/home/lines";
import { viewerFor, type Viewer } from "@/lib/people/access";
import type { SessionUser } from "@/lib/session";
import HomeFilters, { withQuery } from "@/components/HomeFilters";
import { OpenRows } from "@/components/HomeRows";
import StageCounts from "@/components/StageCounts";
import { Badge, Card, cx, Empty, Field, PageHeader } from "@/components/ui";

const one = (x: unknown) => (isId(x) ? x : undefined);
const n = (x: number) => x.toLocaleString("en-IN");
const NUMBER = "font-semibold tabular-nums text-brand-700";
const Failed = () => <p role="alert" className="text-sm text-rose-700">Couldn’t load this. Try again in a moment.</p>;

/** What waits, who has it, and how we are doing (hr-home Part B). The parts load side by side: a slow figure doesn't hold back what is late. */
export default async function Dashboard({ u, s }: { u: SessionUser; s: Record<string, string | string[] | undefined> }) {
  const v = await viewerFor(u), f = placesFrom(s), x: FunnelQuery = { ...f, job: one(s.job), source: one(s.source), createdBy: one(s.createdBy) };
  const { job, source, createdBy } = x, key = JSON.stringify(x);
  return (
    <>
      <PageHeader title="Dashboard" subtitle="What waits, who has it, and how we are doing." actions={<a href={withQuery("/api/export/home", x)} className="btn-outline">Download</a>} />
      <Suspense fallback={null}><AgentTrouble u={u} /></Suspense>
      <HomeFilters path="/console" f={f} keep={{ job, source, createdBy }} />
      <Suspense key={`open ${key}`} fallback={<Loading title="Open items" />}><Open v={v} f={f} /></Suspense>
      <Suspense key={`figures ${key}`} fallback={<Loading title="Last 12 months" />}><Figures v={v} f={f} /></Suspense>
      <Suspense key={`funnel ${key}`} fallback={<Loading title="Hiring funnel" />}><Funnel x={x} f={f} /></Suspense>
      <Suspense key={`field ${key}`} fallback={null}><FieldHiring u={u} today={v.today} /></Suspense>
    </>
  );
}

/** A company-made role is told what waits in its modules, for whom it reaches. Figures over the whole company would give away the rest (ADR-016, D3). */
export async function StaffDashboard({ u }: { u: SessionUser }) {
  return (
    <>
      <PageHeader title="Dashboard" subtitle="What waits, and who has it." />
      <Suspense fallback={<Loading title="Open items" />}><Open v={await homeViewer(u)} f={{}} /></Suspense>
    </>
  );
}

/** Only for who can do something about it, and only when something is wrong (agent-chases FR-E5). */
async function AgentTrouble({ u }: { u: SessionUser }) {
  const wrong = (await mayAgent(u)) === "no" ? [] : await agentTrouble();
  return wrong.length ? <p role="alert" className="mb-4 text-sm text-rose-700">{wrong.join(" ")} <Link href="/console/agent" className="font-semibold underline">Open Agent</Link></p> : null;
}

const Loading = ({ title }: { title: string }) => (
  <Card title={title} className="mb-6">
    <div role="status" className="space-y-4 motion-safe:animate-pulse"><span className="sr-only">Loading…</span>{[0, 1, 2, 3].map((i) => <div key={i} className="h-5 rounded bg-ink-100" />)}</div>
  </Card>
);

/* ------------------------------ What waits ------------------------------ */

async function Open({ v, f }: { v: Viewer; f: Places }) {
  const lines = await homeFor(v, f);
  if (!lines.length && !v.staff && !Object.keys(f).length) {
    const [jobs, people] = await Promise.all([prisma.opening.count(), v.scope === "all" ? prisma.employee.count() : 1]);
    if (!jobs || !people) return <div className="mb-6"><Empty title="Nothing is waiting yet" body="Create a job or add your employees. What needs an answer then shows here, with who has it." action={<span className="flex flex-wrap justify-center gap-2">{!jobs && <Link href="/console/openings/new" className="btn-primary">New job</Link>}{!people && <Link href="/console/employees" className="btn-outline">Add employees</Link>}</span>} /></div>;
  }
  if (!lines.length) return <div className="mb-6"><Empty title="Nothing is waiting" body={Object.keys(f).length ? "Nothing at these places waits for an answer, a decision or a date." : "What waits for an answer, a decision or a date shows here, with who has it."} /></div>;
  const late = lines.flatMap(({ line, rows }) => (rows ?? []).filter((r) => r.late).map((r) => ({ ...r, kind: line.one }))).sort((a, b) => a.since.localeCompare(b.since));
  return (
    <>
      <Card title={late.length > 10 ? `Late: the 10 oldest of ${n(late.length)}` : "Late"} pad={false} className="mb-6">
        {late.length > 0 && <OpenRows rows={late.slice(0, 10)} />}
        {lines.some((l) => !l.rows) ? <p role="alert" className="p-5 text-sm text-rose-700">Some open items couldn’t load, so more may be late.</p> : !late.length && <p className="p-5 text-sm text-ink-600">Nothing is late.</p>}
      </Card>
      <Card title="Open items" className="mb-6">
        <div className="gap-x-12 lg:columns-2">
          {[...Map.groupBy(lines, (l) => l.line.section)].map(([section, of]) => <Section key={section} name={section}>{of.map(({ line, rows }) => {
            const isLate = rows?.filter((r) => r.late).length ?? 0;
            return (
              <li key={line.key} className="flex items-baseline justify-between gap-4 py-2 text-sm">
                {rows ? <Link href={withQuery(`/console/waiting/${line.key}`, f)} className="group flex min-w-0 items-baseline text-ink-800"><span className={cx(NUMBER, "mr-2 min-w-11 shrink-0")}>{n(rows.length)}</span>{" "}<span className="group-hover:underline">{rows.length === 1 ? line.one : line.many}</span></Link> : <span className="text-ink-800">{line.many}</span>}
                {rows ? <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-baseline sm:gap-3"><span className="text-xs text-ink-500">{oldest(rows, v.today)}</span>{isLate > 0 && <Badge tone="red">{n(isLate)} late</Badge>}</span> : <Failed />}
              </li>
            );
          })}</Section>)}
        </div>
      </Card>
    </>
  );
}

const Section = ({ name, children }: { name: string; children: ReactNode }) => (
  <section className="mb-6 break-inside-avoid">
    <h3 className="border-b border-ink-100 pb-2 text-sm font-semibold text-ink-900">{name}</h3>
    <ul>{children}</ul>
  </section>
);

/* ------------------------------ How we are doing ------------------------------ */

async function Figures({ v, f }: { v: Viewer; f: Places }) {
  const all = await figuresFor(v, f);
  return (
    <Card title="Last 12 months" className="mb-6">
      {(["Hiring", "People"] as const).map((group) => {
        const some = all.filter((x) => x.group === group);
        return some.length > 0 && (
          <section key={group} className="mb-8 last:mb-0">
            <h3 className="mb-4 text-sm font-semibold text-ink-900">{group}</h3>
            <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">{some.map((x) => ("failed" in x ? <div key={x.key}><h4 className="text-sm text-ink-600">{x.label}</h4><Failed /></div> : <OneFigure key={x.key} x={x} f={f} />))}</div>
          </section>
        );
      })}
    </Card>
  );
}

function OneFigure({ x, f }: { x: Figure; f: Places }) {
  const most = Math.max(1, ...x.months.map((m) => m.value ?? 0));
  return (
    <div>
      <h4 className="text-sm text-ink-600">{x.label}</h4>
      <Link href={withQuery(`/console/figures/${x.key}`, f)} aria-label={`${x.label}: ${x.value}. Open the list`} className="font-display text-2xl font-semibold tabular-nums text-ink-900 hover:underline">{x.value}</Link>
      <ol aria-label={`${x.label} by month`} className="mt-2 grid grid-cols-12 gap-1">
        {x.months.map((m) => (
          <li key={m.month} className="min-w-0 text-center">
            <span className="sr-only">{monthName(m.month)}: {m.value === null ? "nothing to count" : `${m.value}${x.unit}`}</span>
            <span aria-hidden className="flex h-16 flex-col justify-end">
              <span className="text-[10px] tabular-nums leading-4 text-ink-700">{m.value ?? "–"}</span>
              <span className="block rounded-t bg-brand-500" style={{ height: `${((m.value ?? 0) / most) * 70}%` }} />
            </span>
            <span aria-hidden className="block border-t border-ink-200 pt-0.5 text-[10px] text-ink-500">{monthName(m.month)[0]}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 max-w-prose text-xs leading-relaxed text-ink-500">{x.how}</p>
    </div>
  );
}

/* ------------------------------ Field hiring ------------------------------ */

/** Mandates are counted apart from other jobs, and for every place: they go by lender and city. */
async function FieldHiring({ u, today }: { u: SessionUser; today: string }) {
  const stages = await prisma.mandate.count().then((any) => (any ? fieldStages(u, today) : null)).catch((e) => { console.error("[home] a figure failed", "field", e instanceof Error ? e.name : ""); return "failed" as const; });
  return stages && <Card title="Field hiring, every place" action={<Link href="/console/mandates/figures" className="btn-outline btn-sm">All figures</Link>} className="mt-6">{stages === "failed" ? <Failed /> : <StageCounts stages={stages} />}</Card>;
}

/* ------------------------------ The funnel ------------------------------ */

async function Funnel({ x, f }: { x: FunnelQuery; f: Places }) {
  const loaded = await Promise.all([funnel(x), funnelChoices()]).catch((e) => { console.error("[home] a figure failed", "funnel", e instanceof Error ? e.name : ""); return null; });
  if (!loaded) return <Card title="Hiring funnel"><Failed /></Card>;
  const [steps, { jobs, sources, creators }] = loaded, first = steps[0].total;
  const pick = (label: string, name: "job" | "source" | "createdBy", all: { id: string; name: string }[]) => (
    <div className="min-w-0 sm:w-52"><Field label={label}><select key={x[name] ?? ""} name={name} className="input" defaultValue={x[name] ?? ""}><option value="">All</option>{all.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field></div>
  );
  return (
    <Card title="Hiring funnel">
      {!jobs.length ? <p className="text-sm text-ink-600">No job is open now. <Link href="/console/openings" className="font-semibold text-brand-700 hover:underline">Go to Openings</Link></p> : (
        <>
          <p className="mb-4 max-w-prose text-sm text-ink-600">Everyone who applied for a job open now, and how far they got. Jobs name their rounds differently, so rounds are counted by their order.</p>
          <form action="/console" className="mb-6 grid gap-3 sm:flex sm:flex-wrap sm:items-end">
            {Object.entries(f).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            {pick("Job", "job", jobs)}{pick("Source", "source", sources.map((s) => ({ id: s, name: s })))}{pick("Job made by", "createdBy", creators)}
            <span className="flex gap-2"><button className="btn-dark">Show</button>{(x.job || x.source || x.createdBy) && <Link href={withQuery("/console", f)} className="btn-ghost">Clear</Link>}</span>
          </form>
          <ol className="space-y-3">
            {steps.map((s) => (
              <li key={s.step} className="grid grid-cols-[8.5rem_1fr_3.5rem] items-center gap-3 text-sm sm:grid-cols-[10rem_1fr_4rem]">
                <span className="text-ink-700">{s.label}</span>
                <span aria-hidden className="h-2.5 rounded-full bg-ink-100"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${first ? (s.total / first) * 100 : 0}%` }} /></span>
                {s.total ? <Link href={withQuery("/console/figures/funnel", { ...x, step: s.step })} className={cx(NUMBER, "text-right hover:underline")}>{n(s.total)}<span className="sr-only"> {s.label}</span></Link> : <span className="text-right tabular-nums text-ink-500">0</span>}
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  );
}
