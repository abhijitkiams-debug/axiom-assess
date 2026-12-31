/** Pure interview-scheduling rules (no auth/db imports, so node:test can load it). specs/features/interview-scheduling */
import type { Role } from "./session";

export type Recommendation = "HIRE" | "NO_HIRE" | "HOLD";
/** HELD: a time the hiring plan proposed and both have yet to agree to. It takes up the time, and nothing else. */
export type BookingStatus = "HELD" | "BOOKED" | "CANCELLED" | "DONE";
export const agreed = (s: BookingStatus) => s === "BOOKED" || s === "DONE";

export const LENGTHS = [30, 45, 60, 90] as const;
export const REC_LABEL: Record<Recommendation, string> = { HIRE: "Hire", NO_HIRE: "No hire", HOLD: "Hold" };
export const NOTES_MAX = 2000;
const IST_OFFSET_MIN = 330;

type Win = { start: Date; end: Date };

/** `date` YYYY-MM-DD and `time` HH:MM in IST → a UTC window. */
export function parseSlot(date: string, time: string, minutes: number, now = new Date()): Win | { error: string } {
  if (!(LENGTHS as readonly number[]).includes(minutes)) return { error: "Pick a length of 30, 45, 60 or 90 minutes." };
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return { error: "Enter a valid date and time." };
  const [y, mo, da, h, mi] = [+d[1], +d[2], +d[3], +t[1], +t[2]];
  const utc = Date.UTC(y, mo - 1, da, h, mi) - IST_OFFSET_MIN * 60_000;
  const back = new Date(utc + IST_OFFSET_MIN * 60_000);
  if (h > 23 || mi > 59 || back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== da) return { error: "Enter a valid date and time." };
  if (utc <= now.getTime()) return { error: "Pick a time in the future." };
  return { start: new Date(utc), end: new Date(utc + minutes * 60_000) };
}

export const overlaps = (a: Win, b: Win) => a.start < b.end && b.start < a.end;

export function parseCriteria(input: string[]): string[] | { error: string } {
  const list = input.map((s) => String(s).trim()).filter(Boolean);
  if (list.length < 1 || list.length > 8) return { error: "Add 1 to 8 criteria." };
  if (list.some((s) => s.length > 60)) return { error: "Each criterion can be up to 60 characters." };
  if (new Set(list.map((s) => s.toLowerCase())).size !== list.length) return { error: "Each criterion must be different." };
  return list;
}

export function parseScorecard(input: unknown, criteria: string[]): { ratings: Record<string, number>; recommendation: Recommendation; notes: string } | { error: string } {
  if (!criteria.length) return { error: "HR hasn't set the criteria for this round yet." };
  const i = (input ?? {}) as { ratings?: unknown; recommendation?: unknown; notes?: unknown };
  const r = i.ratings && typeof i.ratings === "object" ? (i.ratings as Record<string, unknown>) : {};
  if (Object.keys(r).length !== criteria.length || !criteria.every((c) => c in r)) return { error: "Rate every criterion." };
  if (!criteria.every((c) => Number.isInteger(r[c]) && (r[c] as number) >= 1 && (r[c] as number) <= 5)) return { error: "Ratings are whole numbers from 1 to 5." };
  if (typeof i.recommendation !== "string" || !Object.hasOwn(REC_LABEL, i.recommendation)) return { error: "Choose Hire, No hire or Hold." };
  const notes = typeof i.notes === "string" ? i.notes.trim() : "";
  if (notes.length > NOTES_MAX) return { error: "Feedback can be up to 2,000 characters." };
  return { ratings: Object.fromEntries(criteria.map((c) => [c, r[c] as number])), recommendation: i.recommendation as Recommendation, notes };
}

const hiring = (role: Role) => role === "SUPER_ADMIN" || role === "HR";

/** HR and Super Admin see all scorecards; an interviewer only while they hold a live (not cancelled) interview with the student in this drive. */
export const canSeeScorecard = (viewer: { id: string; role: Role }, bookings: { interviewerId: string; status: BookingStatus }[]) =>
  hiring(viewer.role) || (viewer.role === "INTERVIEWER" && bookings.some((b) => b.interviewerId === viewer.id && agreed(b.status)));

/** The assigned interviewer (or HR / Super Admin) may write from the interview's start until HR decides the round. */
export const canEditScorecard = (viewer: { id: string; role: Role }, booking: { interviewerId: string; status: BookingStatus; startsAt: Date }, decided: boolean, now = new Date()) =>
  !decided && agreed(booking.status) &&booking.startsAt <= now && (hiring(viewer.role) || booking.interviewerId === viewer.id);

/** Mean of a scorecard's 1-5 ratings to one decimal; null when it has none. */
export function avgRating(ratings: unknown): number | null {
  const v = Object.values((ratings ?? {}) as Record<string, unknown>).filter((x): x is number => typeof x === "number");
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
}

export function eventBody(p: { studentName: string; studentEmail: string | null; interviewerEmail: string; driveTitle: string; roundOrder: number; start: Date; end: Date; requestId: string }) {
  return {
    summary: `Interview: ${p.studentName} · ${p.driveTitle} round ${p.roundOrder}`,
    start: { dateTime: p.start.toISOString() },
    end: { dateTime: p.end.toISOString() },
    attendees: [{ email: p.interviewerEmail }, ...(p.studentEmail ? [{ email: p.studentEmail }] : [])],
    conferenceData: { createRequest: { requestId: p.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } },
  };
}

/** The meeting link HR types for an interview set without Google Calendar; null when there is none. */
export function meetingLink(input: string): string | null | { error: string } {
  const s = input.trim();
  if (!s) return null;
  const u = URL.canParse(s) ? new URL(s) : null;
  return u && s.length <= 500 && u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password ? u.href : { error: "Enter the full meeting link, starting with https://" };
}

/** What HR sends the candidate themself, since nothing is emailed for an interview set without Google Calendar. */
export const interviewMessage = (b: { name: string; title: string; startsAt: Date; minutes: number; link: string | null }, cancelled: boolean) =>
  cancelled
    ? `Hi ${b.name}, your interview for ${b.title} on ${fmtIST(b.startsAt)} (IST) is cancelled.`
    : `Hi ${b.name}, your interview for ${b.title} is on ${fmtIST(b.startsAt)} (IST), for ${b.minutes} minutes.${b.link ? ` Join here: ${b.link}` : ""}`;

/** While a time waits for their yes. Axiom keeps no copy of a private link, so this leads to the sign-in page. */
export const askMessage = (b: { name: string; title: string; url: string }) =>
  `Hi ${b.name}, we have a time for your ${b.title} interview. Please say if it suits you: sign in at ${b.url}, or open the page you got when you applied.`;

/** The IST `date` (YYYY-MM-DD) and `time` (HH:MM) of an instant: the inverse of parseSlot, for pre-filling a form. */
export function istParts(d: Date): { date: string; time: string } {
  const ist = new Date(d.getTime() + IST_OFFSET_MIN * 60_000).toISOString();
  return { date: ist.slice(0, 10), time: ist.slice(11, 16) };
}

/** With its weekday, for choosing between times in the next two weeks. The same on the server and in every browser, which write am and pm differently. */
export const fmtSlot = (d: Date) => d.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })
  .replace(/\s([ap])m$/i, (_, x: string) => ` ${x.toLowerCase()}m`);
export const fmtIST =(d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
