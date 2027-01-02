import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { isId, manages, sees } from "@/lib/access";
import { tick } from "@/lib/modules";
import { sightOf, wholeDrive } from "@/lib/sight";
import { getBaseUrl } from "@/lib/settings";
import { Card, PageHeader } from "@/components/ui";
import { loadBoard } from "@/lib/drives-server";
import { RoundDecisions, RoundShareLink, type InterviewCell } from "@/components/RoundDecisions";
import { RoundCriteria } from "@/components/RoundCriteria";
import { RoundPlanForm } from "@/components/HiringPlan";
import { rangeOf } from "@/lib/engine/subjects";
import { someoneIn } from "@/lib/plan/plans";
import { whoEnters } from "@/lib/plan/run";
import { prisma } from "@/lib/db";
import { googleConfigured } from "@/lib/google-calendar";
import { interviewers } from "@/lib/interviews-server";
import { REC_LABEL, askMessage, fmtIST, interviewMessage, istParts } from "@/lib/interviews";
import { ENTRY } from "@/lib/drive-access";
import { roundStudentWhere } from "@/lib/notify-server";
import { notifyNextRound } from "@/app/console/notify-actions";
import NotifyButton from "@/components/NotifyButton";

const BOOKING_LABEL = { BOOKED: "Booked", DONE: "Done", CANCELLED: "Cancelled" } as const;
/** Why the plan has no time for them. */
const NO_TIME = { AGAIN: "Finding a time", SILENT: "No answer from the candidate", CHANGES: "No time suited", GONE: "Interviewer not available", MISSED: "Didn’t come" } as const;

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { IN_PROGRESS: "In progress", SUBMITTED: "Finished", AUTO_SUBMITTED: "Finished (auto)", TERMINATED: "Terminated", EXPIRED: "Expired" };

/** hiring-drives Parts 2-3: one round's students, scores and decisions; HR decides, College Admins read. */
/** notify-students AC-2: email candidates who are in this round. */
async function NotifyRoundCard({ roundId }: { roundId: string }) {
  const r = await prisma.driveRound.findUniqueOrThrow({ where: { id: roundId }, select: { order: true, kind: true, drive: { select: ENTRY } } });
  const where = roundStudentWhere(r);
  const [count, noEmail] = await Promise.all([prisma.user.count({ where }), prisma.user.count({ where: { ...where, email: null } })]);
  return (
    <Card title="Tell candidates they're in">
      <NotifyButton action={notifyNextRound.bind(null, roundId)} count={count} noEmail={noEmail} what={r.kind === "TEST" ? "an email with this round's test link" : "an email saying the hiring team will book a time"} />
    </Card>
  );
}

