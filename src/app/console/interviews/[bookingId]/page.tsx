import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isHiringAdmin, isId } from "@/lib/access";
import { reachesRound } from "@/lib/access-server";
import { CALENDAR_ROLES } from "@/lib/calendar-server";
import { ActionButton } from "@/components/forms";
import { interviewMissed } from "@/app/console/interview-actions";
import { REC_LABEL, agreed, canEditScorecard, canSeeScorecard, fmtIST, type Recommendation } from "@/lib/interviews";
import { DECISION_LABEL } from "@/lib/drives";
import { PLAN } from "@/lib/plan/rules";
import InterviewPicture from "@/components/InterviewPicture";
import { ScorecardForm } from "@/components/ScorecardForm";
import { Badge, Card, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Interview" };

type Ratings = Record<string, number>;
type Scored = { scorecard: { ratings: unknown; recommendation: Recommendation; notes: string; author: { name: string } | null } | null; interviewer: { name: string } };
const REC_TONE: Record<Recommendation, "green" | "red" | "amber"> = { HIRE: "green", NO_HIRE: "red", HOLD: "amber" };

/** A scorecard, read-only, rendered from its own saved criteria. */
function ScorecardView({ x }: { x: Scored }) {
  const sc = x.scorecard!;
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-2"><Badge tone={REC_TONE[sc.recommendation]}>{REC_LABEL[sc.recommendation]}</Badge><span className="text-xs text-ink-500">by {x.interviewer.name}{sc.author && sc.author.name !== x.interviewer.name && <> · written by {sc.author.name}</>}</span></div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
        {Object.entries((sc.ratings ?? {}) as Ratings).map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-600">{k}</dt><dd className="text-right font-semibold tabular-nums">{v} / 5</dd></div>)}
      </dl>
      {sc.notes && <p className="whitespace-pre-wrap rounded-lg bg-ink-50 px-3 py-2 text-ink-700">{sc.notes}</p>}
    </div>
  );
}

/** interview-scheduling FR-007/FR-008: one interview: earlier rounds' scorecards (read-only) and this round's scorecard. */
export default async function InterviewPage({ params }: { params: { bookingId: string } }) {
  const u = await requireAccess("INTERVIEWS", "SEE", ...CALENDAR_ROLES);
  if (!isId(params.bookingId)) notFound();
  const bk = await prisma.interviewBooking.findUnique({
    where: { id: params.bookingId },
    include: {
      student: { select: { name: true, rollNumber: true, college: { select: { name: true } } } },
      interviewer: { select: { name: true } },
      round: { select: { order: true, title: true, criteria: true, proof: true, driveId: true, drive: { select: { title: true } } } },
      scorecard: { include: { author: { select: { name: true } } } },
      proof: { select: { createdAt: true } },
    },
  });
  // A company-made role: every interview it reaches, to read; its own, as an interviewer.
  const reads = !!bk && (isHiringAdmin(u) || (u.role === "STAFF" && (await reachesRound(u, bk.roundId, bk.studentId))));
  if (!bk || (!reads && bk.interviewerId !== u.id)) notFound();

  // Every interview of this student in this drive: who may see them, and the earlier rounds' scorecards.
  const all = await prisma.interviewBooking.findMany({
    where: { studentId: bk.studentId, round: { driveId: bk.round.driveId } },
    include: { interviewer: { select: { name: true } }, round: { select: { order: true, title: true } }, scorecard: { include: { author: { select: { name: true } } } } },
    orderBy: { round: { order: "asc" } },
  });
  // A cancelled interviewer still sees their own (cancelled) booking, but no longer the earlier rounds.
  const earlier = reads || canSeeScorecard(u, all) ? all.filter((x) => x.round.order < bk.round.order && x.scorecard) : [];
  const decision = await prisma.roundDecision.findUnique({ where: { roundId_userId: { roundId: bk.roundId, userId: bk.studentId } }, select: { decision: true, decidedById: true } });
  const editable = canEditScorecard(u, bk, !!decision);
  // openings BR-10: what they sent for this job, while the interviewer holds the interview. openResume checks again and logs it.
  const applied = !agreed(bk.status) ? null : await prisma.application.findFirst({ where: { userId: bk.studentId, opening: { driveId: bk.round.driveId } }, select: { id: true, link: true, file: { select: { name: true } } } });

  return (
    <>
      <PageHeader
        kicker={<Link href="/console/interviews" className="hover:underline">My interviews</Link>}
        title={bk.student.name}
        subtitle={<>{[bk.student.college?.name, bk.student.rollNumber].filter(Boolean).map((x) => `${x} · `).join("")}{bk.round.drive.title}, round {bk.round.order}: {bk.round.title}</>}
        actions={bk.meetUrl && bk.status === "BOOKED" ? <a href={bk.meetUrl} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm">Join</a> : undefined}
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Card title="Your scorecard">
          <p className="mb-4 text-xs text-ink-500">
            {bk.why === "MISSED" ? "The candidate didn’t come. HR decides what happens next." : bk.status === "CANCELLED" ? "This interview was cancelled." : `${fmtIST(bk.startsAt)} · ${bk.minutes} minutes with ${bk.interviewer.name}.`}
            {decision && <> {decision.decidedById === PLAN ? "The hiring plan" : "HR"} decided: <span className="font-semibold">{DECISION_LABEL[decision.decision]}</span>.</>}
          </p>
          {editable
            ? <ScorecardForm bookingId={bk.id} criteria={bk.round.criteria} initial={bk.scorecard ? { ratings: bk.scorecard.ratings as Ratings, recommendation: bk.scorecard.recommendation, notes: bk.scorecard.notes } : null} />
            : bk.scorecard ? <ScorecardView x={bk} />
            : bk.status === "HELD" ? <p className="text-sm text-ink-500">It isn’t booked until both have said yes.{bk.interviewerId === u.id && <> Answer on <Link href="/console/interviews" className="font-semibold underline">My interviews</Link>.</>}</p>
            : bk.status === "BOOKED" && bk.startsAt > new Date() ? <p className="text-sm text-ink-500">The scorecard opens when the interview starts, {fmtIST(bk.startsAt)}.</p>
            : <p className="text-sm text-ink-500">No scorecard was sent.</p>}
          {editable && bk.status === "BOOKED" && !bk.scorecard && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-4 text-sm text-ink-700">
              <p>Nobody came?</p>
              <ActionButton action={interviewMissed.bind(null, bk.id)} confirm={`Say that ${bk.student.name} didn’t come? HR then decides what happens. You can’t take it back.`}>The candidate didn’t come</ActionButton>
            </div>
          )}
          {!editable && bk.scorecard && decision && <p className="mt-4 text-xs text-ink-400">Locked: this round is decided.</p>}
        </Card>
        <div className="space-y-6">
        {(bk.round.proof || bk.proof) && (bk.startsAt <= new Date() || bk.proof) && (isHiringAdmin(u) || (bk.interviewerId === u.id && agreed(bk.status))) && (
          <Card title={bk.round.proof ? "Picture, needed before the scorecard" : "Picture"}><InterviewPicture bookingId={bk.id} version={bk.proof?.createdAt.getTime() ?? null} editable={editable} /></Card>
        )}
        {applied && (applied.file || applied.link) && (
          <Card title="Application">
            <ul className="space-y-2 text-sm">
              {applied.file && <li><a href={`/api/application-files/${applied.id}`} className="font-semibold hover:underline">Download resume</a><div className="text-xs text-ink-500">{applied.file.name}</div></li>}
              {applied.link && <li className="break-all"><a href={applied.link} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold hover:underline">{applied.link}</a></li>}
            </ul>
          </Card>
        )}
        <Card title="Earlier rounds">
          {earlier.length === 0 ? <p className="text-sm text-ink-500">No earlier interview feedback for this candidate in this drive.</p> : (
            <ol className="space-y-6">
              {earlier.map((x) => <li key={x.id}><div className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Round {x.round.order}: {x.round.title}</div><ScorecardView x={x} /></li>)}
            </ol>
          )}
        </Card>
        </div>
      </div>
    </>
  );
}
