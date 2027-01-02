/** What a candidate sees of their own interviews, what waits for an interviewer, and the way in through a private link (hiring-plan FR-B3, BR-6, AC-9). */
import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { ActionResult } from "@/app/console/actions";
import { companyOfSlug } from "../company";
import { prisma, runAs } from "../db";
import { fmtSlot, type BookingStatus } from "../interviews";
import { fingerprint } from "../openings/applicants";
import { ROUNDS, standing } from "../plan/inround";
import { Refused } from "../people/changes";
import { answer, fixed, timesFor, type Answered, type By } from "./times";

/**
 * Everything a candidate's page gets, and no more: never a score, a mark, a rating or somebody else (BR-6). `ask`: they haven't answered. `looking`: the
 * plan has no time for them yet. `hr`: HR will arrange it. A time that was given back isn't shown.
 */
export type Mine = { id: string; job: string; state: "ask" | "waiting" | "booked" | "over" | "looking" | "hr"; startsAt: Date | null; minutes: number; link: string | null; interviewer: string | null; fixed: string | null; asked: Date | null };
type Row = { id: string; job: string; startsAt: Date; minutes: number; link: string | null; interviewer: string; status: BookingStatus; why: string | null; said: boolean; askedAt: Date | null; changes: number | null };

/** Those in a job whose plan runs, until HR decides the round. */
export async function mine(who: Extract<By, { candidate: string }>, now = new Date()): Promise<Mine[]> {
  const me = Prisma.sql`${who.candidate}`;
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT b."id", d."title" AS job, b."startsAt", b."minutes", b."meetUrl" AS link, split_part(btrim(i."name"), ' ', 1) AS interviewer, b."status"::text AS status, b."why", b."studentYesAt" IS NOT NULL AS said, b."askedAt", b."changes"
    FROM ${ROUNDS} JOIN "InterviewBooking" b ON b."roundId" = r."id" JOIN "User" i ON i."id" = b."interviewerId"
    WHERE b."studentId" = ${me} AND ${who.openingId === undefined ? Prisma.sql`TRUE` : Prisma.sql`p."id" = ${who.openingId}`} AND ${standing(me)}
      AND EXISTS (SELECT 1 FROM "DriveRound" z WHERE z."driveId" = r."driveId" AND z."moves" = 'PLAN') ORDER BY b."startsAt", b."id"`;
  return rows.flatMap((b): Mine[] => {
    const none = { id: b.id, job: b.job, startsAt: null, minutes: b.minutes, link: null, interviewer: null, fixed: null, asked: null };
    if (b.status === "CANCELLED") return b.why === "MISSED" ? [] : [{ ...none, state: b.why === "AGAIN" ? "looking" : "hr" }];
    if (b.status === "HELD" && b.startsAt <= now) return [{ ...none, state: "looking" }];
    const over = b.status === "DONE" || +b.startsAt + b.minutes * 60_000 <= +now;
    const state = over ? "over" : b.status === "BOOKED" ? "booked" : b.said ? "waiting" : "ask";
    return [{ ...none, state, startsAt: b.startsAt, link: over ? null : b.link, interviewer: b.interviewer, fixed: over ? null : fixed(b, now), asked: b.askedAt }];
  });
}

/** The times that wait for this interviewer's yes. */
export const timesToAnswer = (userId: string, now = new Date()) =>
  prisma.interviewBooking.findMany({ where: { interviewerId: userId, status: "HELD", interviewerYesAt: null, startsAt: { gt: now } }, select: { id: true, startsAt: true, askedAt: true, createdAt: true, student: { select: { name: true } }, round: { select: { title: true, drive: { select: { title: true } } } } } });

/**
 * For whoever holds the private link they got when they applied, about that job alone. Null for a link HR made, or HR could answer for them, and for an
 * application HR marked as another's. Null too where the account wasn't made for this very application: whoever typed its email holds this link, and may
 * be somebody else (as in openings/password.ts). Its owner answers signed in.
 */
export async function throughLink<T>(slug: string, code: string, work: (who: Extract<By, { candidate: string }>) => Promise<T>): Promise<T | null> {
  const company = await companyOfSlug(slug);
  return company && runAs(company.id, async () => {
    const a = await prisma.application.findFirst({ where: { statusHash: fingerprint(code), linkById: null, sameAsId: null, withdrawnAt: null, stoppedAt: null, accountMade: true, user: { role: "CANDIDATE", active: true } }, select: { userId: true, openingId: true, createdAt: true, user: { select: { createdAt: true } } } });
    return a?.userId && a.user!.createdAt >= a.createdAt ?work({ candidate: a.userId, openingId: a.openingId }) : null;
  });
}

const answerSchema = z.object({ say: z.enum(["yes", "none", "other"]), startsAt: z.string().max(40), asked: z.string().max(40), to: z.string().max(40).optional() });
/** An answer as a page sends it, for whoever the caller has made sure it is. */
export async function tell(who: By, id: string, input: unknown): Promise<ActionResult> {
  const p = answerSchema.safeParse(input);
  if (!p.success) return { error: "That didn’t work. Reload the page and try again." };
  try {
    return said(await answer(who, id, p.data), "interviewer" in who);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message };
  }
}

export type Choices = { times: string[] } | { error: string };
export async function choices(who: By, id: string): Promise<Choices> {
  try {
    return { times: (await timesFor(who, id)).map((d) => d.toISOString()) };
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message };
  }
}

/** What the page says after an answer. */
export function said(a: Answered, interviewer: boolean): ActionResult {
  if ("changed" in a) return { error: a.changed ? `This interview has changed since. It’s now ${fmtSlot(a.changed)}. Nothing was saved, so please look again and answer.` : "This time is no longer held. Nothing was saved." };
  const message = {
    waiting: interviewer ? "Thank you. It’s booked once the candidate says yes too." : "Thank you. It’s booked once your interviewer says yes too. This page shows it.",
    booked: interviewer ? "Booked. You’ll find it under Upcoming." : "It’s booked.",
    next: "Thank you. Someone else will be asked.",
    hr: "Thank you for telling us. HR will arrange a time with you.",
  }[a.state];
  return { ok: true, message };
}
