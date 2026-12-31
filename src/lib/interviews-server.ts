import "server-only";
import { isId } from "./access";
import { CALENDAR_ROLES } from "./calendar-server";
import { prisma } from "./db";
import { loadBoard } from "./drives-server";
import { claimBooking, NOT_ASKED } from "./interview-claim";
import { holdPeople } from "./interview-times/times";
import { meetingLink, overlaps, parseSlot } from "./interviews";
import { whyFilled } from "./openings/openings";
import { yours } from "./openings/referrals";
import { Refused, type Tx } from "./people/changes";

/** Everyone who can be given an interview, and whether their Google Calendar can be booked. */
export async function interviewers(): Promise<{ id: string; name: string; connected: boolean; hours: boolean }[]> {
  const rows = await prisma.user.findMany({
    where: { active: true, role: { in: [...CALENDAR_ROLES] } },
    select: { id: true, name: true, calendar: { select: { revokedAt: true } }, interviewHours: { select: { hours: true } } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return rows.map(({ calendar, interviewHours, ...r }) => ({ ...r, connected: !!calendar && !calendar.revokedAt, hours: !!(interviewHours?.hours as unknown[] | undefined)?.length }));
}

/** The interview round, once we know this person is in it. */
export async function interviewRound(roundId: string, studentId: string) {
  const round = isId(roundId) ? await prisma.driveRound.findUnique({ where: { id: roundId }, select: { driveId: true, kind: true, order: true, drive: { select: { title: true } } } }) : null;
  if (!round || round.kind !== "INTERVIEW") return { error: "Round not found." };
  const b = await loadBoard(round.driveId);
  const i = b ? b.rounds.findIndex((r) => r.id === roundId) : -1;
  if (i < 0 || !b?.students.find((x) => x.userId === studentId)?.cells[i]?.admitted) return { error: "This candidate isn’t in this round. Reload the page." };
  return round;
}

/** Why this interviewer can't have this candidate then: an interview of either's, held ones included (BR-3), or they are too close (BR-2). */
export async function busyThen(db: Tx | typeof prisma, x: { roundId: string; studentId: string; interviewerId: string }, win: { start: Date; end: Date }, name: string): Promise<string | null> {
  const near = await db.interviewBooking.findMany({
    where: { OR: [{ interviewerId: x.interviewerId }, { studentId: x.studentId }], status: { in: ["HELD", "BOOKED"] }, NOT: { roundId: x.roundId, studentId: x.studentId }, startsAt: { lt: win.end, gt: new Date(win.start.getTime() - 2 * 3600_000) } },
    select: { interviewerId: true, startsAt: true, minutes: true },
  });
  const then = near.filter((c) => overlaps(win, { start: c.startsAt, end: new Date(c.startsAt.getTime() + c.minutes * 60_000) }));
  if (then.length) return `${then.some((c) => c.interviewerId === x.interviewerId) ? name : "The candidate"} has another interview then. Pick another time.`;
  return (await yours(x.interviewerId, { users: [x.studentId] }, db)).length ? `${name} referred this person, or is this person. Pick someone else.` : null;
}

/** openings FR-A19: an interview without Google Calendar, or a new time for one. A booking with no Google event is one of these. */
export async function setInterview(actorId: string, x: { roundId: string; studentId: string; interviewerId: string; date: string; time: string; minutes: number; link: string }): Promise<{ who: string; driveId: string }> {
  const win = parseSlot(x.date, x.time, x.minutes);
  if ("error" in win) throw new Refused(win.error);
  const link = meetingLink(x.link);
  if (link && typeof link === "object") throw new Refused(link.error);
  const round = await interviewRound(x.roundId, x.studentId);
  if ("error" in round) throw new Refused(round.error);
  const { roundId, studentId, interviewerId, minutes } = x;
  const slot = { interviewerId, startsAt: win.start, minutes };
  return prisma.$transaction(async (tx) => {
    // One at a time for both of them, so two people can't be given the same slot, by hand or by the plan.
    await holdPeople(tx, [interviewerId, studentId]);
    const who = await tx.user.findUnique({ where: { id: interviewerId }, select: { name: true, active: true, role: true } });
    if (!who?.active || !(CALENDAR_ROLES as readonly string[]).includes(who.role)) throw new Refused("Pick an interviewer.");
    const no = await busyThen(tx, x, win, who.name);
    if (no) throw new Refused(no);
    const had = await tx.interviewBooking.findUnique({ where: { roundId_studentId: { roundId, studentId } }, select: { id: true, status: true, eventId: true, interviewerId: true, startsAt: true, minutes: true, scorecard: { select: { bookingId: true } } } });
    if (had?.scorecard) throw new Refused("The interviewer has already sent a scorecard, so this interview can't be moved.");
    const moved = had?.status === "BOOKED";
    if (moved && had.eventId) throw new Refused("This interview is in Google Calendar. Cancel it first to set it yourself.");
    // A time they both agreed to stays agreed when HR only adds the link.
    const same = moved && had.interviewerId === interviewerId && +had.startsAt === +win.start && had.minutes === minutes;
    if (moved) await tx.interviewBooking.update({ where: { id: had.id }, data: { ...slot, meetUrl: link, ...(!same && NOT_ASKED) }, select: { id: true } });
    else {
      const full = await whyFilled(round.driveId);
      if (full) throw new Refused(full);
      const claim = await claimBooking(tx, { roundId, studentId }, { ...slot, createdById: actorId });
      if ("error" in claim) throw new Refused(claim.error);
      await tx.interviewBooking.update({ where: { id: claim.id }, data: { meetUrl: link }, select: { id: true } });
    }
    await tx.auditLog.create({ data: { actorId, action: moved ? "interview.reschedule" : "interview.book", entity: "drive", entityId: round.driveId, meta: { roundId, studentId, interviewerId, startsAt: win.start.toISOString(), minutes, google: false } } });
    return { who: who.name, driveId: round.driveId };
  });
}
