import { test } from "node:test";
import assert from "node:assert/strict";
import { askMessage, fmtSlot, avgRating, canEditScorecard, canSeeScorecard, eventBody, fmtIST, interviewMessage, istParts, meetingLink, overlaps, parseCriteria, parseScorecard, parseSlot } from "../../src/lib/interviews";

const now = new Date("2026-12-12T06:00:00Z"); // 11:30 am IST
const at = (iso: string) => new Date(iso);

test("parseSlot: IST date and time to a UTC window", () => {
  const s = parseSlot("2026-12-20", "15:30", 45, now);
  assert.ok(!("error" in s));
  assert.equal(s.start.toISOString(), "2026-12-20T10:00:00.000Z");
  assert.equal(s.end.toISOString(), "2026-12-20T10:45:00.000Z");
});

test("parseSlot: refuses past, malformed and odd lengths", () => {
  assert.deepEqual(parseSlot("2026-12-12", "09:00", 45, now), { error: "Pick a time in the future." });
  assert.ok("error" in parseSlot("2026-13-01", "10:00", 45, now));
  assert.ok("error" in parseSlot("2026-02-30", "10:00", 45, now));
  assert.ok("error" in parseSlot("2026-12-20", "25:00", 45, now));
  assert.ok("error" in parseSlot("2026-12-20", "9:5", 45, now));
  assert.ok("error" in parseSlot("2026-12-20", "10:00", 40, now));
});

test("overlaps: half-open intervals", () => {
  const a = { start: at("2026-12-20T10:00:00Z"), end: at("2026-12-20T11:00:00Z") };
  assert.equal(overlaps(a, { start: at("2026-12-20T11:00:00Z"), end: at("2026-12-20T12:00:00Z") }), false);
  assert.equal(overlaps(a, { start: at("2026-12-20T09:00:00Z"), end: at("2026-12-20T10:00:00Z") }), false);
  assert.equal(overlaps(a, { start: at("2026-12-20T10:30:00Z"), end: at("2026-12-20T11:30:00Z") }), true);
});

test("parseCriteria: 1-8 unique names of 1-60 chars", () => {
  assert.deepEqual(parseCriteria([" Coding ", "", "Communication"]), ["Coding", "Communication"]);
  assert.ok("error" in (parseCriteria([]) as object));
  assert.ok("error" in (parseCriteria(Array.from({ length: 9 }, (_, i) => `C${i}`)) as object));
  assert.ok("error" in (parseCriteria(["Coding", "coding"]) as object));
  assert.ok("error" in (parseCriteria(["x".repeat(61)]) as object));
});

test("parseScorecard: ratings match the criteria, 1-5 integers, known recommendation, notes cap", () => {
  const c = ["Coding", "Communication"];
  const ok = parseScorecard({ ratings: { Coding: 4, Communication: 3 }, recommendation: "HOLD", notes: " Good " }, c);
  assert.deepEqual(ok, { ratings: { Coding: 4, Communication: 3 }, recommendation: "HOLD", notes: "Good" });
  assert.ok("error" in parseScorecard({ ratings: { Coding: 4 }, recommendation: "HIRE", notes: "" }, c));
  assert.ok("error" in parseScorecard({ ratings: { Coding: 4, Communication: 3, Extra: 2 }, recommendation: "HIRE", notes: "" }, c));
  for (const bad of [0, 6, 2.5]) assert.ok("error" in parseScorecard({ ratings: { Coding: bad, Communication: 3 }, recommendation: "HIRE", notes: "" }, c));
  assert.ok("error" in parseScorecard({ ratings: { Coding: 4, Communication: 3 }, recommendation: "PASS", notes: "" }, c));
  assert.ok("error" in parseScorecard({ ratings: { Coding: 4, Communication: 3 }, recommendation: "HIRE", notes: "x".repeat(2001) }, c));
  assert.ok("error" in parseScorecard({ ratings: {}, recommendation: "HIRE", notes: "" }, []));
});

test("canSeeScorecard: HR, Super Admin and the student's interviewers in this drive only", () => {
  const ids = [{ interviewerId: "i1", status: "BOOKED" as const }];
  assert.equal(canSeeScorecard({ id: "h", role: "HR" }, ids), true);
  assert.equal(canSeeScorecard({ id: "s", role: "SUPER_ADMIN" }, ids), true);
  assert.equal(canSeeScorecard({ id: "i1", role: "INTERVIEWER" }, ids), true);
  assert.equal(canSeeScorecard({ id: "i2", role: "INTERVIEWER" }, ids), false);
  assert.equal(canSeeScorecard({ id: "i1", role: "COLLEGE_ADMIN" }, ids), false);
});

test("canEditScorecard: assigned interviewer or HR, live booking, before HR decides", () => {
  const b = { interviewerId: "i1", status: "BOOKED" as const, startsAt: at("2026-12-12T05:00:00Z") }; // already started
  assert.equal(canEditScorecard({ id: "i1", role: "INTERVIEWER" }, b, false), true);
  assert.equal(canEditScorecard({ id: "h", role: "HR" }, b, false), true);
  assert.equal(canEditScorecard({ id: "i1", role: "INTERVIEWER" }, b, true), false);
  assert.equal(canEditScorecard({ id: "i2", role: "INTERVIEWER" }, b, false), false);
  assert.equal(canEditScorecard({ id: "i1", role: "INTERVIEWER" }, { ...b, status: "CANCELLED" }, false), false);
  assert.equal(canEditScorecard({ id: "i1", role: "INTERVIEWER" }, { ...b, status: "DONE" }, false), true);
});

