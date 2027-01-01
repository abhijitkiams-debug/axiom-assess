import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { assessmentsForCandidate, sweepExpired, windowState } from "@/lib/engine/attempt";
import { parseProctoring } from "@/lib/engine/config";
import { overallSubjectPct } from "@/lib/engine/subjects";
import { myPapers, papersOf } from "@/lib/field/papers";
import { totalQuestions } from "@/lib/subjects";
import { missingOf, myJoining } from "@/lib/offers/joining";
import { candidateOffer } from "@/lib/offers/offers";
import { OFFER_LABEL } from "@/lib/offers/terms";
import { companyToday, viewerFor } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { keepAsks } from "@/lib/openings/closing";
import KeepAsk from "@/components/KeepAsk";
import { Badge, Empty, fmtDate, statusTone } from "@/components/ui";
import YourInterviews from "@/components/YourInterviews";
import { mine } from "@/lib/interview-times/mine";
import { answerKept, answerMyInterview, myOtherTimes } from "./actions";

export const dynamic = "force-dynamic";

/** Subject-only tests have no IQ; show the overall subject percentage instead. */
function headlinePct(scores: unknown) {
  const p = overallSubjectPct(scores as Record<string, { score: number; max: number }> | null);
  return p === null ? "—" : `${Math.round(p)}%`;
}

export default async function CandidateHome() {
  const u = await requireRole("CANDIDATE");
  await sweepExpired();
  const [list, offer, asks, interviews] = await Promise.all([assessmentsForCandidate(u.id), companyToday().then((today) => candidateOffer(u.id, today)), keepAsks({ userId: u.id }), mine({ candidate: u.id })]);
  const papers = (await Promise.all((await myPapers(u)).map((m) => papersOf(u, m.id)))).filter(Boolean);
  const joining = offer && (offer.state === "ACCEPTED" || offer.state === "JOINED") ? await myJoining(await viewerFor(u)) : null;
  const wanted = joining && (joining.state === "JOINED" && joining.letter && !joining.signedId ? "Your appointment letter is ready to sign."
    : missingOf(joining).length ? `${joining.state === "ACCEPTED" ? `You join on ${showDay(joining.joinOn)}. ` : ""}We still need some details or documents from you.` : null);
  const todo = list.filter((a) => !a.attempts[0] || a.attempts[0].status === "IN_PROGRESS").filter((a) => windowState(a) !== "closed" || a.attempts[0]?.status === "IN_PROGRESS");
  const done = list.filter((a) => a.attempts[0] && a.attempts[0].status !== "IN_PROGRESS");
  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <div className="kicker mb-2">Home</div>
      <h1 className="font-display text-4xl font-semibold tracking-tight">Hello, {u.name.split(" ")[0]}.</h1>
      <p className="mt-2 text-ink-500">Your tests, and where each one stands.</p>

      {offer && (
        <section className="card mt-8 flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="min-w-0">
            <h2 className="break-words font-display text-xl font-semibold">Your offer from {offer.version.entity.name}</h2>
            <p className="mt-1 text-sm text-ink-700">{offer.updating ? "It is being updated." : offer.state === "SENT" ? `${offer.version.title}. Answer by ${showDay(offer.answerBy)}.` : wanted ?? `${OFFER_LABEL[offer.state]}.`}</p>
          </div>
          <Link href="/me/offer" className={offer.state === "SENT" || wanted ? "btn-primary" : "btn-outline"}>{offer.state === "SENT" ? "Read and answer" : wanted ? "Continue" : "Open offer"}</Link>
        </section>
      )}

      {papers.map((p) => {
        const again = p!.asks.filter((a) => a.papers.some((x) => x.state === "AGAIN") && !a.papers.some((x) => x.state === "WAITING")).length, open = !p!.consent || again > 0 || p!.asks.some((a) => a.missing && !a.excepted), expired = p!.asks.some((a) => a.expired);
        if (!p!.asking) return <p key={p!.id} className="mt-8 text-sm text-ink-700">We still keep the papers you sent. <Link href="/me/papers" className="font-semibold text-brand-700 hover:underline">Your papers</Link></p>;
        return (
          <section key={p!.id} className="card mt-8 flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="min-w-0">
              <h2 className="font-display text-xl font-semibold">Your papers</h2>
              <p className="mt-1 text-sm text-ink-700">{!p!.consent ? "You passed the interviews. Next, we need some papers from you." : again ? `We need ${again === 1 ? "one of them" : `${again} of them`} again.` : open ? "Some are still to come." : expired ? "Something has expired. Please send a newer one." : "We have everything we need."}</p>
            </div>
            <Link href="/me/papers" className={open ? "btn-primary" : "btn-outline"}>{!p!.consent ? "Start" : open ? "Continue" : "Open papers"}</Link>
          </section>
        );
      })}

      {interviews.length > 0 && <div className="mt-8"><YourInterviews list={interviews} answer={(id) => answerMyInterview.bind(null, id)} times={(id) => myOtherTimes.bind(null, id)} named /></div>}

      {asks.map((ask) => <div key={ask.id} className="mt-8"><KeepAsk ask={ask} action={answerKept} who={{ id: ask.id }} named /></div>)}

      <h2 className="mb-4 mt-10 text-sm font-semibold uppercase tracking-wider text-ink-500">Up next</h2>
      {todo.length === 0 ? (
        <Empty title="No tests yet" body="When a hiring team invites you, the test appears here." />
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
                {a.retestUntil && a.retestUntil > new Date() && !inProgress && <p className="mt-2 text-sm font-medium text-amber-700">Re-test open until {fmtDate(a.retestUntil)}</p>}
                <dl className="mt-5 grid grid-cols-3 gap-3 rounded-xl bg-ink-50 p-4 text-center">
                  <div><dt className="text-[11px] uppercase tracking-wider text-ink-400">Questions</dt><dd className="font-display text-xl font-semibold">{totalQuestions(a.questionCount, a.subjectMix)}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-wider text-ink-400">Minutes</dt><dd className="font-display text-xl font-semibold">{a.durationMinutes}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-wider text-ink-400">Needs</dt><dd className="mt-1 text-xs font-semibold">{[p.webcam && "Camera", p.microphone && "Mic", p.fullscreen && "Full screen"].filter(Boolean).join(" · ") || "A browser"}</dd></div>
                </dl>
                <div className="mt-5 flex items-center justify-between gap-3">
                  <span className="text-xs text-ink-500">{w === "upcoming" ? `Opens ${fmtDate(a.startsAt)}` : `Closes ${fmtDate(a.endsAt)}`}</span>
                  {inProgress ? (
                    <Link href={`/me/assessments/${a.id}`} className="btn-primary">Continue test</Link>
                  ) : w === "open" ? (
                    <Link href={`/me/assessments/${a.id}`} className="btn-primary">Start test</Link>
                  ) : (
                    <span className="btn-outline pointer-events-none opacity-60">Not open yet</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <h2 className="mb-4 mt-12 text-sm font-semibold uppercase tracking-wider text-ink-500">Finished</h2>
      {done.length === 0 ? (
        <p className="text-sm text-ink-500">Tests you finish will show up here.</p>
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
                    <Badge tone="red">{at.status === "TERMINATED" ? "Ended early" : "Not counted"}</Badge>
                  ) : visible ? (
                    <>
                      <span className="font-display text-2xl font-semibold">{at.iq ?? headlinePct(at.subjectScores)}</span>
                      <Link className="btn-dark btn-sm" href={`/me/results/${at.id}`}>View results</Link>
                    </>
                  ) : (
                    <Badge tone="amber">Results not shared yet</Badge>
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
