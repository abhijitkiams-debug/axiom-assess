import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { rankings, type AnswerMap } from "@/lib/engine/attempt";
import { iqBand } from "@/lib/engine/scoring";
import { CATEGORY_LABEL, type Category, type QOption } from "@/lib/bank/types";
import type { AttemptItem } from "@/lib/engine/select";
import { DSA_SECTIONS, isDsaSection } from "@/lib/engine/dsa";
import { overallSubjectPct, type SubjectScores } from "@/lib/engine/subjects";
import ProfileCard from "@/components/ProfileCard";
import QuestionView from "@/components/QuestionView";
import { Bar, Badge } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Bell curve with the candidate's position marked. */
function BellCurve({ iq }: { iq: number }) {
  const W = 520, H = 150;
  const x = (v: number) => ((v - 55) / 90) * W;
  const pts = Array.from({ length: 91 }, (_, i) => {
    const v = 55 + i;
    const y = Math.exp(-0.5 * ((v - 100) / 15) ** 2);
    return `${x(v).toFixed(1)},${(H - 20 - y * (H - 40)).toFixed(1)}`;
  });
  const cx = x(Math.max(55, Math.min(145, iq)));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Your score, ${iq}, on the IQ scale, where 100 is average`}>
      <polygon points={`0,${H - 20} ${pts.join(" ")} ${W},${H - 20}`} fill="#EEF0FF" />
      <polyline points={pts.join(" ")} fill="none" stroke="#7F80FA" strokeWidth="2" />
      {[70, 85, 100, 115, 130].map((v) => (
        <g key={v}><line x1={x(v)} x2={x(v)} y1={H - 20} y2={H - 15} stroke="#8A91AE" /><text x={x(v)} y={H - 3} fontSize="10" textAnchor="middle" fill="#5B6387">{v}</text></g>
      ))}
      <line x1={cx} x2={cx} y1={14} y2={H - 20} stroke="#0C1124" strokeWidth="2" strokeDasharray="3 3" />
      <circle cx={cx} cy={14} r={5} fill="#5144E4" />
      <text x={cx} y={9} dy={-2} fontSize="11" fontWeight="700" textAnchor={cx > W - 40 ? "end" : cx < 40 ? "start" : "middle"} fill="#0C1124">You · {iq}</text>
    </svg>
  );
}

export default async function ResultPage({ params, searchParams }: { params: { id: string }; searchParams: { auto?: string } }) {
  const u = await requireRole("CANDIDATE");
  const at = await prisma.attempt.findUnique({ where: { id: params.id }, include: { assessment: true, candidate: { select: { collegeId: true } } } });
  if (!at || at.candidateId !== u.id || at.replacedAt) notFound(); // retest: a replaced result is hidden from the student

  const header = (
    <div className="mb-8">
      <Link href="/me" className="text-sm text-ink-500 hover:text-ink-800">← Home</Link>
      <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight">{at.assessment.title}</h1>
    </div>
  );

  if (at.status === "IN_PROGRESS") {
    return <main className="mx-auto max-w-3xl px-5 py-10">{header}<div className="card p-8 text-center"><p>You haven&apos;t finished this test yet.</p><Link className="btn-primary mt-4" href={`/me/assessments/${at.assessmentId}`}>Continue test</Link></div></main>;
  }
  if (at.status === "TERMINATED" || at.status === "INVALIDATED") {
    return <main className="mx-auto max-w-3xl px-5 py-10">{header}<div className="card p-8"><Badge tone="red">{at.status === "TERMINATED" ? "Ended early" : "Not counted"}</Badge><p className="mt-4 text-ink-700">{at.terminationReason ?? "This test was closed after a review by the hiring team."}</p><p className="mt-2 text-sm text-ink-500">Think this is a mistake? Contact the hiring team that invited you.</p></div></main>;
  }
  if (!at.assessment.resultsPublished) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-10">
        {header}
        <div className="card p-10 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-2xl text-emerald-600">✓</div>
          <h2 className="font-display text-2xl font-semibold">{searchParams.auto ? "Time\u2019s up. Your answers are in." : "Your answers are in"}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-500">Thank you for your time. Your results will appear here, and on your home page, when the hiring team shares them.</p>
        </div>
      </main>
    );
  }

  const ranks = await rankings(at.assessmentId);
  const mine = ranks.find((r) => r.id === at.id);
  const myCollege = await rankings(at.assessmentId, at.candidate.collegeId ? { collegeId: at.candidate.collegeId } : {});
  const myCollegeRank = myCollege.find((r) => r.id === at.id);
  const iq = at.iq ?? 100;
  const band = iqBand(iq);
  const cs = (at.categoryScores ?? {}) as Record<string, { correct: number; total: number; accuracy: number }>;
  const total = (at.items as unknown as AttemptItem[]).filter((i) => !i.s).length;
  const hasIq = at.iq !== null; // null on subject-only tests
  const subjectList = Object.values((at.subjectScores ?? {}) as Partial<SubjectScores>) as SubjectScores[string][]; // absent on older attempts
  const overall = overallSubjectPct(at.subjectScores as SubjectScores | null);
  const dsa = (at.items as unknown as AttemptItem[]).some((i) => isDsaSection(i.s)); // dsa-lld: the exact total out of 100
  if (dsa) subjectList.sort((x, y) => DSA_SECTIONS.findIndex((s) => s.label === x.name) - DSA_SECTIONS.findIndex((s) => s.label === y.name)); // jsonb does not keep key order

  let review: { id: string; stem: string; figure: unknown; options: QOption[]; answer: string; explanation: string; mine: string | null }[] = [];
  // BR-008: subject questions (items with `s`) never reach candidates, not even in review; only IQ items are reviewed.
  const hiddenSubject = at.assessment.showReview && (at.items as unknown as AttemptItem[]).some((i) => i.s);
  if (at.assessment.showReview) {
    const items = (at.items as unknown as AttemptItem[]).filter((i) => !i.s);
    const qs = await prisma.question.findMany({ where: { id: { in: items.map((i) => i.q) } } });
    const answers = (at.answers ?? {}) as AnswerMap;
    review = items.map((it) => {
      const q = qs.find((x) => x.id === it.q)!;
      const opts = q.options as unknown as QOption[];
      return { id: q.id, stem: q.stem, figure: q.figure, options: it.o.map((o) => opts.find((x) => x.id === o)!), answer: it.k ?? q.answer, explanation: q.explanation, mine: answers[q.id]?.a ?? null };
    });
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      {header}
      <section className="card overflow-hidden">
        <div className="grid md:grid-cols-[1fr_1.3fr]">
          <div className="relative bg-ink-900 p-8 text-white">
            <div className="grain absolute inset-0" />
            <div className="relative">
              <div className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-300">{hasIq ? "Estimated IQ" : "Overall score"}</div>
              <div className="mt-2 font-display text-8xl font-semibold leading-none tracking-tight">{hasIq ? iq : dsa && at.combinedScore !== null ? <>{at.combinedScore}<span className="text-3xl text-ink-400"> / 100</span></> : overall === null ? "—" : `${Math.round(overall)}%`}</div>
              {hasIq && <div className="mt-3 inline-flex rounded-full bg-white/10 px-3 py-1 text-sm font-semibold">{band.label}</div>}
              <dl className="mt-8 grid grid-cols-2 gap-4 text-sm">
                {hasIq && <div><dt className="text-ink-400">Percentile</dt><dd className="mt-1 font-display text-2xl font-semibold">{at.normPercentile}</dd></div>}
                {hasIq && <div><dt className="text-ink-400">Correct</dt><dd className="mt-1 font-display text-2xl font-semibold">{at.correctCount}/{total}</dd></div>}
                {mine && <div><dt className="text-ink-400">Overall rank</dt><dd className="mt-1 font-display text-2xl font-semibold">{mine.rank}<span className="text-base text-ink-400"> / {mine.cohortSize}</span></dd></div>}
                {myCollegeRank && <div><dt className="text-ink-400">Organisation rank</dt><dd className="mt-1 font-display text-2xl font-semibold">{myCollegeRank.rank}<span className="text-base text-ink-400"> / {myCollegeRank.cohortSize}</span></dd></div>}
              </dl>
            </div>
          </div>
          <div className="p-8">
            {hasIq && <BellCurve iq={iq} />}
            {hasIq && <p className="mt-4 text-xs leading-relaxed text-ink-500">Your score comes from which questions you got right, weighted by how hard each one was. It uses the standard IQ scale: 100 is average, and most people score between 85 and 115. It can be off by about 6 points either way. It reflects this one sitting, and it is not a medical assessment.</p>}
            {subjectList.length > 0 && (
              <ul className="space-y-4">
                {subjectList.map((v) => (
                  <li key={v.name}>
                    <div className="mb-1 flex items-center justify-between text-sm"><span className="font-medium">{v.name}</span><span className="tabular-nums text-ink-500">{v.score}/{v.max} · {Math.round(v.percent)}%{v.passed !== null && (v.passed ? " · pass" : " · fail")}</span></div>
                    <Bar value={v.percent} tone={v.passed === false ? "amber" : "mint"} />
                  </li>
                ))}
              </ul>
            )}
            {at.assessment.certificateEnabled && <Link href={`/me/certificate/${at.id}`} className="btn-dark mt-6">Download certificate</Link>}
          </div>
        </div>
      </section>

      <div className="mt-6 grid gap-6 md:grid-cols-[1.2fr_1fr]">
        {Object.keys(cs).length > 0 && <div className="card p-6">
          <div className="kicker mb-4">By area</div>
          <ul className="space-y-4">
            {Object.entries(cs).sort((a, b) => b[1].accuracy - a[1].accuracy).map(([c, v]) => (
              <li key={c}>
                <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{CATEGORY_LABEL[c as Category]}</span><span className="tabular-nums text-ink-500">{v.correct}/{v.total}</span></div>
                <Bar value={v.accuracy * 100} tone={v.accuracy >= 0.7 ? "mint" : v.accuracy >= 0.4 ? "brand" : "amber"} />
              </li>
            ))}
          </ul>
        </div>}
        {hasIq && <ProfileCard attemptId={at.id} initial={at.aiProfile} />}
      </div>

      {(review.length > 0 || hiddenSubject) && (
        <section className="mt-10">
          <h2 className="mb-4 font-display text-2xl font-semibold">Your answers</h2>
          {hiddenSubject && <p className="mb-4 text-sm text-ink-500">{dsa ? "Test questions aren\u2019t shown here." : "Subject questions aren\u2019t shown here."}</p>}
          <div className="space-y-4">
            {review.map((r, i) => (
              <div key={r.id} className="card p-6">
                <div className="mb-3 flex items-center gap-2"><span className="font-display text-lg font-semibold">{i + 1}.</span>{r.mine === r.answer ? <Badge tone="green">Correct</Badge> : r.mine ? <Badge tone="red">You chose {String.fromCharCode(65 + r.options.findIndex((o) => o.id === r.mine))}</Badge> : <Badge>Not answered</Badge>}</div>
                <QuestionView id={`rv-${r.id}`} stem={r.stem} figure={r.figure} options={r.options.map((o, k) => ({ ...o, id: o.id, text: o.text ? `${String.fromCharCode(65 + k)}. ${o.text}` : undefined }))} answer={r.answer} compact />
                <p className="mt-3 text-sm text-ink-600"><b>Why:</b> {r.explanation}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