test("eventBody: title, Meet request, attendees", () => {
  const p = { studentName: "Anika Chopra", studentEmail: "a@x.example", interviewerEmail: "i@x.example", driveTitle: "FDE drive", roundOrder: 2, start: at("2026-12-20T10:00:00Z"), end: at("2026-12-20T10:45:00Z"), requestId: "b1" };
  const e = eventBody(p) as { summary: string; attendees: { email: string }[]; conferenceData: { createRequest: { requestId: string; conferenceSolutionKey: { type: string } } }; start: { dateTime: string } };
  assert.equal(e.summary, "Interview: Anika Chopra · FDE drive round 2");
  assert.deepEqual(e.attendees.map((a) => a.email), ["i@x.example", "a@x.example"]);
  assert.equal(e.conferenceData.createRequest.requestId, "b1");
  assert.equal(e.conferenceData.createRequest.conferenceSolutionKey.type, "hangoutsMeet");
  assert.equal(e.start.dateTime, "2026-12-20T10:00:00.000Z");
  const noMail = eventBody({ ...p, studentEmail: null }) as { attendees: unknown[] };
  assert.equal(noMail.attendees.length, 1);
});

test("istParts gives the IST date and time a form pre-fills with", () => {
  assert.deepEqual(istParts(at("2026-12-20T18:45:00Z")), { date: "2026-12-21", time: "00:15" });
  const back = parseSlot(istParts(at("2026-12-20T10:00:00Z")).date, istParts(at("2026-12-20T10:00:00Z")).time, 45, now);
  assert.ok(!("error" in back) && back.start.toISOString() === "2026-12-20T10:00:00.000Z");
});

test("fmtIST shows India time", () => {
  assert.match(fmtIST(at("2026-12-20T10:00:00Z")), /20 Dec 2026.*0?3:30\s?pm/i);
});

// specs/bugs/interview-scorecard-gaps
test("canSeeScorecard: a cancelled booking no longer grants access", () => {
  assert.equal(canSeeScorecard({ id: "i1", role: "INTERVIEWER" }, [{ interviewerId: "i1", status: "CANCELLED" }]), false);
  assert.equal(canSeeScorecard({ id: "i1", role: "INTERVIEWER" }, [{ interviewerId: "i1", status: "CANCELLED" }, { interviewerId: "i1", status: "BOOKED" }]), true);
});

test("canEditScorecard: opens only once the interview has started", () => {
  const b = { interviewerId: "i1", status: "BOOKED" as const, startsAt: at("2026-12-12T07:00:00Z") };
  assert.equal(canEditScorecard({ id: "i1", role: "INTERVIEWER" }, b, false, now), false);
  assert.equal(canEditScorecard({ id: "h", role: "HR" }, b, false, now), false);
  assert.equal(canEditScorecard({ id: "i1", role: "INTERVIEWER" }, b, false, at("2026-12-12T07:00:00Z")), true);
});

test("avgRating: mean of the ratings to one decimal, null when none", () => {
  assert.equal(avgRating({ a: 4, b: 5, c: 4 }), 4.3);
  assert.equal(avgRating({}), null);
  assert.equal(avgRating(null), null);
});

test("a meeting link is https with a host and no sign-in inside, or left out (openings FR-A19)", () => {
  assert.equal(meetingLink("  "), null);
  assert.equal(meetingLink(" https://meet.example.com/abc "), "https://meet.example.com/abc");
  for (const bad of ["http://meet.example.com", "javascript:alert(1)", "meet.example.com/abc", "https://user:pw@meet.example.com", "https://localhost", `https://meet.example.com/${"a".repeat(500)}`])
    assert.ok(typeof meetingLink(bad) === "object" && meetingLink(bad), bad.slice(0, 40));
});

test("the message HR copies says when, for how long and where, or that it is off", () => {
  const b = { name: "Meera Joshi", title: "Accounts Executive", startsAt: new Date("2026-12-30T05:30:00Z"), minutes: 45, link: "https://meet.example.com/abc" };
  const on = interviewMessage(b, false);
  for (const part of ["Meera Joshi", "Accounts Executive", "30 Dec 2026", "11:00", "IST", "45 minutes", "https://meet.example.com/abc"]) assert.ok(on.includes(part), part);
  assert.ok(!interviewMessage({ ...b, link: null }, false).includes("http"));
  const off = interviewMessage(b, true);
  assert.match(off, /cancelled/);
  assert.ok(!off.includes("http"));
});

test("what HR sends while a time waits for a yes: where to answer, and no private link", () => {
  assert.equal(askMessage({ name: "Asha", title: "Field officer", url: "https://x.test/login" }), "Hi Asha, we have a time for your Field officer interview. Please say if it suits you: sign in at https://x.test/login, or open the page you got when you applied.");
});

test("a time to choose from says its weekday", () => { assert.match(fmtSlot(new Date("2030-01-08T08:30:00Z")), /^Tue, 8 Jan.*2:00 pm$/); });
