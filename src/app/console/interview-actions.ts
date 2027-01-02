"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { HIRING_ROLES, isId } from "@/lib/access";
import { mayRunDrive, reachesRound } from "@/lib/access-server";
import { audit, requireAccess } from "@/lib/auth";
import { saveHours } from "@/lib/interview-times/hours";
import { choices, tell, type Choices } from "@/lib/interview-times/mine";
import { missed, taking } from "@/lib/interview-times/times";
import { busyThen, interviewRound, setInterview } from "@/lib/interviews-server";
import { needsProof } from "@/lib/interview-proof";
import { whyFilled } from "@/lib/openings/openings";
import { notYours, whyNotYours, yours } from "@/lib/openings/referrals";
import { Refused } from "@/lib/people/changes";
import { open } from "@/lib/secrets";
import { CalendarDisconnected, createEvent, deleteEvent, googleConfigured, isFree, isFreeExcept, moveEvent, revoke } from "@/lib/google-calendar";
import { claimBooking, releaseClaim } from "@/lib/interview-claim";
import { CALENDAR_ROLES, INTERVIEWS, accessFor } from "@/lib/calendar-server";
import { canEditScorecard, eventBody, fmtIST, parseCriteria, parseScorecard, parseSlot } from "@/lib/interviews";
import { emailInterview } from "@/lib/notify-server";
import type { ActionResult } from "./actions";

// specs/features/interview-scheduling: HR books, the interviewer's Google Calendar is blocked, the interviewer scores.

/** Who arranges interviews. A company-made role also has to reach the round and the person: each action asks. */
const hiring = () => requireAccess("INTERVIEWS", "MANAGE", ...HIRING_ROLES);
/** For one's own interviews. */
const interviewing = () => requireAccess("INTERVIEWS", "SEE", ...CALENDAR_ROLES);
const NOT_HERE = "This candidate isn’t in this round. Reload the page.";
const NOT_SET_UP = "Google Calendar isn’t set up on this server. Ask the Company Admin to set it up.";
const GOOGLE_DOWN = "Couldn't reach Google Calendar. Nothing was booked. Try again.";
const id = z.string().max(64);
const slotSchema = z.object({ interviewerId: id, date: z.string().max(10), time: z.string().max(5), minutes: z.coerce.number().int(), notify: z.boolean().optional() });

function refresh(driveId: string, roundId: string) {
  revalidatePath(`/console/drives/${driveId}/rounds/${roundId}`);
  revalidatePath("/console/interviews");
}

/** The database lets neither of the two have two interviews at once, whoever sets them and whenever. */
function clash(e: unknown): { error: string } {
  if (taking(e)) return { error: "The interviewer or the candidate has another interview then. Pick another time." };
  throw e;
}

/** Checks the interviewer can take this slot: connected, free in the app and on Google. Returns their access token.
 *  ignoreEventId: the booking's own Google event when it is being moved on the same calendar. */
async function claimSlot(x: { roundId: string; studentId: string; interviewerId: string }, win: { start: Date; end: Date }, ignoreEventId?: string | null): Promise<{ access: string; name: string; email: string } | { error: string }> {
  const { interviewerId } = x;
  const who = await prisma.user.findFirst({ where: { id: interviewerId, active: true, ...INTERVIEWS }, select: { name: true, calendar: true } });
  if (!who) return { error: "Pick an interviewer." };
  if (!who.calendar) return { error: `${who.name} hasn't connected Google Calendar.` };
  const disconnected = { error: `${who.name}'s Google Calendar is disconnected. Ask them to reconnect, or pick someone else.` };
  if (who.calendar.revokedAt) return disconnected;
  const busy = { error: `That time is busy on ${who.name}'s calendar. Pick another.` };
  const no = await busyThen(prisma, x, win, who.name);
  if (no) return { error: no };
  try {
    const access = await accessFor(interviewerId);
    const free = ignoreEventId ? await isFreeExcept(access, win.start, win.end, ignoreEventId) : await isFree(access, win.start, win.end);
    if (!free) return busy;
    return { access, name: who.name, email: who.calendar.googleEmail };
  } catch (e) {
    return e instanceof CalendarDisconnected ? disconnected : { error: GOOGLE_DOWN };
  }
}

