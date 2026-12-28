import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { collegeScope, requireRole } from "@/lib/auth";
import { CONSOLE_ROLES, isHiringAdmin, isTeamRole } from "@/lib/access";
import { isTeamMember, loadCandidateView, teamAssessmentIds } from "@/lib/access-server";
import { loadComments } from "@/lib/comments-server";
import { CommentThread } from "@/components/CommentThread";
import { notThroughOpening } from "@/lib/drive-access";
import { EVENT_RULES } from "@/lib/engine/config";
import { CATEGORY_LABEL, type Category } from "@/lib/bank/types";
import { aiEnabled } from "@/lib/ai";
import { iqBand } from "@/lib/engine/scoring";
import type { AttemptItem } from "@/lib/engine/select";
import type { SubjectScores } from "@/lib/engine/subjects";
import { ActionButton } from "@/components/forms";
import { Badge, Bar, Card, PageHeader, Stat, fmtDate, statusTone } from "@/components/ui";
import { RetestOne } from "@/components/RetestPanel";
import { toIstInput } from "@/lib/time";
import { extendAttempt, generateProctorSummary, invalidateAttempt, reviewEvent, terminateAttempt } from "../../actions";

export const dynamic = "force-dynamic";

export default async function AttemptReview({ params }: { params: { id: string } }) {
  const u = await requireRole(...CONSOLE_ROLES);
  // Team roles see scores and integrity only: no events, snapshots, identity photo, AI summary or actions (DESIGN §3).
  const team = isTeamRole(u);
  const at = await prisma.attempt.findUnique({
    where: { id: params.id },
    omit: { identityPhoto: team, aiProctorSummary: team, ipAddress: team, userAgent: team },
    include: {
      candidate: { include: { college: true } },
      assessment: { select: { id: true, title: true, durationMinutes: true } },
    },
  });
  if (!at) notFound();
  if (team) {
    if (!(await isTeamMember(u.id, at.assessmentId))) notFound();
  } else {
    const scope = collegeScope(u);
    if (scope && !(await prisma.attempt.count({ where: { AND: [{ id: at.id }, await notThroughOpening(scope)] } }))) notFound();
  }
  // Comments: staff with the "full" candidate view only (never College Admins).
  const showComments = (await loadCandidateView(u, at.candidateId)) === "full";
  const thread = showComments ? await loadComments(u, { candidateId: at.candidateId, attemptId: at.id }, { take: 200 }, team ? await teamAssessmentIds(u.id) : undefined) : null;
  // Never loaded for team roles (proctoring events and snapshots are admin-only).
  const events = team ? [] : await prisma.proctorEvent.findMany({ where: { attemptId: at.id }, orderBy: { createdAt: "asc" }, include: { reviewedBy: { select: { name: true } } } });
  const flags = events.filter((e) => e.severity !== "INFO");
  const snapshots = events.filter((e) => e.snapshot);
  const purged = at.proctorPurgedAt ? `Deleted on ${fmtDate(at.proctorPurgedAt)} by the proctoring data setting.` : null;
  const cs = (at.categoryScores ?? {}) as Record<string, { correct: number; total: number; accuracy: number }>;
  const live = at.status === "IN_PROGRESS";
  const iqTotal = (at.items as unknown as AttemptItem[]).filter((i) => !i.s).length;
  const ss = Object.values((at.subjectScores ?? {}) as Partial<SubjectScores>) as SubjectScores[string][]; // absent on attempts finalized before subjects

  return (
    <>
      <PageHeader
        kicker={<Link href={`/console/assessments/${at.assessment.id}?tab=results`} className="hover:underline">{at.assessment.title}</Link>}
        title={<Link href={`/console/candidates/${at.candidate.id}`} className="hover:underline">{at.candidate.name}</Link>}
        subtitle={`${team ? "" : `${at.candidate.email ?? "—"} · `}${at.candidate.college?.name ?? ""} · ${at.candidate.department ?? "—"} · batch ${at.candidate.batch ?? "—"}`}
        actions={
          <>
            <Badge tone={statusTone(at.status)} className="text-xs">{at.status.replace("_", " ")}</Badge>
            {!team && <>
            {live && <ActionButton className="btn-outline" action={extendAttempt.bind(null, at.id, 5)} confirm="Give this candidate 5 extra minutes?">+5 min</ActionButton>}
            {live && <ActionButton className="btn-danger" action={terminateAttempt.bind(null, at.id)} confirm="Terminate this live attempt now? It will be scored on answers so far.">Terminate</ActionButton>}
            {!live && at.status !== "INVALIDATED" && <ActionButton className="btn-danger" action={invalidateAttempt.bind(null, at.id, true)} confirm="Invalidate this result? It will be removed from rankings and hidden from the candidate.">Invalidate result</ActionButton>}
            {at.status === "INVALIDATED" && <ActionButton className="btn-outline" action={invalidateAttempt.bind(null, at.id, false)} confirm="Reinstate this result?">Reinstate</ActionButton>}
            </>}
          </>
        }
      />
      {at.replacedAt && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Replaced by re-test on {fmtDate(at.replacedAt)}. This attempt no longer counts in results; it is kept as history.</p>}
      {isHiringAdmin(u) && !live && !at.replacedAt && (
        <Card title="Re-test" className="mb-4">
          <RetestOne assessmentId={at.assessmentId} userId={at.candidateId} defaultUntil={toIstInput(new Date(Date.now() + 24 * 3600_000))} minUntil={toIstInput(new Date())} maxUntil={toIstInput(new Date(Date.now() + 30 * 24 * 3600_000))} />
        </Card>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Estimated IQ" value={at.iq ?? "—"} hint={at.iq ? `${iqBand(at.iq).label} · norm percentile ${at.normPercentile}` : iqTotal === 0 ? "No IQ questions in this test" : "Not yet scored"} />
        <Stat label="Correct" value={at.correctCount !== null && iqTotal > 0 ? `${at.correctCount}/${iqTotal}` : "—"} tone="ink" hint={at.accuracy !== null && iqTotal > 0 ? `${Math.round((at.accuracy ?? 0) * 100)}% accuracy` : ""} />
        <Stat label="Integrity" value={at.integrityScore} tone={at.integrityScore >= 80 ? "mint" : at.integrityScore >= 55 ? "amber" : "rose"} hint={`${at.violationCount} counted flag(s)`} />
        <Stat label="Timing" value={<span className="text-xl">{at.submittedAt ? `${Math.round((at.submittedAt.getTime() - at.startedAt.getTime()) / 60000)} min` : "in progress"}</span>} tone="ink" hint={`Started ${fmtDate(at.startedAt)} · deadline ${fmtDate(at.deadlineAt)}`} />
      </div>
      {at.terminationReason && <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{at.terminationReason}</p>}

      <div className="mt-8 grid gap-6 xl:grid-cols-[1fr_1.3fr]">
        <div className="space-y-6">
          {!team && <>
          <Card title="Identity verification">
            {at.identityPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={at.identityPhoto} alt="Identity capture" className="w-full max-w-xs rounded-xl border border-ink-100" />
            ) : (
              <p className="text-sm text-ink-500">{purged ?? "No identity photo captured."}</p>
            )}
            <div className="mt-3 text-xs text-ink-500">IP {at.ipAddress ?? "—"} · {at.userAgent?.slice(0, 90) ?? ""}</div>
          </Card>
          <Card title="AI proctoring summary" action={<ActionButton action={generateProctorSummary.bind(null, at.id)}>{at.aiProctorSummary ? "Regenerate" : "Generate"}</ActionButton>}>
            <p className="text-sm leading-relaxed text-ink-700">{at.aiProctorSummary ?? "Generate a neutral summary of the proctoring timeline to speed up review."}</p>
            {!(await aiEnabled()) && <p className="mt-2 text-xs text-ink-400">AI isn’t set up, so a rule-based summary is used.</p>}
          </Card>
          </>}
          {thread && (
            <Card title="Comments on this attempt" pad={false}>
              <CommentThread candidateId={at.candidateId} fixedAttemptId={at.id} comments={thread.rows} />
            </Card>
          )}
          {ss.length > 0 && (
            <Card title="Subject scores">
              <ul className="space-y-3">
                {ss.map((v) => (
                  <li key={v.name}>
                    <div className="mb-1 flex items-center justify-between text-xs"><span className="font-medium">{v.name}</span><span className="tabular-nums text-ink-500">{v.score}/{v.max} · {Math.round(v.percent)}%{v.passed !== null && (v.passed ? " · pass" : " · fail")}</span></div>
                    <Bar value={v.percent} tone={v.passed === false ? "rose" : "mint"} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {Object.keys(cs).length > 0 && (
            <Card title="Domain breakdown">
              <ul className="space-y-3">
                {Object.entries(cs).map(([c, v]) => (
                  <li key={c}>
                    <div className="mb-1 flex justify-between text-xs"><span className="font-medium">{CATEGORY_LABEL[c as Category]}</span><span className="tabular-nums text-ink-500">{v.correct}/{v.total}</span></div>
                    <Bar value={v.accuracy * 100} tone={v.accuracy >= 0.7 ? "mint" : v.accuracy >= 0.4 ? "brand" : "amber"} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        {!team && <div className="space-y-6">
          <Card title={`Proctoring flags (${flags.length})`} pad={false}>
            {flags.length === 0 ? (
              <p className="p-5 text-sm text-ink-500">{purged ?? "No flags raised."}</p>
            ) : (
              <ul className="max-h-[520px] divide-y divide-ink-100 overflow-y-auto">
                {flags.map((e) => (
                  <li key={e.id} className="flex gap-4 px-5 py-3">
                    {e.snapshot ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={e.snapshot} alt="" className="h-14 w-20 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <div className="h-14 w-20 shrink-0 rounded-lg bg-ink-50" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={statusTone(e.severity)}>{e.severity}</Badge>
                        <span className="text-sm font-semibold">{EVENT_RULES[e.type]?.label ?? e.type}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-ink-400">{fmtDate(e.createdAt)} · {e.message}</div>
                      {e.reviewStatus !== "PENDING" && <div className="mt-1 text-xs text-ink-500">{e.reviewStatus.toLowerCase()} by {e.reviewedBy?.name}</div>}
                    </div>
                    {e.reviewStatus === "PENDING" && (
                      <div className="flex shrink-0 flex-col gap-1">
                        <ActionButton className="btn-outline btn-sm" action={reviewEvent.bind(null, e.id, "CONFIRMED")}>Confirm</ActionButton>
                        <ActionButton className="btn-ghost btn-sm" action={reviewEvent.bind(null, e.id, "DISMISSED")}>Dismiss</ActionButton>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={`Webcam snapshots (${snapshots.length})`}>
            {snapshots.length === 0 ? (
              <p className="text-sm text-ink-500">{purged ?? "No snapshots recorded."}</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
                {snapshots.slice(-40).map((e) => (
                  <figure key={e.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={e.snapshot!} alt={e.type} className={`aspect-[4/3] w-full rounded-lg object-cover ring-2 ${e.severity === "INFO" ? "ring-transparent" : "ring-rose-400"}`} />
                    <figcaption className="mt-1 truncate text-[10px] text-ink-400">{e.createdAt.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} · {e.type.toLowerCase()}</figcaption>
                  </figure>
                ))}
              </div>
            )}
          </Card>
        </div>}
      </div>
      {!team && <p className="mt-6 text-xs text-ink-400">Integrity flags come from automated signals and may include false positives. Confirm or dismiss each flag after reviewing snapshots, then decide whether to invalidate the result.</p>}
    </>
  );
}