export default async function RoundPage({ params }: { params: { id: string; roundId: string } }) {
  const u = await requireRole("SUPER_ADMIN", "HR", "COLLEGE_ADMIN", "STAFF"); // a company-made role finds the drives of its modules only
  if (!isId(params.id) || !isId(params.roundId)) notFound();
  const scope = sightOf(u);
  const b = await loadBoard(params.id, scope);
  const i = b?.rounds.findIndex((r) => r.id === params.roundId) ?? -1;
  if (!b || i < 0) notFound();
  const r = b.rounds[i];
  // Deciding about people goes by who they reach; what is everyone's in the drive, by the whole of it.
  const decides = manages(u, b.drive.opening ? "OPENINGS" : "CAMPUS"), hr = decides && wholeDrive(scope, b.drive);
  // interview-scheduling: bookings, criteria and interviewers, for HR and the Interviews module on interview rounds only (College Admins never see scorecards).
  const iv = sees(u, "INTERVIEWS") && r.kind === "INTERVIEW";
  const own = b.drive.rounds[i];
  const [fixed, test] = hr ? await Promise.all([someoneIn(prisma, b.drive), r.assessmentId ? prisma.assessment.findUnique({ where: { id: r.assessmentId }, select: { kind: true, subjectMix: true } }) : null]) : [true, null];
  const [bookings, staff, crit] = iv || (hr && r.kind === "INTERVIEW")
    ? await Promise.all([
        prisma.interviewBooking.findMany({ where: { roundId: r.id }, include: { interviewer: { select: { name: true, calendar: { select: { revokedAt: true } } } }, scorecard: { select: { recommendation: true } } } }),
        interviewers(),
        prisma.driveRound.findUnique({ where: { id: r.id }, select: { criteria: true } }),
      ])
    : [[], [], null];
  const signIn = `${await getBaseUrl()}/login`;
  const byStudent = new Map(bookings.map((x) => [x.studentId, x]));
  const cell = (userId: string, name: string, admitted: boolean): InterviewCell => {
    const x = byStudent.get(userId);
    if (!x) return { booking: null, interviewer: null, when: null, status: "Not booked", disconnected: false, rec: null };
    const byHand = x.eventId || x.why ? null : { link: x.meetUrl ?? "", message: x.status === "HELD" ? askMessage({ name, title: b.drive.title, url: signIn }) : interviewMessage({ name, title: b.drive.title, startsAt: x.startsAt, minutes: x.minutes, link: x.meetUrl }, x.status === "CANCELLED") };
    return {
      booking: { id: x.id, interviewerId: x.interviewerId, ...istParts(x.startsAt), minutes: x.minutes, status: x.status, byHand },
      interviewer: x.interviewer.name,
      when: x.status === "CANCELLED" ? null : fmtIST(x.startsAt),
      // A student taken out of the round keeps the booking until HR cancels it (spec edge case).
      status: admitted || x.status !== "BOOKED" ? x.why ? NO_TIME[x.why as keyof typeof NO_TIME] ?? BOOKING_LABEL.CANCELLED : x.status === "HELD" ? `Waiting for ${[!x.interviewerYesAt && "the interviewer", !x.studentYesAt && "the candidate"].filter(Boolean).join(" and ")}` : BOOKING_LABEL[x.status] : "Booked · no longer in this round",
      disconnected: !byHand && x.status === "BOOKED" && (!x.interviewer.calendar || !!x.interviewer.calendar.revokedAt),
      rec: x.scorecard ? REC_LABEL[x.scorecard.recommendation] : null,
    };
  };
  const rows = b.students
    .filter((s) => s.cells[i].admitted || byStudent.get(s.userId)?.status === "BOOKED")
    .map((s) => {
      const c = s.cells[i];
      return { userId: s.userId, name: s.name, rollNumber: s.rollNumber, collegeName: s.collegeName, score: c.score ?? null, percentile: c.percentile ?? null, status: c.status ? STATUS[c.status] ?? c.status : "Not started", decision: c.decision ?? null, note: c.note ?? "", changed: !!c.changed, ...(iv && { interview: cell(s.userId, s.name, s.cells[i].admitted) }) };
    })
    .sort((a, b2) => (b2.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b2.name));
  const cleared = rows.filter((x) => x.decision === "SHORTLISTED" || x.decision === "PASS").length;
  return (
    <>
      <PageHeader
        kicker={<Link href={`/console/drives/${b.drive.id}`} className="hover:underline">{b.drive.title}</Link>}
        title={`Round ${r.order}: ${r.title}`}
        subtitle={`${r.kind === "INTERVIEW" ? "Interview · Pass / Fail" : `Test: ${r.assessment?.title ?? "removed"}`} · ${b.students.filter((s) => s.cells[i].admitted).length} in round · ${cleared} ${r.kind === "TEST" ? "shortlisted" : "passed"}`}
      />
      <div className={hr ? "grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]" : ""}>
        <Card pad={false} className="min-w-0">
          {rows.length === 0 ? <p className="p-5 text-sm text-ink-500">{i === 0 ? (b.drive.opening ? "Nobody yet. People you move in from the applicants list join this round." : `No students yet. Students of the drive's organisations with the ${b.drive.role.name} role join this round.`) : "No one has been moved on from the previous round yet."}</p>
            : <RoundDecisions roundId={r.id} kind={r.kind} rows={rows} canEdit={decides} opening={!!b.drive.opening} interviews={iv ? { staff: manages(u, "INTERVIEWS") ? staff : null, enabled: googleConfigured() } : undefined} />}
        </Card>
        {hr && (
          <div className="space-y-6">
          <Card title="How people move on">
            <RoundPlanForm
              key={JSON.stringify([own.mark, own.moves, own.minutes, own.interviewerIds, own.proof, own.days, fixed])}
              roundId={r.id} kind={r.kind} range={test ? rangeOf(test) : undefined} staff={staff.map((s) => ({ id: s.id, name: s.name, hours: s.hours }))} planned={b.drive.rounds.some((x) => x.moves)} first={i === 0 && !!b.drive.opening} last={i === b.rounds.length - 1} fixed={fixed}
              waiting={i === 0 && !own.moves && b.drive.opening ? await whoEnters(b.drive.opening.id) : 0}
              settings={{ mark: own.mark, minutes: own.minutes, interviewerIds: own.interviewerIds.filter((x) => staff.some((s) => s.id === x)), proof: !!own.proof, days: own.days, moves: own.moves ? "PLAN" : null }}
            />
          </Card>
          {iv && manages(u, "INTERVIEWS") && (
            <Card title="Scorecard criteria">
              <RoundCriteria roundId={r.id} criteria={crit?.criteria ?? []} />
            </Card>
          )}
          {rows.length > 0 && <NotifyRoundCard roundId={r.id} />}
          {tick(u, "DOWNLOADS") && <Card title="Share the list">
            <p className="mb-3 text-sm text-ink-500">A read-only page with {b.drive.opening ? `the names of the people ${r.kind === "TEST" ? "shortlisted" : "passed"}` : `the ${r.kind === "TEST" ? "shortlisted" : "passed"} students: name, organisation and roll number`}. No sign-in needed.</p>
            <RoundShareLink roundId={r.id} token={r.shareToken} origin={await getBaseUrl()} />
          </Card>}
          </div>
        )}
      </div>
    </>
  );
}
