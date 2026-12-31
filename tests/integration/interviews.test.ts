// openings FR-A19, BR-10, AC-A13: an interview set without Google Calendar, who may open the applicant's resume, and the scorecard reaching the
// leaderboard and what we knew at hiring. Google is not configured here, and any call that leaves this machine fails the test.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sealResume } from "../../src/lib/openings/apply";
import { moveIn } from "../../src/lib/openings/deciding";
import { openResume } from "../../src/lib/openings/resume";
import { saveOpening, setOpeningState } from "../../src/lib/openings/openings";
import { interviewers, setInterview } from "../../src/lib/interviews-server";
import { loadBoard } from "../../src/lib/drives-server";
import { hiringOf } from "../../src/lib/people/hiring";
import { saveCompany } from "../../src/lib/company";
import { prisma } from "../../src/lib/db";
import { todayIn } from "../../src/lib/people/fields";
import type { SessionUser } from "../../src/lib/session";
import { ACTOR, asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
for (const k of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"]) delete process.env[k];
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const actor = { ...ACTOR, today: todayIn("Asia/Kolkata") };
let d: Awaited<ReturnType<typeof peopleDb>>;
let job = "", drive = "";
const people: string[] = [];
let outside = 0;
const realFetch = globalThis.fetch;
const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
const as = (id: string, role: string) => ({ id, role, collegeId: null, name: id }) as unknown as SessionUser;
const set = (x: object = {}) => asHome(() => setInterview(actor.id, { roundId: "iv", studentId: people[0], interviewerId: "int", date: day(3), time: "11:00", minutes: 45, link: "https://meet.example.com/abc", ...x }));
const booking = (studentId: string) => asHome(() => prisma.interviewBooking.findUnique({ where: { roundId_studentId: { roundId: "iv", studentId } } }));
const PDF = Buffer.from("%PDF-1.4\nmade up\n%%EOF");

before(async () => {
  if (!hasTestDb) return;
  globalThis.fetch = (async () => { outside++; throw new Error("a call left the server"); }) as typeof fetch;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  for (const [id, role, active] of [["int", "INTERVIEWER", true], ["int2", "INTERVIEWER", true], ["gone", "INTERVIEWER", false], ["viewer", "VIEWER", true]] as const)
    await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, active) VALUES ('${id}', 'The ${id}', '${role}', 'x', '${id}@example.test', ${active})`);
  await asHome(async () => {
    await saveCompany(ACTOR, { name: "Acme India", slug: "acme" });
    job = await saveOpening(actor, null, { title: "Accounts Executive", roleId: "acc", description: "Books.", entityId: "acme", locationId: "pune", departmentId: null, employmentType: null, places: 2, lastDay: null });
    await setOpeningState(actor, job, "OPEN");
    drive = (await prisma.opening.findUniqueOrThrow({ where: { id: job } })).driveId;
  });
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, criteria) VALUES ('iv', '${drive}', 1, 'Interview', 'INTERVIEW', '{Clarity}')`);
  for (const id of ["a1", "a2"]) await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt") VALUES ('${id}', '${job}', 'Person ${id}', '${id}@example.test', 'Our site', 'yes', now())`);
  await asHome(async () => {
    for (const id of ["a1", "a2"]) await prisma.applicationFile.create({ data: { applicationId: id, ...sealResume({ name: `${id}.pdf`, type: "pdf", size: PDF.length, sha256: "x", bytes: PDF }, id) } });
    const r = await moveIn(actor, job, [{ id: "a1" }, { id: "a2" }]);
    assert.deepEqual(r.failed, []);
    for (const id of ["a1", "a2"]) people.push((await prisma.application.findUniqueOrThrow({ where: { id } })).userId!);
  });
});
after(async () => { globalThis.fetch = realFetch; await d?.close(); });

