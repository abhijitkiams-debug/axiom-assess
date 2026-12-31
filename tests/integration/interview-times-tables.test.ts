// hiring-plan task 11 (BR-3, AC-4): what the database itself refuses about interview times, held ones included, and the way back to release 21.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_TIMES, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('neha', 'Neha', 'INTERVIEWER', 'x'), ('omar', 'Omar', 'INTERVIEWER', 'x'), ('p1', 'P1', 'CANDIDATE', 'x'), ('p2', 'P2', 'CANDIDATE', 'x'), ('p3', 'P3', 'CANDIDATE', 'x')`);
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, criteria) VALUES ('second', 'home-drive', 3, 'Second', 'INTERVIEW', '{Clarity}')`);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const file = (name: string) => prismaCli(["db", "execute", "--file", `prisma/migrations/9k_interview_times/${name}`, "--url", d.url], d.url);
const book = (id: string, who: string, by: string, at: string, status = "BOOKED", round = "home-round2") =>
  `INSERT INTO "InterviewBooking"(id, "roundId", "studentId", "interviewerId", "startsAt", minutes, status, "createdById") VALUES ('${id}', '${round}', '${who}', '${by}', '2030-01-07 ${at}', 30, '${status}', 'x')`;
const BY = /InterviewBooking_interviewer_time/, FOR = /InterviewBooking_student_time/;

test("an interview from before has nothing asked", opts, async () => {
  assert.deepEqual(await d.query(`SELECT "askedAt" AS a, "interviewerYesAt" AS i, "studentYesAt" AS s, changes, tried, why FROM "InterviewBooking" WHERE id = 'home-booking'`), [{ a: null, i: null, s: null, changes: null, tried: null, why: null }]);
});

test("nobody interviews, or is interviewed, twice at one time, held or booked; back to back is fine, and a cancelled one takes no time", opts, async () => {
  await d.query(book("a", "p1", "neha", "10:00", "HELD"));
  await no(book("b", "p2", "neha", "10:15"), BY);
  await no(book("b", "p2", "neha", "09:45", "HELD"), BY);
  await no(book("b", "p1", "omar", "10:29", "HELD", "second"), FOR);
  await d.query(book("b", "p2", "neha", "10:30"));
  await d.query(book("c", "p3", "neha", "09:30", "HELD"));
  await d.query(book("d", "p1", "omar", "10:00", "CANCELLED", "second"));
  await no(`UPDATE "InterviewBooking" SET status = 'BOOKED' WHERE id = 'd'`, FOR);
  await no(`UPDATE "InterviewBooking" SET "startsAt" = '2030-01-07 10:20' WHERE id = 'b'`, BY);
  await no(`UPDATE "InterviewBooking" SET minutes = 31 WHERE id = 'c'`, BY);
  await d.query(`UPDATE "InterviewBooking" SET status = 'CANCELLED' WHERE id = 'a'`);
  await d.query(`UPDATE "InterviewBooking" SET status = 'BOOKED' WHERE id = 'd'`);
});

test("the reasons, the changes and an interviewer's hours stay in their range", opts, async () => {
  await no(`UPDATE "InterviewBooking" SET why = 'BECAUSE' WHERE id = 'a'`, /InterviewBooking_why_check/);
  await no(`UPDATE "InterviewBooking" SET changes = 4 WHERE id = 'a'`, /InterviewBooking_changes_check/);
  await no(`INSERT INTO "InterviewHours"("userId", hours, most) VALUES ('neha', '[]', 0)`, /InterviewHours_most_check/);
});

test("hours stay inside the company, and the other company's are not there", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    await assert.rejects(app.$executeRawUnsafe(`INSERT INTO "InterviewHours"("userId", hours, most) VALUES ('other-admin', '[]', 2)`), /not found in this company/);
    assert.equal(await app.interviewHours.count({ where: { companyId: "other" } }), 0);
    assert.equal(await app.interviewHours.count(), 1);
  } finally { await app.$disconnect(); }
});

test("going back: held times are cancelled, booked ones stay; the undo is refused while there is something to lose, and can be run again", opts, async () => {
  assert.match(file("undo.sql").out, /held times, interviewers' hours or arranged interviews exist/);
  const held = file("release-held.sql");
  assert.equal(held.code, 0, held.out);
  assert.deepEqual(await d.query(`SELECT id, status::text, why FROM "InterviewBooking" WHERE id IN ('b', 'c', 'd') ORDER BY id`), [{ id: "b", status: "BOOKED", why: null }, { id: "c", status: "CANCELLED", why: "AGAIN" }, { id: "d", status: "BOOKED", why: null }]);
  assert.match(file("undo.sql").out, /held times, interviewers' hours/);
  for (const sql of EMPTY_TIMES) await d.query(sql);
  const rows = await d.query(`SELECT count(*)::int AS n FROM "InterviewBooking"`);
  const u = file("undo.sql");
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT count(*)::int AS n FROM "InterviewBooking"`), rows);
  assert.deepEqual(await d.query(`SELECT enumlabel AS l FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname LIKE 'BookingStatus%' ORDER BY enumsortorder`), [{ l: "BOOKED" }, { l: "CANCELLED" }, { l: "DONE" }]);
  assert.deepEqual(await d.query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'InterviewHours' OR (table_name = 'InterviewBooking' AND column_name IN ('askedAt', 'interviewerYesAt', 'studentYesAt', 'interviewerSince', 'studentSince', 'changes', 'tried', 'why'))`), []);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
