// openings task 12 (AC-A10, BR-7, BR-8, DESIGN section 7): what goes by itself, and everything that must not.
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { closesOn, purgeOpenings } from "../../src/lib/openings/cleanup";
import { saveOpening, setOpeningState } from "../../src/lib/openings/openings";
import { purgeEveryCompany } from "../../src/lib/retention-server";
import { saveCompany } from "../../src/lib/company";
import { ACTOR, asHome, peopleDb, person } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const DUE = "2027-12-25"; // the job closes on 2026-12-25
let d: Awaited<ReturnType<typeof peopleDb>>;
let job = "", drive = "", n = 0;

const one = async (sql: string) => (await d.query<{ n: number }>(sql))[0].n;
const has = async (table: string, id: string) => (await one(`SELECT count(*)::int AS n FROM "${table}" WHERE id = '${id}'`)) === 1;
const purge = (today = DUE) => asHome(() => purgeOpenings(today));

const make = async () => {
  const id = await asHome(() => saveOpening(ACTOR, null, { title: "Accounts Executive", roleId: "acc", description: "Books.", entityId: "acme", locationId: "pune", departmentId: null, employmentType: null, places: 1, lastDay: null }));
  await asHome(() => setOpeningState(ACTOR, id, "OPEN"));
  const [{ d: driveId }] = await d.query<{ d: string }>(`SELECT "driveId" AS d FROM "Opening" WHERE id = '${id}'`);
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, "assessmentId") VALUES ('${driveId}-1', '${driveId}', 1, 'Aptitude', 'TEST', 't1')`);
  return [id, driveId];
};
const attempt = (user: string, test: string) => d.query(`INSERT INTO "Attempt"(id, "assessmentId", "candidateId", items, "deadlineAt", status, "submittedAt") VALUES ('${user}-${test}', '${test}', '${user}', '[]', now(), 'SUBMITTED', now())`);
/** Someone who applied, with a resume; in the rounds with a test done and a decision unless `waiting`. */
async function applicant(x: { waiting?: boolean; ownAccount?: boolean; college?: boolean } = {}) {
  const id = `p${++n}`;
  if (!x.waiting) await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "collegeId") VALUES ('${id}', 'Person ${n}', 'CANDIDATE', 'x', '${id}@example.test', ${x.college ? "'col'" : "NULL"})`);
  await apply(`app-${id}`, job, x.waiting ? null : id, !x.waiting && !x.ownAccount && !x.college);
  await d.query(`INSERT INTO "ApplicationFile"("applicationId", name, type, size, sha256, data) VALUES ('app-${id}', 'cv.pdf', 'pdf', 1, '${"0".repeat(64)}', '\\x00')`);
  if (!x.waiting) {
    await attempt(id, "t1");
    await d.query(`INSERT INTO "RoundDecision"("roundId", "userId", decision, "decidedById") VALUES ('${drive}-1', '${id}', 'NOT_SHORTLISTED', 'admin')`);
  }
  return id;
}
const apply = (id: string, to: string, user: string | null, made: boolean) => d.query(`INSERT INTO "Application"(id, "openingId", name, email, phone, source, "consentText", "consentAt", "userId", "accountMade", "movedAt", "movedById")
  VALUES ('${id}', '${to}', 'Person', '${id}@example.test', '+919800000000', 'Our site', 'yes', now(), ${user ? `'${user}'` : "NULL"}, ${made}, ${user ? "now(), 'admin'" : "NULL, NULL"})`);
