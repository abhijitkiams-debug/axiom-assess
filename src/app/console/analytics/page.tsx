import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { isHiringAdmin } from "@/lib/access";
import { attemptsIn } from "@/lib/drive-access";
import { ownCollege, sightOf } from "@/lib/sight";
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/bank/types";
import { itemB } from "@/lib/engine/scoring";
import { candidateWhere, firstParam, NOT_SET, parseGroupFilter } from "@/lib/groups";
import { groupOptions } from "@/lib/groups-server";
import TestOverview from "@/components/TestOverview";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Single-series vertical histogram (one hue, magnitude only). Native <title> provides the hover tooltip. */
function Histogram({ bins }: { bins: { label: string; n: number }[] }) {
  const max = Math.max(1, ...bins.map((b) => b.n));
  const W = 640, H = 220, pad = 28, bw = (W - pad) / bins.length;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H + 28}`} className="w-full" role="img" aria-label="Distribution of IQ scores">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={pad} x2={W} y1={H - f * (H - 12)} y2={H - f * (H - 12)} stroke="#ECEEF5" />
            <text x={pad - 6} y={H - f * (H - 12) + 4} textAnchor="end" fontSize="10" fill="#8A91AE">{Math.round(f * max)}</text>
          </g>
        ))}
        {bins.map((b, i) => {
          const h = (b.n / max) * (H - 12);
          return (
            <g key={b.label}>
              <rect x={pad + i * bw + 1} y={H - h} width={bw - 2} height={Math.max(0, h)} rx={4} fill={b.label === "100–109" || b.label === "90–99" ? "#5144E4" : "#7F80FA"}>
                <title>{`IQ ${b.label}: ${b.n} candidate(s)`}</title>
              </rect>
              {b.n > 0 && <text x={pad + i * bw + bw / 2} y={H - h - 5} textAnchor="middle" fontSize="10" fill="#3A4266">{b.n}</text>}
              <text x={pad + i * bw + bw / 2} y={H + 16} textAnchor="middle" fontSize="10" fill="#5B6387">{b.label}</text>
            </g>
          );
        })}
        <line x1={pad} x2={W} y1={H} y2={H} stroke="#B7BCD1" />
      </svg>
      <figcaption className="mt-2 text-xs text-ink-500">Scored attempts per IQ band. Population norm: average 100, SD 15.</figcaption>
    </figure>
  );
}

/** Horizontal single-series bars with value labels (doubles as the table view). */
function HBars({ rows, unit = "%", max = 100 }: { rows: { label: string; value: number; sub?: string }[]; unit?: string; max?: number }) {
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${r.value}${unit}`}>
          <div className="mb-1 flex justify-between gap-3 text-xs">
            <span className="font-medium text-ink-700">{r.label}</span>
            <span className="tabular-nums text-ink-500">{r.value}{unit}{r.sub ? ` · ${r.sub}` : ""}</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-ink-100">
            <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.max(1, Math.min(100, (r.value / max) * 100))}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function Analytics({ searchParams }: { searchParams: { college?: string | string[]; batch?: string | string[]; dept?: string | string[] } }) {
  const u = await requireAccess("TESTS", "SEE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  const scope = sightOf(u), own = ownCollege(scope);
  // Repeated params arrive as arrays; the first value wins (BR-005).
  const [college, batch, dept] = [searchParams.college, searchParams.batch, searchParams.dept].map(firstParam);
  // Server authority: a College Admin's scope wins over ?college=; unknown values just match nothing.
  const filter = parseGroupFilter({ college, batch, dept }, own);
  const filtered = !!((!own && college) || batch || dept);
  const attempts = await prisma.attempt.findMany({
    where: { AND: [await attemptsIn(scope)], replacedAt: null, status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] }, iq: { not: null }, candidate: candidateWhere(filter) },
    select: { iq: true, accuracy: true, integrityScore: true, categoryScores: true, candidate: { select: { department: true, batch: true, college: { select: { code: true } } } } },
  });
  const opts = await groupOptions({ scope });
  const filters = (
    <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
      {!own && (
        <div><label className="label" htmlFor="f-college">Organisation</label>
          <select id="f-college" name="college" defaultValue={college ?? ""} className="input"><option value="">All</option>{opts.colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      )}
      <div><label className="label" htmlFor="f-batch">Batch</label>
        <select id="f-batch" name="batch" defaultValue={batch ?? ""} className="input"><option value="">All</option>{opts.notSetBatch && <option value={NOT_SET}>Not set</option>}{opts.batches.map((b) => <option key={b} value={b}>{b}</option>)}</select></div>
      <div><label className="label" htmlFor="f-dept">Branch</label>
        <select id="f-dept" name="dept" defaultValue={dept ?? ""} className="input"><option value="">All</option>{opts.notSetBranch && <option value={NOT_SET}>Not set</option>}{opts.branches.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
      <button type="submit" className="btn-dark btn-sm">Apply</button>
    </form>
  );
  // HR's front page is the dashboard, so who is testing now stands here; a College Admin has it on Overview.
  const tests = isHiringAdmin(u) && !filtered && <div className="mb-10"><TestOverview u={u} /></div>;
  if (!attempts.length) {
    return (
      <>
        <PageHeader kicker="Insights" title="Analytics" />
        {tests}
        {filtered && filters}
        {filtered ? <Empty title="No candidates match these filters" body="Widen the filters to see more." /> : <Empty title="No scored attempts yet" body="Charts appear here once candidates finish assessments." />}
      </>
    );
  }
  const iqs = attempts.map((a) => a.iq ?? 100);
  const mean = iqs.reduce((a, b) => a + b, 0) / iqs.length;
  const sd = Math.sqrt(iqs.reduce((a, b) => a + (b - mean) ** 2, 0) / iqs.length);
  const edges = [70, 80, 90, 100, 110, 120, 130];
  const bins = [{ label: "<70", n: 0 }, ...edges.slice(0, -1).map((e) => ({ label: `${e}–${e + 9}`, n: 0 })), { label: "130+", n: 0 }];
  for (const iq of iqs) {
    const idx = iq < 70 ? 0 : iq >= 130 ? bins.length - 1 : 1 + Math.floor((iq - 70) / 10);
    bins[idx].n++;
  }
  const cat: Record<string, { c: number; t: number }> = {};
  for (const a of attempts) for (const [k, v] of Object.entries((a.categoryScores ?? {}) as Record<string, { correct: number; total: number }>)) {
    cat[k] ??= { c: 0, t: 0 };
    cat[k].c += v.correct;
    cat[k].t += v.total;
  }
  const group = (key: (a: (typeof attempts)[number]) => string | undefined) => {
    const g: Record<string, number[]> = {};
    for (const a of attempts) {
      const k = key(a);
      if (k) (g[k] ??= []).push(a.iq ?? 100);
    }
    return Object.entries(g).map(([label, v]) => ({ label, value: Math.round(v.reduce((x, y) => x + y, 0) / v.length), sub: `n=${v.length}` })).sort((a, b) => b.value - a.value);
  };
  const flaggedShare = Math.round((attempts.filter((a) => a.integrityScore < 80).length / attempts.length) * 100);

  const calibration = isHiringAdmin(u)
    ? await prisma.question.groupBy({ by: ["difficulty"], where: { timesServed: { gt: 0 }, category: { not: null } }, _sum: { timesServed: true, timesCorrect: true }, _count: true })
    : [];

  return (
    <>
      <PageHeader kicker="Insights" title="Analytics" subtitle={own ? "Your organisation's scored attempts." : scope ? "The scored attempts you can open." : "All scored attempts across the platform."} />
      {tests}
      {filters}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Scored attempts" value={attempts.length} />
        <Stat label="Average IQ" value={Math.round(mean)} tone="ink" hint={`SD ${sd.toFixed(1)}`} />
        <Stat label="Average accuracy" value={`${Math.round((attempts.reduce((a, b) => a + (b.accuracy ?? 0), 0) / attempts.length) * 100)}%`} tone="mint" />
        <Stat label="Integrity under 80" value={`${flaggedShare}%`} tone="amber" hint="Share of scored attempts" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card title="IQ distribution"><Histogram bins={bins} /></Card>
        <Card title="Accuracy by domain">
          <HBars rows={CATEGORIES.filter((c) => cat[c]).map((c) => ({ label: CATEGORY_LABEL[c], value: Math.round((cat[c].c / cat[c].t) * 100), sub: `${cat[c].t} items` })).sort((a, b) => b.value - a.value)} />
        </Card>
        {!own && !college && <Card title="Average IQ by organisation"><HBars rows={group((a) => a.candidate.college?.code)} unit="" max={145} /></Card>}
        {!batch && <Card title="Average IQ by batch"><HBars rows={group((a) => a.candidate.batch ?? undefined)} unit="" max={145} /></Card>}
        <Card title="Average IQ by branch"><HBars rows={group((a) => a.candidate.department ?? undefined)} unit="" max={145} /></Card>
        {calibration.length > 0 && (
          <Card title="Item calibration (question bank)">
            <p className="mb-4 text-xs text-ink-500">Share answered correctly at each set difficulty level. It should fall as the level rises. Once a question has been seen 40 times, its measured difficulty feeds into IRT scoring.</p>
            <HBars
              rows={calibration.sort((a, b) => a.difficulty - b.difficulty).map((c) => {
                const p = (c._sum.timesCorrect ?? 0) / Math.max(1, c._sum.timesServed ?? 1);
                return { label: `Level ${c.difficulty}`, value: Math.round(p * 100), sub: `b≈${itemB(c.difficulty, 0, 0).toFixed(1)} · ${c._count} items used` };
              })}
            />
          </Card>
        )}
      </div>
    </>
  );
}
