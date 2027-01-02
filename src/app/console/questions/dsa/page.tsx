import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { HIRING_ROLES, sees } from "@/lib/access";
import { attemptsIn } from "@/lib/drive-access";
import { peopleIn, sightOf } from "@/lib/sight";
import { DSA_SECTION, DSA_SECTIONS, DSA_VARIANTS, isDsaSection, resultSections } from "@/lib/engine/dsa";
import type { SubjectScores } from "@/lib/engine/subjects";
import { Badge, Card, Empty, PageHeader, statusTone } from "@/components/ui";

export const dynamic = "force-dynamic";

/** dsa-lld FR-8: each variant's questions by section, and who sits it with how they did. */
const PAGE = 20;

export default async function DsaVariants({ searchParams }: { searchParams: { v?: string; s?: string; page?: string } }) {
  const u = await requireAccess("QUESTIONS", "SEE", ...HIRING_ROLES);
  const scope = sightOf(u), tests = sees(u, "TESTS"); // who sits a test is theirs only with that module
  const v = DSA_VARIANTS.find((x) => String(x) === searchParams.v) ?? 1;
  const sec = isDsaSection(searchParams.s) ? searchParams.s : "MEDIUM_DSA";
  const page = Math.max(1, Math.floor(Number(searchParams.page)) || 1);
  const theirs = !tests ? { id: { in: [] as string[] } } : scope ? { user: peopleIn(scope) } : {}, mayShow = await attemptsIn(scope);
  // dsa-lld-bank FR-8: counts for every section, one page of one section's questions (pools hold ~340 each).
  const [questions, sectionCounts, perVariant, people] = await Promise.all([
    prisma.question.findMany({ where: { dsaVariant: v, dsaSection: sec }, orderBy: [{ source: "desc" }, { code: "asc" }], skip: (page - 1) * PAGE, take: PAGE, select: { id: true, code: true, stem: true, active: true, source: true } }),
    prisma.question.groupBy({ by: ["dsaSection", "active"], where: { dsaVariant: v }, _count: true }),
    prisma.candidateVariant.groupBy({ by: ["variant"], where: theirs, _count: true }),
    prisma.candidateVariant.findMany({
      where: { variant: v, ...theirs },
      orderBy: { createdAt: "asc" },
      include: {
        user: {
          select: {
            id: true, name: true, loginId: true, email: true,
            attempts: { where: { AND: [mayShow], assessment: { kind: "DSA_LLD" }, replacedAt: null }, orderBy: { startedAt: "desc" }, take: 1, select: { id: true, status: true, subjectScores: true, combinedScore: true, assessment: { select: { title: true } } } },
          },
        },
      },
    }),
  ]);
  const count = (x: number) => perVariant.find((p) => p.variant === x)?._count ?? 0;
  const done = people.filter((p) => ["SUBMITTED", "AUTO_SUBMITTED"].includes(p.user.attempts[0]?.status ?? "")).length;
  const cols = resultSections(people.map((p) => p.user.attempts[0]?.subjectScores));
  const firstLine = (s: string) => s.split("\n")[0].slice(0, 140);
  const cnt = (k: string, active?: boolean) => sectionCounts.filter((c) => c.dsaSection === k && (active === undefined || c.active === active)).reduce((a, c) => a + c._count, 0);
  const total = cnt(sec);
  const href = (p: Record<string, string | number>) => `?${new URLSearchParams({ v: String(v), s: sec, ...Object.fromEntries(Object.entries(p).map(([k, x]) => [k, String(x)])) })}`;

  return (
    <>
      <PageHeader kicker="Question bank" title="DSA + LLD" subtitle="Three fixed variants. Each candidate takes one, for good." actions={<Link href="/console/questions" className="btn-outline">All questions</Link>} />
      <nav aria-label="Variants" className="mb-6 grid gap-3 sm:grid-cols-3">
        {DSA_VARIANTS.map((x) => (
          <Link key={x} href={`?v=${x}`} aria-current={x === v ? "page" : undefined} className={`card p-4 transition hover:shadow-lift ${x === v ? "ring-2 ring-brand-400" : ""}`}>
            <div className="font-display text-lg font-semibold">Test {x}</div>
            {tests && <div className="text-sm text-ink-500">{count(x)} {count(x) === 1 ? "candidate" : "candidates"}</div>}
          </Link>
        ))}
      </nav>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
        <Card
          title={<span className="flex flex-wrap items-center gap-2">{DSA_SECTION[sec].label} <Badge>{sec === "HARD_DSA" ? "not on new papers" : "4 points each"}</Badge></span>}
          action={<Link href={`/console/questions?cat=${sec}&t=${v}`} className="text-xs font-semibold text-brand-600">Filter in question bank →</Link>}
          pad={false}
        >
          <nav aria-label="Sections" className="flex flex-wrap gap-2 border-b border-ink-100 px-5 py-3">
            {DSA_SECTIONS.map((x) => (
              <Link key={x.key} href={`?${new URLSearchParams({ v: String(v), s: x.key })}`} aria-current={x.key === sec ? "page" : undefined} className={x.key === sec ? "btn-dark btn-sm" : "btn-outline btn-sm"}>
                {x.label} · {cnt(x.key, true)}/{cnt(x.key)} active
              </Link>
            ))}
          </nav>
          {questions.length === 0 ? (
            <div className="p-5"><Empty title="No questions in this section" body="Questions you add to this section appear here." /></div>
          ) : (
            <ul className="divide-y divide-ink-100 text-sm">
              {questions.map((q) => (
                <li key={q.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <span><span className="font-mono text-xs text-ink-400">{q.code}</span> {firstLine(q.stem)}{q.source !== "GENERATED" && <Badge className="ml-2">hand-written</Badge>}{!q.active && <Badge className="ml-2" tone="red">inactive</Badge>}</span>
                  <Link href={`/console/questions/${q.id}`} className="shrink-0 text-xs font-semibold text-brand-600">Open →</Link>
                </li>
              ))}
            </ul>
          )}
          {total > PAGE && (
            <div className="flex items-center justify-between border-t border-ink-100 px-5 py-3 text-sm">
              <span className="text-ink-500">Page {page} of {Math.ceil(total / PAGE)}</span>
              <span className="flex gap-2">
                {page > 1 && <Link className="btn-outline btn-sm" href={href({ page: page - 1 })}>← Previous</Link>}
                {page * PAGE < total && <Link className="btn-outline btn-sm" href={href({ page: page + 1 })}>Next →</Link>}
              </span>
            </div>
          )}
        </Card>

        {tests && <Card title={`Candidates on Test ${v} · ${done} of ${people.length} finished`} pad={false}>
          {people.length === 0 ? (
            <div className="p-5"><Empty title="No one on this variant yet" body="Candidates get a variant when HR picks one or at their first login to an open DSA + LLD test." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Candidate</th><th>Set by</th><th>Status</th>{cols.map((s) => <th key={s.key} className="text-right">{s.label}</th>)}<th className="text-right">Total</th></tr></thead>
                <tbody>
                  {people.map((p) => {
                    const at = p.user.attempts[0];
                    const ss = (at?.subjectScores ?? {}) as Partial<SubjectScores>;
                    return (
                      <tr key={p.id}>
                        <td><Link href={`/console/candidates/${p.user.id}`} className="font-semibold hover:underline">{p.user.name}</Link><div className="text-xs text-ink-400">{p.user.loginId ?? p.user.email}</div></td>
                        <td className="text-xs text-ink-500">{p.source === "HR" ? "HR" : "Auto"}</td>
                        <td>{at ? <Link href={`/console/attempts/${at.id}`} title={at.assessment.title}><Badge tone={statusTone(at.status)}>{at.status.replace("_", " ").toLowerCase()}</Badge></Link> : <span className="text-xs text-ink-400">Not started</span>}</td>
                        {cols.map((s) => <td key={s.key} className="text-right tabular-nums">{ss[s.key] ? `${ss[s.key]!.score}/${ss[s.key]!.max}` : "—"}</td>)}
                        <td className="text-right font-semibold tabular-nums">{at?.combinedScore ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>}
      </div>
    </>
  );
}
