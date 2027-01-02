import Link from "@/components/Link";
import type { Prisma, QuestionCategory, QuestionSource } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { HIRING_ROLES } from "@/lib/access";
import { CATEGORIES, CATEGORY_LABEL, type QOption } from "@/lib/bank/types";
import { DSA_SECTION, DSA_SECTIONS, DSA_VARIANTS, isDsaSection } from "@/lib/engine/dsa";
import QuestionView from "@/components/QuestionView";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
const PAGE = 20;

export default async function Questions({ searchParams }: { searchParams: { cat?: string; subject?: string; d?: string; src?: string; status?: string; q?: string; page?: string; dsa?: string; t?: string } }) {
  await requireAccess("QUESTIONS", "SEE", ...HIRING_ROLES);
  const page = Math.max(1, Number(searchParams.page) || 1);
  // dsa-lld-bank FR-8: "all", "<variant>" or "<variant>:<section>"; anything else is ignored.
  const [dv, ds] = (searchParams.dsa ?? "").split(":");
  const dsaWhere: Prisma.QuestionWhereInput = dv === "all" ? { dsaVariant: { not: null } } : (DSA_VARIANTS as readonly number[]).includes(Number(dv)) ? { dsaVariant: Number(dv), ...(isDsaSection(ds) ? { dsaSection: ds } : {}) } : {};
  // dsa-lld-placement: Domain takes a DSA section, Subject takes "dsa", Test (t) narrows to one variant.
  const t = Number(searchParams.t);
  const where: Prisma.QuestionWhereInput = {
    ...dsaWhere,
    ...(isDsaSection(searchParams.cat) ? { dsaSection: searchParams.cat } : searchParams.cat ? { category: searchParams.cat as QuestionCategory } : {}),
    ...(searchParams.subject === "dsa" ? { dsaVariant: { not: null } } : searchParams.subject ? { subjectId: searchParams.subject } : {}),
    ...((DSA_VARIANTS as readonly number[]).includes(t) ? { dsaVariant: t } : {}),
    ...(searchParams.d ? { difficulty: Number(searchParams.d) } : {}),
    ...(searchParams.src ? { source: searchParams.src as QuestionSource } : {}),
    ...(searchParams.status === "active" ? { active: true } : searchParams.status === "inactive" ? { active: false } : {}),
    ...(searchParams.q ? { OR: [{ stem: { contains: searchParams.q, mode: "insensitive" } }, { code: { contains: searchParams.q, mode: "insensitive" } }] } : {}),
  };
  const [total, rows, counts, sourceCounts, subjects, dsaCounts] = await Promise.all([
    prisma.question.count({ where }),
    prisma.question.findMany({ where, orderBy: { code: "asc" }, skip: (page - 1) * PAGE, take: PAGE, include: { subject: { select: { name: true } } } }),
    prisma.question.groupBy({ by: ["category"], where: { active: true, category: { not: null } }, _count: true }),
    prisma.question.groupBy({ by: ["source"], _count: true }),
    prisma.subject.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.question.groupBy({ by: ["dsaSection"], where: { active: true, dsaSection: { not: null } }, _count: true }),
  ]);
  const domainCounts = [...counts.map((c) => ({ key: c.category as string, n: c._count })), ...dsaCounts.map((c) => ({ key: c.dsaSection as string, n: c._count }))];
  const tiles = [...CATEGORIES.map((c) => ({ key: c as string, label: CATEGORY_LABEL[c] })), ...DSA_SECTIONS.map((s) => ({ key: s.key as string, label: s.label }))];
  const qs = (p: number) => `?${new URLSearchParams({ ...(searchParams as Record<string, string>), page: String(p) })}`;
  return (
    <>
      <PageHeader
        kicker="Content"
        title="Question bank"
        subtitle={`${total.toLocaleString()} matching · ${domainCounts.reduce((a, c) => a + c.n, 0).toLocaleString()} active across ${domainCounts.length} domains · ${sourceCounts.map((s) => `${s._count} ${s.source.toLowerCase().replace("_", " ")}`).join(" · ")}`}
        actions={<><Link href="/console/questions/dsa" className="btn-outline">DSA + LLD</Link><Link href="/console/questions/ai" className="btn-outline">✦ AI draft</Link><Link href="/console/questions/new" className="btn-primary">New question</Link></>}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        {tiles.map((c) => (
          <Link key={c.key} href={`?cat=${c.key}`} className={`card p-3 text-center transition hover:shadow-lift ${searchParams.cat === c.key ? "ring-2 ring-brand-400" : ""}`}>
            <div className="font-display text-xl font-semibold tabular-nums">{(domainCounts.find((x) => x.key === c.key)?.n ?? 0).toLocaleString()}</div>
            <div className="mt-0.5 text-[11px] leading-tight text-ink-500">{c.label}</div>
          </Link>
        ))}
      </div>
      <form className="card mb-6 flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[200px] flex-1"><label className="label">Search</label><input name="q" defaultValue={searchParams.q} className="input" placeholder="Code or text" /></div>
        <div><label className="label">Domain</label><select name="cat" defaultValue={searchParams.cat} className="input"><option value="">All</option><optgroup label="Aptitude">{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</optgroup><optgroup label="DSA + LLD">{DSA_SECTIONS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</optgroup></select></div>
        <div><label className="label">Subject</label><select name="subject" defaultValue={searchParams.subject} className="input"><option value="">All</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="dsa">DSA + LLD</option></select></div>
        <div><label className="label" htmlFor="f-test">Test</label><select id="f-test" name="t" defaultValue={searchParams.t} className="input"><option value="">Any</option>{DSA_VARIANTS.map((v) => <option key={v} value={String(v)}>Test {v}</option>)}</select></div>
        <div><label className="label">Difficulty</label><select name="d" defaultValue={searchParams.d} className="input"><option value="">All</option>{[1, 2, 3, 4, 5].map((d) => <option key={d}>{d}</option>)}</select></div>
        <div><label className="label">Source</label><select name="src" defaultValue={searchParams.src} className="input"><option value="">All</option><option value="GENERATED">Generated</option><option value="AI_DRAFT">AI draft</option><option value="MANUAL">Manual</option></select></div>
        <div><label className="label">Status</label><select name="status" defaultValue={searchParams.status} className="input"><option value="">All</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
        <button className="btn-dark">Filter</button>
      </form>
      {rows.length === 0 ? <Empty title="No questions match" body="Clear the filters, or add a question with New question." /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((q) => {
            const p = q.timesServed ? Math.round((q.timesCorrect / q.timesServed) * 100) : null;
            return (
              <Card key={q.id} title={<span className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs">{q.code}</span><Badge tone="brand">{q.category ? CATEGORY_LABEL[q.category] : q.dsaSection ? `DSA + LLD · Test ${q.dsaVariant} · ${DSA_SECTION[q.dsaSection].label}` : q.subject?.name ?? "Subject"}</Badge><Badge>L{q.difficulty}</Badge>{q.difficultySource === "AI" && <Badge tone="amber">AI</Badge>}{q.source !== "GENERATED" && <Badge tone="amber">{q.source.replace("_", " ").toLowerCase()}</Badge>}{!q.active && <Badge tone="red">inactive</Badge>}</span>} action={<Link href={`/console/questions/${q.id}`} className="text-xs font-semibold text-brand-600">Open →</Link>}>
                <QuestionView id={q.id} stem={q.stem} figure={q.figure} options={q.options as unknown as QOption[]} answer={q.answer} compact />
                <div className="mt-3 text-xs text-ink-400">Served {q.timesServed}× {p !== null && `· ${p}% correct`}</div>
              </Card>
            );
          })}
        </div>
      )}
      <div className="mt-6 flex items-center justify-between text-sm">
        <span className="text-ink-500">Page {page} of {Math.max(1, Math.ceil(total / PAGE))}</span>
        <span className="flex gap-2">
          {page > 1 && <Link className="btn-outline btn-sm" href={qs(page - 1)}>← Previous</Link>}
          {page * PAGE < total && <Link className="btn-outline btn-sm" href={qs(page + 1)}>Next →</Link>}
        </span>
      </div>
    </>
  );
}
