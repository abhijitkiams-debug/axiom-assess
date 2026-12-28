import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { CALENDAR_ROLES } from "@/lib/calendar-server";
import { googleConfigured } from "@/lib/google-calendar";
import { REC_LABEL, fmtIST } from "@/lib/interviews";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "My interviews" };

/** interview-scheduling FR-009: the signed-in interviewer's own interviews, upcoming first. */
export default async function MyInterviews() {
  const u = await requireRole(...CALENDAR_ROLES);
  const [rows, conn] = await Promise.all([
    prisma.interviewBooking.findMany({
      where: { interviewerId: u.id, status: { in: ["BOOKED", "DONE"] } },
      include: { student: { select: { name: true, college: { select: { name: true } } } }, round: { select: { order: true, title: true, drive: { select: { title: true } } } }, scorecard: { select: { recommendation: true } } },
      orderBy: { startsAt: "asc" },
    }),
    prisma.calendarConnection.findUnique({ where: { userId: u.id }, select: { revokedAt: true } }),
  ]);
  const now = Date.now();
  const ends = (r: (typeof rows)[number]) => r.startsAt.getTime() + r.minutes * 60_000;
  const upcoming = rows.filter((r) => ends(r) >= now);
  const past = rows.filter((r) => ends(r) < now).reverse();
  const list = (items: typeof rows) => (
    <ul className="divide-y divide-ink-100 text-sm">
      {items.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div>
            <Link href={`/console/interviews/${r.id}`} className="font-semibold hover:underline">{r.student.name}</Link>
            <div className="text-xs text-ink-500">{r.student.college && `${r.student.college.name} · `}{r.round.drive.title}, round {r.round.order}: {r.round.title}</div>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="tabular-nums text-ink-600">{fmtIST(r.startsAt)} · {r.minutes} min</span>
            {r.meetUrl && r.status === "BOOKED" && <a href={r.meetUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 hover:underline">Join</a>}
            {r.scorecard ? <Badge tone="green">Scorecard sent · {REC_LABEL[r.scorecard.recommendation]}</Badge> : <Badge tone="amber">Scorecard due</Badge>}
          </div>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <PageHeader title="My interviews" subtitle="Interviews HR booked with you. Open one to read earlier rounds' feedback and send your scorecard." />
      {!conn && googleConfigured() && <p className="mb-6 rounded-lg bg-ink-50 px-4 py-3 text-sm text-ink-600">Connect your <a href="/account/calendar" className="font-semibold underline">Google Calendar</a> so HR can book interviews with you.</p>}
      {conn?.revokedAt && <p role="alert" className="mb-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">Your Google Calendar is disconnected. <a href="/account/calendar" className="font-semibold underline">Connect it again</a>.</p>}
      {rows.length === 0 ? <Empty title="No interviews yet" body="When HR books you for an interview, it shows up here." /> : (
        <div className="space-y-6">
          <Card title="Upcoming" pad={false}>{upcoming.length ? list(upcoming) : <p className="p-5 text-sm text-ink-500">Nothing coming up. New bookings from HR appear here.</p>}</Card>
          {past.length > 0 && <Card title="Past" pad={false}>{list(past)}</Card>}
        </div>
      )}
    </>
  );
}