const close = (id = job, today = "2026-12-25") => asHome(() => setOpeningState({ ...ACTOR, today }, id, "CLOSED"));
const offer = (user: string, state: string, employee?: string) => d.query(`INSERT INTO "Offer"(id, "driveId", "candidateId", state, "endedAt", "employeeId") VALUES ('of-${user}', '${drive}', '${user}', '${state}', ${["DECLINED", "JOINED"].includes(state) ? "now()" : "NULL"}, ${employee ? `'${employee}'` : "NULL"})`);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('col', 'North College', 'NORTH')`);
  for (const t of ["t1", "t2"]) await d.query(`INSERT INTO "Assessment"(id, title, "createdById", "durationMinutes", "questionCount", "categoryMix", "difficultyMix", proctoring, "startsAt", "endsAt", published, "updatedAt") VALUES ('${t}', 'Test ${t}', 'admin', 30, 10, '{}', '{}', '{}', now(), now() + interval '1 day', true, now())`);
  await asHome(() => saveCompany(ACTOR, { name: "Acme India", slug: "acme" }));
});
beforeEach(async () => { if (hasTestDb) [job, drive] = await make(); });
after(async () => { await d?.close(); });

test("twelve months after closing, the application, the resume, the account made for it and its results are gone; not a day before (AC-A10)", opts, async () => {
  const [inRounds, waiting] = [await applicant(), await applicant({ waiting: true })];
  await close();
  await purge("2027-12-24");
  assert.ok(await has("Application", `app-${inRounds}`) && await has("Application", `app-${waiting}`) && await has("User", inRounds));
  await purge(); await purge();
  for (const id of [inRounds, waiting]) assert.equal(await has("Application", `app-${id}`), false);
  assert.equal(await one(`SELECT count(*)::int AS n FROM "ApplicationFile" WHERE "applicationId" IN ('app-${inRounds}', 'app-${waiting}')`), 0);
  assert.deepEqual([await has("User", inRounds), await has("Attempt", `${inRounds}-t1`)], [false, false]);
  assert.equal(await one(`SELECT count(*)::int AS n FROM "AuditLog" WHERE action = 'application.purge' AND "entityId" = 'app-${inRounds}'`), 1);
  assert.ok(await has("Opening", job), "the job itself stays");
});

test("opening the job again moves nobody's date, and those who came after have their own", opts, async () => {
  const first = await applicant();
  await close();
  await asHome(() => setOpeningState({ ...ACTOR, today: "2027-06-01" }, job, "OPEN"));
  const second = await applicant();
  await purge();
  assert.deepEqual([await has("User", first), await has("Application", `app-${second}`)], [false, true]);
  await close(job, "2027-12-26");
  await purge("2028-12-25");
  assert.ok(await has("User", second));
  await purge("2028-12-26");
  assert.equal(await has("User", second), false);
});

for (const state of ["DRAFT", "WAITING", "SENT", "ACCEPTED"]) test(`an offer that is ${state.toLowerCase()} keeps everything`, opts, async () => {
  const id = await applicant();
  await offer(id, state);
  await close(); await purge();
  assert.deepEqual([await has("User", id), await has("Attempt", `${id}-t1`)], [true, true]);
  assert.equal(await one(`SELECT count(*)::int AS n FROM "ApplicationFile" WHERE "applicationId" = 'app-${id}'`), 1);
});

test("so does having joined, or being an employee another way", opts, async () => {
  const [joined, signsIn, hired] = [await applicant(), await applicant(), await applicant()];
  await offer(joined, "JOINED", await person("Joined"));
  await d.query(`UPDATE "Employee" SET "userId" = '${signsIn}' WHERE id = '${await person("Signs In")}'`);
  await d.query(`UPDATE "Employee" SET "candidateId" = '${hired}' WHERE id = '${await person("Hired")}'`);
  await close(); await purge();
  for (const id of [joined, signsIn, hired]) assert.deepEqual([await has("User", id), await has("Application", `app-${id}`), await has("Attempt", `${id}-t1`)], [true, true, true]);
});

test("an offer that came to nothing keeps only the name until it goes too; the resume goes on the day", opts, async () => {
  const id = await applicant();
  await offer(id, "DECLINED");
  await d.query(`UPDATE "Application" SET years = 6, company = 'Acme', "jobTitle" = 'Clerk', city = 'Pune', "noticeDays" = 30 WHERE id = 'app-${id}'`);
  await d.query(`INSERT INTO "InterviewBooking"(id, "roundId", "studentId", "interviewerId", "startsAt", minutes, "createdById") VALUES ('b-${id}', '${drive}-1', '${id}', 'admin', now(), 30, 'admin')`);
  await d.query(`INSERT INTO "InterviewProof"("bookingId", data, size, type) VALUES ('b-${id}', '\\x00', 1, 'jpg')`);
  await close(); await purge();
  assert.equal(await one(`SELECT count(*)::int AS n FROM "InterviewProof" WHERE "bookingId" = 'b-${id}'`), 0, "nor the picture of their interview");
  assert.equal(await one(`SELECT count(*)::int AS n FROM "ApplicationFile" WHERE "applicationId" = 'app-${id}'`), 0);
  assert.equal(await one(`SELECT count(*)::int AS n FROM "Application" WHERE id = 'app-${id}' AND phone IS NULL AND num_nonnulls(years, company, "jobTitle", city, "noticeDays") = 0`), 1);
  assert.ok(await has("User", id) && await has("Offer", `of-${id}`));
  await d.query(`DELETE FROM "Offer" WHERE id = 'of-${id}'`);
  await purge();
  assert.deepEqual([await has("User", id), await has("Application", `app-${id}`)], [false, false]);
});

test("another application keeps the account, which then goes with that one", opts, async () => {
  const id = await applicant();
  const [other] = await make();
  await apply(`other-${id}`, other, id, false);
  await close(); await purge();
  assert.deepEqual([await has("User", id), await has("Application", `app-${id}`), await has("Application", `other-${id}`)], [true, false, true]);
  assert.ok(await has("Attempt", `${id}-t1`), "the other job uses the same test");
  await close(other, "2027-12-26"); await purge("2028-12-26");
  assert.equal(await has("User", id), false);
});

test("an account we didn't make, another test, or a decision in another drive keeps the account; what came of this job still goes", opts, async () => {
  const [own, tested, named, decided] = [await applicant({ ownAccount: true }), await applicant(), await applicant(), await applicant()];
  await attempt(tested, "t2");
  await d.query(`INSERT INTO "AssessmentCandidate"(id, "assessmentId", "userId") VALUES ('nm-${named}', 't2', '${named}')`);
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", "createdById") VALUES ('cd-${decided}', 'Campus', 'acc', 'admin')`);
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind) VALUES ('cr-${decided}', 'cd-${decided}', 1, 'Talk', 'INTERVIEW')`);
  await d.query(`INSERT INTO "RoundDecision"("roundId", "userId", decision, "decidedById") VALUES ('cr-${decided}', '${decided}', 'SHORTLISTED', 'admin')`);
  await close(); await purge();
  for (const id of [own, tested, named, decided]) assert.deepEqual([id, await has("User", id), await has("Application", `app-${id}`), await has("Attempt", `${id}-t1`)], [id, true, false, false]);
  assert.ok(await has("Attempt", `${tested}-t2`));
  assert.equal(await one(`SELECT count(*)::int AS n FROM "RoundDecision" WHERE "roundId" = '${drive}-1'`), 0);
  assert.equal(await one(`SELECT count(*)::int AS n FROM "RoundDecision" WHERE "roundId" = 'cr-${decided}'`), 1);
});

test("a student stays; the job's results go, or their college would then see them, and a test the college gave them stays", opts, async () => {
  const [student, both] = [await applicant({ college: true }), await applicant({ college: true })];
  await d.query(`INSERT INTO "AssessmentCandidate"(id, "assessmentId", "userId") VALUES ('nm-${both}', 't1', '${both}')`);
  await close(); await purge();
  for (const id of [student, both]) assert.deepEqual([await has("User", id), await has("Application", `app-${id}`)], [true, false]);
  assert.deepEqual([await has("Attempt", `${student}-t1`), await has("Attempt", `${both}-t1`)], [false, true]);
});

test("HR gave the account a college since: it is a student's now", opts, async () => {
  const id = await applicant();
  await d.query(`UPDATE "User" SET "collegeId" = 'col' WHERE id = '${id}'`);
  await close(); await purge();
  assert.deepEqual([await has("User", id), await has("Application", `app-${id}`)], [true, false]);
});

test("a job where nothing happened for 12 months closes by itself, and people's dates start then (BR-8)", opts, async () => {
  const id = await applicant();
  const [draft] = [await asHome(() => saveOpening(ACTOR, null, { title: "Draft", roleId: "acc", description: "", entityId: null, locationId: null, departmentId: null, employmentType: null, places: 1, lastDay: null }))];
  await d.query(`UPDATE "Opening" SET "activeAt" = '2026-02-10 10:00' WHERE id IN ('${job}', '${draft}')`);
  assert.equal(closesOn({ activeAt: new Date("2026-02-10T10:00Z") }), "2027-02-10");
  const state = async (o: string) => (await d.query<{ s: string }>(`SELECT state AS s FROM "Opening" WHERE id = '${o}'`))[0].s;
  await purge("2027-02-09");
  assert.equal(await state(job), "OPEN");
  await purge("2027-02-10");
  assert.deepEqual([await state(job), await state(draft)], ["CLOSED", "DRAFT"]);
  assert.equal(await one(`SELECT count(*)::int AS n FROM "Application" WHERE id = 'app-${id}' AND "deleteOn" = '2028-02-10'`), 1);
  assert.equal(await one(`SELECT count(*)::int AS n FROM "AuditLog" WHERE action = 'opening.state' AND "entityId" = '${job}' AND "actorId" IS NULL AND meta->>'idle' = 'true'`), 1);
});

test("the hourly job does it", opts, async () => {
  const id = await applicant();
  await close();
  await d.query(`UPDATE "Application" SET "deleteOn" = '2026-01-01' WHERE id = 'app-${id}'`);
  for (const [id, day] of [["past", "current_date - 1"], ["due", "current_date + 30"]]) await d.query(`INSERT INTO "Prospect"(id, name, email, source, "consentText", "consentAt", "deleteOn", "addedById") VALUES ('${id}', 'x', '${id}@example.test', 'x', 'x', now(), ${day}, 'admin')`);
  await purgeEveryCompany();
  assert.deepEqual(await d.query(`SELECT id FROM "Prospect"`), [{ id: "due" }], "people with no job go on their day (experienced-candidates AC-7)");
  assert.equal(await has("User", id), false);
});

test("a test they took before this job stays, whoever gave it", opts, async () => {
  const id = await applicant({ college: true });
  await d.query(`UPDATE "Attempt" SET "startedAt" = now() - interval '1 day' WHERE id = '${id}-t1'`);
  await close(); await purge();
  assert.deepEqual([await has("Application", `app-${id}`), await has("Attempt", `${id}-t1`)], [false, true]);
});
