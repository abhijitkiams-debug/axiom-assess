import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { HIRING_ROLES } from "@/lib/access";
import { DSA_SECTIONS, DSA_VARIANTS } from "@/lib/engine/dsa";
import type { SubjectScores } from "@/lib/engine/subjects";
import { Badge, Card, Empty, PageHeader, statusTone } from "@/components/ui";

export const dynamic = "force-dynamic";

/** dsa-lld FR-8: each variant's questions by section, and who sits it with how they did. */
export default async function DsaVariants({ searchParams }: { searchParams: { v?: string } }) {
  await requireRole(...HIRING_ROLES);
  const v = DSA_VARIANTS.find((x) => String(x) === searchParams.v) ?? 1;
  const [questions, perVariant, people] = await Promise.all([
    prisma.question.findMany({ where: { dsaVariant: v }, orderBy: { code: "asc" }, select: { id: true, code: true, stem: true, dsaSection: true, active: true } }),
    prisma.candidateVariant.groupBy({ by: ["variant"], _count: true }),
    prisma.candidateVariant.findMany({
      where: { variant: v },
      orderBy: { createdAt: "asc" },
      include: {
        user: {
          select: {
            id: true, name: true, loginId: true, email: true,
            attempts: { where: { assessment: { kind: "DSA_LLD" } }, orderBy: { startedAt: "desc" }, take: 1, select: { id: true, status: true, subjectScores: true, combinedScore: true, assessment: { select: { title: true } } } },
          },
        },
      },
    }),
  ]);
  const count = (x: number) => perVariant.find((p) => p.variant === x)?._count ?? 0;
  const done = people.filter((p) => ["SUBMITTED", "AUTO_SUBMITTED"].includes(p.user.attempts[0]?.status ?? "")).length;
  const firstLine = (s: string) => s.split("\n")[0].slice(0, 140);

  return (
    <>
      <PageHeader kicker="Question bank" title="DSA + LLD" subtitle="Three fixed variants. Each candidate sits one, for good." actions={<Link href="/console/questions" className="btn-outline">All questions</Link>} />
      <nav aria-label="Variants" className="mb-6 grid gap-3 sm:grid-cols-3">
        {DSA_VARIANTS.map((x) => (
          <Link key={x} href={`?v=${x}`} aria-current={x === v ? "page" : undefined} className={`card p-4 transition hover:shadow-lift ${x === v ? "ring-2 ring-brand-400" : ""}`}>
            <div className="font-display text-lg font-semibold">Test {x}</div>
            <div className="text-sm text-ink-500">{count(x)} {count(x) === 1 ? "candidate" : "candidates"}</div>
          </Link>
        ))}
      </nav>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
        <div className="space-y-6">
          {DSA_SECTIONS.map((s) => {
            const qs = questions.filter((q) => q.dsaSection === s.key);
            const active = qs.filter((q) => q.active).length;
            return (
              <Card key={s.key} title={<span className="flex items-center gap-2">{s.label} <Badge>{s.points} points</Badge>{active < 6 && <Badge tone="amber">{active}/6 active</Badge>}</span>} pad={false}>
                {qs.length === 0 ? (
                  <div className="p-5"><Empty title="No questions in this section" /></div>
                ) : (
                  <ul className="divide-y divide-ink-100 text-sm">
                    {qs.map((q) => (
                      <li key={q.id} className="flex items-start justify-between gap-3 px-5 py-3">
                        <span><span className="font-mono text-xs text-ink-400">{q.code}</span> {firstLine(q.stem)}{!q.active && <Badge className="ml-2" tone="red">inactive</Badge>}</span>
                        <Link href={`/console/questions/${q.id}`} className="shrink-0 text-xs font-semibold text-brand-600">Open →</Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>

        <Card title={`Candidates on Test ${v} · ${done} of ${people.length} finished`} pad={false}>
          {people.length === 0 ? (
            <div className="p-5"><Empty title="No one on this variant yet" body="Candidates get a variant when HR picks one or at their first login to an open DSA + LLD test." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Candidate</th><th>Set by</th><th>Status</th>{DSA_SECTIONS.map((s) => <th key={s.key} className="text-right">{s.label}</th>)}<th className="text-right">Total</th></tr></thead>
                <tbody>
                  {people.map((p) => {
                    const at = p.user.attempts[0];
                    const ss = (at?.subjectScores ?? {}) as Partial<SubjectScores>;
                    return (
                      <tr key={p.id}>
                        <td><Link href={`/console/candidates/${p.user.id}`} className="font-semibold hover:underline">{p.user.name}</Link><div className="text-xs text-ink-400">{p.user.loginId ?? p.user.email}</div></td>
                        <td className="text-xs text-ink-500">{p.source === "HR" ? "HR" : "Auto"}</td>
                        <td>{at ? <Link href={`/console/attempts/${at.id}`} title={at.assessment.title}><Badge tone={statusTone(at.status)}>{at.status.replace("_", " ").toLowerCase()}</Badge></Link> : <span className="text-xs text-ink-400">Not started</span>}</td>
                        {DSA_SECTIONS.map((s) => <td key={s.key} className="text-right tabular-nums">{ss[s.key] ? `${ss[s.key]!.score}/${ss[s.key]!.max}` : "—"}</td>)}
                        <td className="text-right font-semibold tabular-nums">{at?.combinedScore ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
