/** notify-students: the three student emails. Pure builders; no password is ever included. */
import { cleanHeader } from "./mail";
import { testLinkUrl } from "./test-link";
import { fmtIST } from "./interviews";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const SIGN = ["", "The hiring team"];

/** Text lines to {text, html}; a line that is a URL becomes a link. */
function render(subject: string, lines: string[]) {
  const html = lines.filter((l, i) => l || lines[i - 1]).map((l) => (/^https?:\/\//.test(l) ? `<p><a href="${esc(l)}">${esc(l)}</a></p>` : l ? `<p>${esc(l)}</p>` : "")).join("");
  return { subject: cleanHeader(subject), text: lines.join("\n"), html };
}

export function buildTestOpenEmail(s: { name: string }, test: { id: string; title: string }, closesAt: Date, baseUrl: string) {
  return render(`${test.title} is open`, [
    `Hello ${cleanHeader(s.name)},`, "",
    `${cleanHeader(test.title)} is open for you now. It closes ${fmtIST(closesAt)} (IST).`, "",
    "Sign in and start here:", testLinkUrl(baseUrl, test.id), "",
    "Find a quiet spot and a steady connection before you start.", ...SIGN,
  ]);
}

export function buildNextRoundEmail(s: { name: string }, r: { driveTitle: string; order: number; title: string; assessmentId: string | null }, baseUrl: string) {
  const next = r.assessmentId
    ? ["Your test for this round is ready. Sign in and start here:", testLinkUrl(baseUrl, r.assessmentId)]
    : ["The hiring team will book a time with you and send the details."];
  return render(`You're in round ${r.order} of ${r.driveTitle}`, [
    `Hello ${cleanHeader(s.name)},`, "",
    `You've moved on to round ${r.order} of ${cleanHeader(r.driveTitle)}: ${cleanHeader(r.title)}.`, "",
    ...next, ...SIGN,
  ]);
}

export type InterviewChange = "booked" | "moved" | "cancelled";

export function buildInterviewEmail(s: { name: string }, change: InterviewChange, b: { driveTitle: string; startsAt: Date; minutes: number; meetUrl: string | null }) {
  const when = `${fmtIST(b.startsAt)} (IST), ${b.minutes} min`;
  if (change === "cancelled") {
    return render(`Interview cancelled: ${b.driveTitle}`, [
      `Hello ${cleanHeader(s.name)},`, "",
      `Your interview for ${cleanHeader(b.driveTitle)} on ${fmtIST(b.startsAt)} (IST) is cancelled.`,
      "The hiring team will contact you if there's a new time.", ...SIGN,
    ]);
  }
  return render(`${change === "moved" ? "New time for your interview" : "Your interview"}: ${b.driveTitle}`, [
    `Hello ${cleanHeader(s.name)},`, "",
    `${change === "moved" ? "Your interview has moved." : "Your interview is booked."} ${cleanHeader(b.driveTitle)}, ${when}.`, "",
    ...(b.meetUrl ? ["Join on Google Meet:", b.meetUrl, ""] : []),
    "Join a few minutes early from a quiet spot with a working camera.", ...SIGN,
  ]);
}

/** shortcut: dedupe within the clock hour, not a rolling hour; pressing again in a later hour re-sends to everyone. */
export const notifyBatchKey = (kind: "test-open" | "next-round", id: string, now = new Date()) => `${kind}:${id}:${now.toISOString().slice(0, 13)}`;