export async function setRoundCriteria(roundId: string, criteria: string[]): Promise<ActionResult> {
  const u = await hiring();
  if (!isId(roundId) || !Array.isArray(criteria) || criteria.length > 50) return { error: "That didn’t work. Reload the page and try again." };
  const round = await prisma.driveRound.findUnique({ where: { id: roundId }, select: { driveId: true, kind: true } });
  if (!round || round.kind !== "INTERVIEW" || !(await mayRunDrive(u, round.driveId))) return { error: "Round not found." }; // everyone's in the round
  const list = parseCriteria(criteria.map(String));
  if ("error" in list) return list;
  await prisma.driveRound.update({ where: { id: roundId }, data: { criteria: list } });
  await audit(u.id, "interview.criteria", "drive", round.driveId, { roundId, count: list.length });
  refresh(round.driveId, roundId);
  return { ok: true, message: "Criteria saved." };
}

const bookSchema = slotSchema.extend({ roundId: id, studentId: id });

export async function bookInterview(input: unknown): Promise<ActionResult> {
  const u = await hiring();
  if (!googleConfigured()) return { error: NOT_SET_UP };
  const p = bookSchema.safeParse(input);
  if (!p.success) return { error: "That didn’t work. Reload the page and try again." };
  const { roundId, studentId, interviewerId, date, time, minutes } = p.data;
  const win = parseSlot(date, time, minutes);
  if ("error" in win) return win;
  if (!(await reachesRound(u, roundId, studentId))) return { error: NOT_HERE };
  const round = await interviewRound(roundId, studentId);
  if ("error" in round) return round;
  // Who interviews them, and whether, is part of the decision (openings BR-5).
  const no = (await whyNotYours(u.id, { users: [studentId] })) ?? (await whyFilled(round.driveId));
  if (no) return { error: no };
  const student = await prisma.user.findUnique({ where: { id: studentId }, select: { name: true, email: true } });
  if (!student) return { error: "This candidate isn’t in this round. Reload the page." };

  // Claim the row first: a second HR user booking this student now is refused before anything reaches Google.
  const claim = await claimBooking(prisma, { roundId, studentId }, { interviewerId, startsAt: win.start, minutes, createdById: u.id }).catch(clash);
  if ("error" in claim) return claim;
  let made: { access: string; eventId: string } | null = null;
  let who: string;
  try {
    const slot = await claimSlot({ roundId, studentId, interviewerId }, win);
    if ("error" in slot) { await releaseClaim(prisma, claim); return slot; }
    who = slot.name;
    let ev: { eventId: string; meetUrl: string | null };
    try {
      ev = await createEvent(slot.access, eventBody({ studentName: student.name, studentEmail: student.email, interviewerEmail: slot.email, driveTitle: round.drive.title, roundOrder: round.order, start: win.start, end: win.end, requestId: `${roundId}-${studentId}-${Date.now()}` }));
    } catch {
      await releaseClaim(prisma, claim);
      return { error: GOOGLE_DOWN };
    }
    made = { access: slot.access, eventId: ev.eventId };
    await prisma.interviewBooking.update({ where: { id: claim.id }, data: { eventId: ev.eventId, meetUrl: ev.meetUrl } });
  } catch (e) {
    // Compensate so a failed save never leaves a stray event or a half booking.
    if (made) await deleteEvent(made.access, made.eventId).catch(() => console.error("interview booking: Google event left after a failed save", { roundId, studentId }));
    await releaseClaim(prisma, claim).catch(() => console.error("interview booking: claim not released", { roundId, studentId }));
    throw e;
  }
  await audit(u.id, "interview.book", "drive", round.driveId, { roundId, studentId, interviewerId, startsAt: win.start.toISOString(), minutes });
  refresh(round.driveId, roundId);
  const note = p.data.notify === false ? "" : await emailInterview(u.id, claim.id, "booked");
  return { ok: true, message: `Booked with ${who}.${note}` };
}

/** openings FR-A19: an interview set without Google Calendar, or a new time for one. Nothing is emailed. */
export async function setInterviewByHand(input: unknown): Promise<ActionResult> {
  const u = await hiring();
  const p = bookSchema.extend({ link: z.string().max(1000) }).safeParse(input);
  if (!p.success) return { error: "That didn’t work. Reload the page and try again." };
  if (!(await reachesRound(u, p.data.roundId, p.data.studentId))) return { error: NOT_HERE };
  try {
    await notYours(u.id, { users: [p.data.studentId] });
    const { who, driveId } = await setInterview(u.id, p.data);
    refresh(driveId, p.data.roundId);
    return { ok: true, message: `Set with ${who}. Send the candidate the message.` };
  } catch (e) {
    return e instanceof Refused ? { error: e.message } : clash(e);
  }
}

const rescheduleSchema = slotSchema.extend({ bookingId: id });

