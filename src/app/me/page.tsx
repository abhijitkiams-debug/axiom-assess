import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { assessmentsForCandidate, sweepExpired, windowState } from "@/lib/engine/attempt";
import { parseProctoring } from "@/lib/engine/config";
import { overallSubjectPct } from "@/lib/engine/subjects";
import { totalQuestions } from "@/lib/subjects";
import { Badge, Empty, fmtDate, statusTone } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Subject-only tests have no IQ; show the overall subject percentage instead. */
function headlinePct(scores: unknown) {
  const p = overallSubjectPct(scores as Record<string, { score: number; max: number }> | null);
  return p === null ? "—" : `${Math.round(p)}%`;
}

export default async function CandidateHome() {
  const u = await requireRole("CANDIDATE");
  await sweepExpired();
  const list = await assessmentsForCandidate(u.id);
  const todo = list.filter((a) => !a.attempts[0] || a.attempts[0].status === "IN_PROGRESS").filter((a) => windowState(a) !== "closed" || a.attempts[0]?.status === "IN_PROGRESS");
  const done = list.filter((a) => a.attempts[0] && a.attempts[0].status !== "IN_PROGRESS");
  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <div className="kicker mb-2">Candidate portal</div>
      <h1 className="font-display text-4xl font-semibold tracking-tight">Hello, {u.name.split(" ")[0]}.</h1>
      <p className="mt-2 text-ink-500">Your assigned assessments and results.</p>

      <h2 className="mb-4 mt-10 text-sm font-semibold uppercase tracking-wider text-ink-500">Assigned to you</h2>
      {todo.length === 0 ? (
        <Empty title="Nothing to take right now" body="When your institution assigns an assessment, it will appear here." />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {todo.map((a) => {
            const w = windowState(a);
            const p = parseProctoring(a.proctoring);
            const inProgress = a.attempts[0]?.status === "IN_PROGRESS";
            return (
              <article key={a.id} className="card flex flex-col p-6">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-xl font-semibold leading-snug">{a.title}</h3>
                  {inProgress ? <Badge tone="brand">in progress</Badge> : <Badge tone={statusTone(w)}>{w}</Badge>}
                </div>
                <p className="mt-2 text-sm text-ink-500">{a.description}</p>
                <dl className="mt-5 grid grid-cols-3 gap-3 rounded-xl bg-ink-50 p-4 text-center">
                  <div><dt className="text-[11px] uppercase tracking-wider text-ink-400">Questions</dt><dd className="font-display text-xl font-semibold">{totalQuestions(a.questionCount, a.subjectMix)}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-wider text-ink-400">Minutes</dt><dd className="font-display text-xl font-semibold">{a.durationMinutes}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-wider text-ink-400">Proctoring</dt><dd className="mt-1 text-xs font-semibold">{[p.webcam && "Cam", p.microphone && "Mic", p.fullscreen && "Full-screen"].filter(Boolean).join(" · ") || "Light"}</dd></div>
                </dl>
                <div className="mt-5 flex items-center justify-between gap-3">
                  <span className="text-xs text-ink-500">{w === "upcoming" ? `Opens ${fmtDate(a.startsAt)}` : `Closes ${fmtDate(a.endsAt)}`}</span>
                  {inProgress ? (
                    <Link href={`/me/assessments/${a.id}`} className="btn-primary">Resume</Link>
                  ) : w === "open" ? (
                    <Link href={`/me/assessments/${a.id}`} className="btn-primary">Begin</Link>
                  ) : (
                    <span className="btn-outline pointer-events-none opacity-60">Not open yet</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <h2 className="mb-4 mt-12 text-sm font-semibold uppercase tracking-wider text-ink-500">Completed</h2>
      {done.length === 0 ? (
        <p className="text-sm text-ink-500">No completed assessments yet.</p>
      ) : (
        <div className="card divide-y divide-ink-100">
          {done.map((a) => {
            const at = a.attempts[0];
            const visible = a.resultsPublished && at.status !== "INVALIDATED" && at.status !== "TERMINATED";
            return (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div>
                  <div className="font-semibold">{a.title}</div>
                  <div className="text-xs text-ink-400">Submitted {fmtDate(at.submittedAt)}</div>
                </div>
                <div className="flex items-center gap-3">
                  {at.status === "TERMINATED" || at.status === "INVALIDATED" ? (
                    <Badge tone="red">{at.status.toLowerCase()}</Badge>
                  ) : visible ? (
                    <>
                      <span className="font-display text-2xl font-semibold">{at.iq ?? headlinePct(at.subjectScores)}</span>
                      <Link className="btn-dark btn-sm" href={`/me/results/${at.id}`}>View results</Link>
                    </>
                  ) : (
                    <Badge tone="amber">Results pending publication</Badge>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