test("HR sets, moves and sets again an interview without Google; clashes and unfit choices are refused", opts, async () => {
  assert.deepEqual((await asHome(() => interviewers())).filter((x) => ["int", "int2", "gone", "viewer"].includes(x.id)), [{ id: "int", name: "The int", connected: false, hours: false }, { id: "int2", name: "The int2", connected: false, hours: false }]);
  for (const [x, why] of [
    [{ link: "http://meet.example.com" }, /https/], [{ date: "2020-01-01" }, /future/], [{ minutes: 7 }, /length/],
    [{ interviewerId: "gone" }, /interviewer/], [{ interviewerId: "viewer" }, /interviewer/], [{ studentId: "admin" }, /isn’t in this round/], [{ roundId: "none" }, /not found/i],
  ] as const) await refused(set(x), why);
  assert.equal(await booking(people[0]), null);

  await set();
  const b = (await booking(people[0]))!;
  assert.deepEqual([b.status, b.eventId, b.meetUrl, b.interviewerId, b.minutes], ["BOOKED", null, "https://meet.example.com/abc", "int", 45]);
  // The same interviewer, half an hour in; then right after it.
  await refused(set({ studentId: people[1], time: "11:30" }), /busy|another time/i);
  assert.equal(await booking(people[1]), null);
  await set({ studentId: people[1], time: "11:45", link: "" });
  assert.equal((await booking(people[1]))!.meetUrl, null);

  // Moving is setting it again; its own old time is not a clash, someone else's is.
  await set({ time: "10:45" });
  assert.equal((await booking(people[0]))!.id, b.id);
  await refused(set({ time: "11:15" }), /busy|another time/i);
  await set({ interviewerId: "int2", time: "11:15" });
  assert.equal((await booking(people[0]))!.interviewerId, "int2");

  await d.query(`UPDATE "InterviewBooking" SET status = 'CANCELLED' WHERE id = '${b.id}'`);
  await set();
  assert.deepEqual([(await booking(people[0]))!.id, (await booking(people[0]))!.status], [b.id, "BOOKED"]);
  assert.equal(outside, 0);
});

test("two people set for one interviewer at the same moment: one is refused", opts, async () => {
  const at = { interviewerId: "int2", date: day(9), time: "15:00" };
  const r = await Promise.allSettled(people.map((studentId) => set({ ...at, studentId })));
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  await set();
  await set({ studentId: people[1], date: day(4) , interviewerId: "int2" });
});

test("an interview booked through Google is not touched by setting it by hand", opts, async () => {
  await d.query(`UPDATE "InterviewBooking" SET "eventId" = 'ev' WHERE "studentId" = '${people[1]}'`);
  await refused(set({ studentId: people[1], date: day(5) }), /Google Calendar/);
  await d.query(`UPDATE "InterviewBooking" SET "eventId" = NULL WHERE "studentId" = '${people[1]}'`);
});

test("the booked interviewer opens that applicant's resume, logged, and no other; not once it is cancelled (BR-10)", opts, async () => {
  const open = (who: string, app: string) => asHome(() => openResume(as(who, who === "viewer" ? "VIEWER" : "INTERVIEWER"), app));
  assert.ok(Buffer.from((await open("int", "a1"))!.bytes).equals(PDF));
  const [{ n }] = await d.query<{ n: number }>(`SELECT count(*)::int AS n FROM "AuditLog" WHERE action = 'application.open' AND "actorId" = 'int' AND "entityId" = 'a1'`);
  assert.equal(n, 1);
  for (const [who, app] of [["int", "a2"], ["int2", "a1"], ["viewer", "a1"]]) assert.equal(await open(who, app), null, `${who} ${app}`);
  await d.query(`UPDATE "InterviewBooking" SET status = 'CANCELLED' WHERE "studentId" = '${people[0]}'`);
  assert.equal(await open("int", "a1"), null);
  await d.query(`UPDATE "InterviewBooking" SET status = 'BOOKED' WHERE "studentId" = '${people[0]}'`);
});

test("its scorecard shows on the leaderboard and in what we knew when they were hired (AC-A13)", opts, async () => {
  const { id } = (await booking(people[0]))!;
  await asHome(() => prisma.scorecard.create({ data: { bookingId: id, ratings: { Clarity: 4 }, recommendation: "HIRE", notes: "", authorId: "int" } }));
  await d.query(`UPDATE "InterviewBooking" SET status = 'DONE' WHERE id = '${id}'`);
  await refused(set({ date: day(6) }), /already sent a scorecard/);
  await d.query(`INSERT INTO "RoundDecision"("roundId", "userId", decision, "decidedById") VALUES ('iv', '${people[0]}', 'PASS', 'admin')`);
  const s = (await asHome(() => loadBoard(drive)))!.students.find((x) => x.userId === people[0])!;
  assert.equal(s.cells[0].decision, "PASS");
  assert.deepEqual((await asHome(() => hiringOf(people[0])))!.interviews.map((x) => [x.drive, x.recommendation, x.rating]), [["Accounts Executive", "HIRE", 4]]);
  assert.equal(outside, 0);
});
