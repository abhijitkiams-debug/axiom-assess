import Link from "next/link";
import { answerInterview, otherTimes } from "../interview-actions";
import { requireAccess } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { CALENDAR_ROLES } from "@/lib/calendar-server";
import { googleConfigured } from "@/lib/google-calendar";
import { hoursOf } from "@/lib/interview-times/hours";
import { fixed } from "@/lib/interview-times/times";
import { REC_LABEL, fmtIST, fmtSlot } from "@/lib/interviews";
import InterviewAnswer, { Answers } from "@/components/InterviewAnswer";
import InterviewHours from "@/components/InterviewHours";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "My interviews" };

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** interview-scheduling FR-009, hiring-plan FR-B1 and FR-B3: the signed-in interviewer's own interviews: times to answer first, then what is booked, and their hours. */
export default async function MyInterviews() {
  const u = await requireAccess("INTERVIEWS", "SEE", ...CALENDAR_ROLES);
  const [rows, conn, hours] = await Promise.all([
    prisma.interviewBooking.findMany({
      where: { interviewerId: u.id, status: { in: ["HELD", "BOOKED", "DONE"] } },
      include: { student: { select: { name: true, college: { select: { name: true } } } }, round: { select: { order: true, title: true, drive: { select: { title: true } } } }, scorecard: { select: { recommendation: true } } },
      orderBy: { startsAt: "asc" },
    }),
    prisma.calendarConnection.findUnique({ where: { userId: u.id }, select: { revokedAt: true } }),
    hoursOf(u.id),
  ]);
  type Row = (typeof rows)[number];
  const now = new Date();
  const ends = (r: Row) => r.startsAt.getTime() + r.minutes * 60_000;
  const held = rows.filter((r) => r.status === "HELD" && r.startsAt > now).sort((a, b) => Number(!!a.interviewerYesAt) - Number(!!b.interviewerYesAt)); // what waits for them first
  const agreed = rows.filter((r) => r.status !== "HELD");
  const upcoming = agreed.filter((r) => ends(r) >= +now);
  const past = agreed.filter((r) => ends(r) < +now).reverse();
  const where = (r: Row) => <div className="text-xs text-ink-500">{r.student.college && `${r.student.college.name} · `}{r.round.drive.title}, round {r.round.order}: {r.round.title}</div>;
  const answers = (r: Row) => (
    <InterviewAnswer startsAt={r.startsAt.toISOString()} asked={r.askedAt?.toISOString() ?? ""} held={r.status === "HELD"} yes={!!r.interviewerYesAt} fixed={fixed(r, now)} interviewer of={`${r.student.name}, ${fmtSlot(r.startsAt)}`} act={answerInterview.bind(null, r.id)} times={otherTimes.bind(null, r.id)} />
  );
  const list = (items: Row[]) => (
    <ul className="divide-y divide-ink-100 text-sm">
      {items.map((r) => (
        <li key={r.id} className="space-y-3 px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <Link href={`/console/interviews/${r.id}`} className="font-semibold hover:underline">{r.student.name}</Link>
              {where(r)}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="tabular-nums text-ink-600">{fmtIST(r.startsAt)} · {r.minutes} min</span>
              {r.meetUrl && r.status === "BOOKED" && <a href={r.meetUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 hover:underline">Join</a>}
              {r.scorecard ? <Badge tone="green">Scorecard sent · {REC_LABEL[r.scorecard.recommendation]}</Badge> : r.startsAt <= now && <Badge tone="amber">Scorecard due</Badge>}
            </div>
          </div>
          {r.status === "BOOKED" && r.askedAt && r.startsAt > now && answers(r)}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <PageHeader title="My interviews" subtitle="Answer the times you’re asked about. Open an interview to read earlier rounds’ feedback and send your scorecard." />
      {!conn && googleConfigured() && <p className="mb-6 rounded-lg bg-ink-50 px-4 py-3 text-sm text-ink-600">Connect your <a href="/account/calendar" className="font-semibold underline">Google Calendar</a> so HR can book interviews with you.</p>}
      {conn?.revokedAt && <p role="alert" className="mb-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">Your Google Calendar is disconnected. <a href="/account/calendar" className="font-semibold underline">Connect it again</a>.</p>}
      <Answers className="space-y-6">
        {held.length > 0 && (
          <Card title="Times to agree" pad={false}>
            <ul className="divide-y divide-ink-100 text-sm">
              {held.map((r) => (
                <li key={r.id} className="space-y-3 px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold tabular-nums text-ink-900">{fmtSlot(r.startsAt)} · {r.minutes} min</div>
                      <div className="mt-1 text-ink-800">{r.student.name}</div>
                      {where(r)}
                    </div>
                    {r.interviewerYesAt ? <Badge>Waiting for the candidate</Badge> : <Badge tone="amber">{r.studentYesAt ? "The candidate said yes" : "Please answer"}</Badge>}
                  </div>
                  {!r.interviewerYesAt && <p className="text-xs text-ink-500">Without an answer in one working day, someone else is asked.</p>}
                  {answers(r)}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {agreed.length === 0 && held.length === 0 ? <Empty title="No interviews yet" body={hours?.hours.length ? "When there’s one for you, it shows up here." : "Say below when you take interviews, so the hiring plan can ask you. HR can also book you directly."} /> : (
          <Card title="Upcoming" pad={false}>{upcoming.length ? list(upcoming) : <p className="p-5 text-sm text-ink-500">Nothing booked. An interview comes here once both of you have said yes, or HR books it.</p>}</Card>
        )}
        {past.length > 0 && <Card title="Past" pad={false}>{list(past)}</Card>}
      </Answers>
      <Card title="When I take interviews" className="mt-6">
        <p className="mb-4 text-sm text-ink-500">{hours ? "The hiring plan asks you only within these hours." : "You haven’t said yet, so the hiring plan never asks you. Here is a start: change it, then save."}</p>
        <InterviewHours hours={(hours?.hours ?? []).map((h) => ({ day: h.day, from: clock(h.from), to: clock(h.to) }))} saved={!!hours} most={hours?.most ?? 3} link={hours?.link ?? ""} />
      </Card>
    </>
  );
}