export async function rescheduleInterview(input: unknown): Promise<ActionResult> {
  const u = await hiring();
  if (!googleConfigured()) return { error: NOT_SET_UP };
  const p = rescheduleSchema.safeParse(input);
  if (!p.success) return { error: "That didn’t work. Reload the page and try again." };
  const { bookingId, interviewerId, date, time, minutes } = p.data;
  const win = parseSlot(date, time, minutes);
  if ("error" in win) return win;
  const bk = await prisma.interviewBooking.findUnique({
    where: { id: bookingId },
    include: { scorecard: { select: { bookingId: true } }, student: { select: { name: true, email: true } }, round: { select: { driveId: true, order: true, drive: { select: { title: true } } } } },
  });
  if (!bk || bk.status !== "BOOKED" || !(await reachesRound(u, bk.roundId, bk.studentId))) return { error: "Only booked interviews can be rescheduled." };
  const no = await whyNotYours(u.id, { users: [bk.studentId] });
  if (no) return { error: no };
  if (!bk.eventId) return { error: "This interview was set without Google Calendar. Reload the page and move it there." };
  if (bk.scorecard) return { error: "The interviewer has already sent a scorecard, so this interview can't be moved." };
  const same = interviewerId === bk.interviewerId;
  // Same calendar: the booking's own event must not count as busy (freeBusy can't leave it out).
  const slot = await claimSlot({ roundId: bk.roundId, studentId: bk.studentId, interviewerId }, win, same ? bk.eventId : null);
  if ("error" in slot) return slot;

  let next = { eventId: bk.eventId, meetUrl: bk.meetUrl };
  let created = false;
  try {
    const moved = same && bk.eventId ? await moveEvent(slot.access, bk.eventId, win.start, win.end) : "missing";
    if (moved === "missing") {
      next = await createEvent(slot.access, eventBody({ studentName: bk.student.name, studentEmail: bk.student.email, interviewerEmail: slot.email, driveTitle: bk.round.drive.title, roundOrder: bk.round.order, start: win.start, end: win.end, requestId: `${bk.id}-${Date.now()}` }));
      created = true;
    }
  } catch {
    return { error: "Couldn't reach Google Calendar. The interview was not moved. Try again." };
  }
  try {
    await prisma.interviewBooking.update({ where: { id: bk.id }, data: { interviewerId, startsAt: win.start, minutes, ...next } });
  } catch (e) {
    // Put Google back the way the app still records it.
    const undo = created ? deleteEvent(slot.access, next.eventId!) : moveEvent(slot.access, bk.eventId!, bk.startsAt, new Date(bk.startsAt.getTime() + bk.minutes * 60_000));
    await undo.catch(() => console.error("interview reschedule: Google left out of step after a failed save", { bookingId }));
    return clash(e);
  }
  // Only once saved: take the old event off the previous interviewer's calendar (best effort).
  const old = bk.eventId;
  if (created && !same && old) await accessFor(bk.interviewerId).then((a) => deleteEvent(a, old)).catch(() => {});
  await audit(u.id, "interview.reschedule", "drive", bk.round.driveId, { bookingId, interviewerId, startsAt: win.start.toISOString(), minutes });
  refresh(bk.round.driveId, bk.roundId);
  const note = p.data.notify === false ? "" : await emailInterview(u.id, bookingId, "moved");
  return { ok: true, message: `Moved to the new time with ${slot.name}.${note}` };
}

export async function cancelInterview(bookingId: string, notify = true): Promise<ActionResult> {
  const u = await hiring();
  if (!isId(bookingId)) return { error: "That didn’t work. Reload the page and try again." };
  const bk = await prisma.interviewBooking.findUnique({ where: { id: bookingId }, include: { round: { select: { driveId: true } } } });
  if (!bk || bk.status !== "BOOKED" || !(await reachesRound(u, bk.roundId, bk.studentId))) return { error: "Only booked interviews can be cancelled." };
  const no = await whyNotYours(u.id, { users: [bk.studentId] });
  if (no) return { error: no };
  if (bk.eventId) {
    try {
      await deleteEvent(await accessFor(bk.interviewerId), bk.eventId);
    } catch (e) {
      // A disconnected calendar can't be reached; cancel in the app anyway so HR isn't stuck.
      if (!(e instanceof CalendarDisconnected)) return { error: "Couldn't reach Google Calendar. The interview is still booked. Try again." };
    }
  }
  await prisma.interviewBooking.update({ where: { id: bk.id }, data: { status: "CANCELLED", why: null, askedAt: new Date() } });
  await audit(u.id, "interview.cancel", "drive", bk.round.driveId, { bookingId });
  refresh(bk.round.driveId, bk.roundId);
  const note = notify === false || !bk.eventId ? "" : await emailInterview(u.id, bk.id, "cancelled");
  return { ok: true, message: `Interview cancelled.${note}` };
}

