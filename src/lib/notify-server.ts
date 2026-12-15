import "server-only";
import { prisma } from "./db";
import { driveStudentWhere } from "./drive-access";
import { DAILY_COLLEGE_CAP, MailConfigError, mailErrorCategory, sendBatch, smtpTransport, type Message } from "./mail";
import { buildInterviewEmail, type InterviewChange } from "./notify";

type Student = { id: string; name: string; email: string | null; collegeId: string | null };
type Built = { subject: string; text: string; html: string };

/** notify-students FR-2/FR-4: email each student with an address; report sent / failed / skipped. Never throws for mail problems. */
export async function sendToStudents(actorId: string, students: Student[], kind: Message["kind"], batchKey: string, build: (s: Student) => Built) {
  const withEmail = students.filter((s): s is Student & { email: string } => !!s.email);
  const noEmail = students.length - withEmail.length;
  if (!withEmail.length) return { error: noEmail ? `None of the ${noEmail} candidates has an email address, so nothing was sent.` : "No candidates to email." };
  let transport;
  try { transport = (await smtpTransport()).transport; } catch (e) { return { error: e instanceof MailConfigError ? e.message : "Email isn't set up. Set it up in Settings first." }; }
  const cap = await dailyCapError(withEmail.filter((s) => s.collegeId).map((s) => ({ collegeId: s.collegeId!, email: s.email })), { toStudents: true, toCollege: false });
  if (cap) return { error: cap };
  const messages: Message[] = withEmail.map((s) => ({ kind, to: s.email, userId: s.id, collegeId: s.collegeId ?? undefined, ...build(s) }));
  const r = await sendBatch(messages, { batchKey, actorId }, { transport });
  const why = r.failed[0] ? ` ${mailErrorCategory(r.failed[0].error)}` : "";
  const parts = [`Sent ${r.sent.length}`, ...(r.failed.length ? [`failed ${r.failed.length}`] : []), ...(r.skipped ? [`${r.skipped} already emailed this hour`] : []), ...(noEmail ? [`${noEmail} skipped (no email)`] : [])];
  return { ok: r.failed.length === 0, message: `${parts.join(", ")}.${why}`, failed: r.failed.length, why: why.trim() };
}

/** notify-students AC-3: tell the student about a booked, moved or cancelled interview. Returns a note for HR, empty when it went fine. */
export async function emailInterview(actorId: string, bookingId: string, change: InterviewChange): Promise<string> {
  const bk = await prisma.interviewBooking.findUnique({ where: { id: bookingId }, select: { startsAt: true, minutes: true, meetUrl: true, student: { select: { id: true, name: true, email: true, collegeId: true } }, round: { select: { drive: { select: { title: true } } } } } });
  if (!bk) return "";
  if (!bk.student.email) return " The candidate has no email address, so they weren't emailed.";
  const r = await sendToStudents(actorId, [bk.student], "interview", `interview:${bookingId}:${change}:${Date.now()}`, (s) => buildInterviewEmail(s, change, { driveTitle: bk.round.drive.title, startsAt: bk.startsAt, minutes: bk.minutes, meetUrl: bk.meetUrl }));
  if ("error" in r) return ` The candidate wasn't emailed: ${r.error}`;
  return r.failed ? ` The candidate wasn't emailed. ${r.why}` : " The candidate was emailed.";
}

/** Active candidates assigned a test (group, named, or via a running drive) with no current attempt. Same match as assessmentsForCandidate. */
export async function notStartedWhere(assessmentId: string) {
  const [assignments, viaDrive] = await Promise.all([
    prisma.assessmentAssignment.findMany({ where: { assessmentId }, select: { collegeId: true, department: true, batch: true } }),
    driveStudentWhere(assessmentId),
  ]);
  const ci = (v: string) => ({ equals: v, mode: "insensitive" as const });
  return {
    role: "CANDIDATE" as const,
    active: true,
    attempts: { none: { assessmentId, replacedAt: null } },
    OR: [
      { namedOn: { some: { assessmentId } } },
      ...assignments.map((g) => ({ collegeId: g.collegeId, ...(g.department ? { department: ci(g.department) } : {}), ...(g.batch ? { batch: ci(g.batch) } : {}) })),
      ...viaDrive,
    ],
  };
}

/** Active candidates admitted to a drive round: round 1 = the drive's colleges with its role; later = moved on from the round before. */
export function roundStudentWhere(r: { order: number; drive: { roleId: string; colleges: { collegeId: string }[]; rounds: { id: string; order: number }[] } }) {
  const prev = r.drive.rounds.find((x) => x.order === r.order - 1);
  return {
    role: "CANDIDATE" as const,
    active: true,
    ...(r.order === 1
      ? { collegeId: { in: r.drive.colleges.map((c) => c.collegeId) }, jobRoles: { some: { roleId: r.drive.roleId } } }
      : { roundDecisions: { some: { roundId: prev?.id ?? "__none__", decision: { in: ["SHORTLISTED" as const, "PASS" as const] } } } }),
  };
}

/** Error when a send would pass a college's 24-hour email cap, else null. */
export async function dailyCapError(items: { collegeId: string; email?: string | null }[], o: { toStudents: boolean; toCollege: boolean }): Promise<string | null> {
  const planned = new Map<string, number>();
  for (const i of items) planned.set(i.collegeId, (planned.get(i.collegeId) ?? 0) + (o.toStudents && i.email ? 1 : 0));
  if (o.toCollege) for (const k of planned.keys()) planned.set(k, planned.get(k)! + 1);
  const used = await prisma.emailLog.groupBy({ by: ["collegeId"], where: { collegeId: { in: [...planned.keys()] }, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } }, _count: { _all: true } });
  const usedBy = new Map(used.map((x) => [x.collegeId, x._count._all]));
  for (const [id, n] of planned) if ((usedBy.get(id) ?? 0) + n > DAILY_COLLEGE_CAP) return `This would pass the daily limit of ${DAILY_COLLEGE_CAP.toLocaleString()} emails for a college. Try again tomorrow.`;
  return null;
}