const scoreSchema = z.object({ bookingId: id, ratings: z.record(z.string().max(60), z.number()), recommendation: z.string().max(10), notes: z.string().max(5000) });

export async function submitScorecard(input: unknown): Promise<ActionResult> {
  const u = await interviewing();
  const p = scoreSchema.safeParse(input);
  if (!p.success) return { error: "That didn’t work. Reload the page and try again." };
  const bk = await prisma.interviewBooking.findUnique({ where: { id: p.data.bookingId }, include: { round: { select: { driveId: true, criteria: true } } } });
  if (!bk) return { error: "Interview not found." };
  const decided = !!(await prisma.roundDecision.findUnique({ where: { roundId_userId: { roundId: bk.roundId, userId: bk.studentId } }, select: { roundId: true } }));
  if (!canEditScorecard(u, bk, decided)) {
    if (decided) return { error: "HR has already decided this round, so the scorecard is locked." };
    if (bk.status !== "CANCELLED" && bk.startsAt > new Date()) return { error: `The scorecard opens when the interview starts, ${fmtIST(bk.startsAt)}.` };
    return { error: "Interview not found." };
  }
  const [mine] = await yours(u.id, { users: [bk.studentId] });
  if (mine?.own || (mine && u.role !== "INTERVIEWER")) return { error: "You referred this person, or it’s your own interview. Someone else has to send the scorecard." };
  const sc = parseScorecard(p.data, bk.round.criteria);
  if ("error" in sc) return sc;
  if (await needsProof(bk.id)) return { error: "This round needs a picture of the interview. Add it on this page, then send the scorecard." };
  const data = { ...sc, authorId: u.id };
  await prisma.$transaction([
    prisma.scorecard.upsert({ where: { bookingId: bk.id }, create: { bookingId: bk.id, ...data }, update: data }),
    prisma.interviewBooking.update({ where: { id: bk.id }, data: { status: "DONE" } }),
  ]);
  await audit(u.id, "interview.scorecard", "drive", bk.round.driveId, { bookingId: bk.id, recommendation: sc.recommendation });
  refresh(bk.round.driveId, bk.roundId);
  revalidatePath(`/console/interviews/${bk.id}`);
  return { ok: true, message: "Scorecard saved." };
}

/** hiring-plan FR-B1: the signed-in interviewer's own hours, never another's. */
export async function saveInterviewHours(input: { hours: unknown; most: unknown; link: unknown }): Promise<ActionResult> {
  const u = await interviewing();
  try {
    await saveHours(u.id, { hours: input?.hours, most: input?.most, link: input?.link });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message };
  }
  revalidatePath("/console", "layout");
  return { ok: true, message: "Saved. New interviews go into these hours. Those you already have stay." };
}

/** hiring-plan FR-B3, FR-B4, FR-B7: yes, another time, or none, for the interview's own interviewer. */
export async function answerInterview(bookingId: string, input: unknown): Promise<ActionResult> {
  const u = await interviewing();
  const done = await tell({ interviewer: u.id }, bookingId, input);
  revalidatePath("/console", "layout");
  return done;
}

export async function otherTimes(bookingId: string): Promise<Choices> {
  const u = await interviewing();
  return choices({ interviewer: u.id }, bookingId);
}

/** hiring-plan FR-B8. */
export async function interviewMissed(bookingId: string): Promise<ActionResult> {
  const u = await interviewing();
  try {
    await missed(u, bookingId);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message };
  }
  revalidatePath("/console", "layout");
  return { ok: true };
}

export async function disconnectCalendar(): Promise<ActionResult> {
  const u = await interviewing();
  const c = await prisma.calendarConnection.findUnique({ where: { userId: u.id } });
  if (!c) return { ok: true };
  try {
    await revoke(open<string>(c.refreshTokenEnc, "google-refresh", { actorId: u.id }));
  } catch { /* an unreadable token is dropped below anyway */ }
  await prisma.calendarConnection.delete({ where: { userId: u.id } });
  await audit(u.id, "calendar.disconnect", "user", u.id);
  revalidatePath("/account/calendar");
  return { ok: true, message: "Google Calendar disconnected." };
}
