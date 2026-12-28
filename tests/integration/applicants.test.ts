// openings tasks 7 and 8: what HR does with the people who applied. The list, adding by hand, duplicates, resumes (AC-A8, BR-9), moving into the
// rounds (AC-A4 to AC-A6, BR-1, BR-3, BR-4), turning down and undoing it (FR-A13).
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { addByHand, sealResume } from "../../src/lib/openings/apply";
import { applicantFor, deleteApplicants, exportApplicants, listApplicants, notSamePerson, samePerson, setEmail, stagesOf } from "../../src/lib/openings/applicants";
import { decideInOpening, matchAccounts, moveIn, turnDown, unanswered, undoTurnDown } from "../../src/lib/openings/deciding";
import { allFilled, holdOpening, offerFrom, openingFor, placesFilled, saveOpening, setOpeningState } from "../../src/lib/openings/openings";
import { jobsFor, openResume } from "../../src/lib/openings/resume";
import { createOffer, submit as submitOffer } from "../../src/lib/offers/offers";
import { saveCompany } from "../../src/lib/company";
import { prisma } from "../../src/lib/db";
import { driveTestsFor } from "../../src/lib/drive-access";
import { loadBoard } from "../../src/lib/drives-server";
import { todayIn } from "../../src/lib/people/fields";
import { hiringOf } from "../../src/lib/people/hiring";
import { readSheet } from "../../src/lib/sheets";
import type { SessionUser } from "../../src/lib/session";
import { ACTOR, asHome, peopleDb, person, refused } from "../helpers/people";
import { viewerFor } from "../../src/lib/people/access";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const actor = { ...ACTOR, today: todayIn("Asia/Kolkata") };
let job = "", drive = "", n = 0;
const as = (id: string, role: string, collegeId: string | null = null) => ({ id, role, collegeId, name: id }) as unknown as SessionUser;

/** Someone who applied, a minute after the one before. */
async function applied(name: string, x: { email?: string | null; phone?: string | null; source?: string; to?: string } = {}) {
  const id = `a${++n}`;
  await d.query(`INSERT INTO "Application"(id, "openingId", name, email, phone, source, "consentText", "consentAt", "createdAt") VALUES
    ('${id}', '${x.to ?? job}', '${name}', ${x.email === null ? "NULL" : `'${x.email ?? `${id}@example.test`}'`}, ${x.phone ? `'${x.phone}'` : "NULL"}, '${x.source ?? "Our site"}', 'yes', now(), now() + interval '${n} minutes')`);
  return id;
}
const list = (x: object = {}) => asHome(() => listApplicants({ openingId: job, q: "", stage: "all", source: "all", page: 1, ...x }));
const names = async (x: object = {}) => (await list(x)).rows.map((r) => r.name);
const app = (id: string) => asHome(() => prisma.application.findUniqueOrThrow({ where: { id } }));
const stage = async (id: string) => (await asHome(() => stagesOf([id]))).get(id);
const move = (picks: { id: string; confirmedAccountId?: string }[], late = false) => asHome(() => moveIn(actor, job, picks, late));
const down = (ids: string[], reason = "EXPERIENCE", note = "") => asHome(() => turnDown(actor, job, ids, reason, note));
const undo = (ids: string[]) => asHome(() => undoTurnDown(actor, job, ids));
const decide = (roundId: string, userIds: string[], decision: string, reason?: string) =>
  asHome(() => prisma.$transaction(async (tx) => decideInOpening(tx, actor, await holdOpening(tx, job), { roundId, userIds, decision: decision as "PASS", reason })));
const decisions = async (userId: string) => (await d.query<{ s: string }>(`SELECT "roundId" || ' ' || decision AS s FROM "RoundDecision" WHERE "userId" = '${userId}' ORDER BY 1`)).map((r) => r.s);
const tests = (id: string, collegeId: string | null = null) => asHome(() => driveTestsFor({ id, collegeId }));
const logs = async (action: string) => (await d.query<{ n: number }>(`SELECT count(*)::int AS n FROM "AuditLog" WHERE action = '${action}'`))[0].n;

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('col', 'North College', 'NORTH')`);
  for (const [id, role, email, college] of [["hr", "HR", "hr@example.test", null], ["int", "INTERVIEWER", "int@example.test", null], ["coladm", "COLLEGE_ADMIN", "coladm@example.test", "col"], ["student", "CANDIDATE", "student@example.test", "col"], ["wild", "CANDIDATE", "meeraxj@example.test", "col"]])
    await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "collegeId") VALUES ('${id}', 'The ${id}', '${role}', 'x', '${email}', ${college ? `'${college}'` : "NULL"})`);
  for (const t of ["t1", "t2"]) await d.query(`INSERT INTO "Assessment"(id, title, "createdById", "durationMinutes", "questionCount", "categoryMix", "difficultyMix", proctoring, "startsAt", "endsAt", published, "updatedAt") VALUES ('${t}', 'Test ${t}', 'admin', 30, 10, '{}', '{}', '{}', now() - interval '1 day', now() + interval '9 days', true, now())`);
  await asHome(() => saveCompany(ACTOR, { name: "Acme India", slug: "acme" }));
});
beforeEach(async () => {
  if (!hasTestDb) return;
  await asHome(async () => {
    job = await saveOpening(actor, null, { title: "Accounts Executive", roleId: "acc", description: "Books.", entityId: "acme", locationId: "pune", departmentId: null, employmentType: null, places: 2, lastDay: null });
    await setOpeningState(actor, job, "OPEN");
    drive = (await prisma.opening.findUniqueOrThrow({ where: { id: job } })).driveId;
  });
});
after(async () => { await d?.close(); });
/** An aptitude test, a second test and an interview. Rounds are named after the drive, since each test makes its own job. */
async function rounds() {
  const [r1, r2, r3] = [`${drive}-1`, `${drive}-2`, `${drive}-3`];
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, "assessmentId") VALUES ('${r1}', '${drive}', 1, 'Aptitude', 'TEST', 't1'), ('${r2}', '${drive}', 2, 'Tally', 'TEST', 't2'), ('${r3}', '${drive}', 3, 'Interview', 'INTERVIEW', NULL)`);
  return [r1, r2, r3];
}

/* Task 7 */

test("the list: newest first, by stage, source and words, and a pattern is only text", opts, async () => {
  await applied("Meera Joshi", { email: "meera_j@example.test", phone: "+91 98765 43210", source: "LinkedIn" });
  const b = await applied("Rahul 100% Verma", { source: "Naukri" });
  await applied("Sana Khan", { source: "LinkedIn" });
  await down([b]);
  assert.deepEqual(await names(), ["Sana Khan", "Rahul 100% Verma", "Meera Joshi"]);
  assert.deepEqual([await names({ q: "JOSHI" }), await names({ q: "meera_j@" }), await names({ q: "98765432" }), await names({ q: "765 43210" })], Array(4).fill(["Meera Joshi"]));
  assert.deepEqual([await names({ q: "%" }), await names({ q: "_" }), await names({ q: "7" })], [["Rahul 100% Verma"], ["Meera Joshi"], []]);
  assert.deepEqual([await names({ source: "LinkedIn" }), await names({ stage: "NOT_GOING_AHEAD" })], [["Sana Khan", "Meera Joshi"], ["Rahul 100% Verma"]]);
  const all = await list({ stage: "RECEIVED" });
  assert.deepEqual([all.total, all.stages, all.sources], [2, { RECEIVED: 2, NOT_GOING_AHEAD: 1 }, ["LinkedIn", "Naukri"]]);
});

test("possible duplicates are pointed out by email or phone; HR says they are one person, and can take it back", opts, async () => {
  const a = await applied("Meera Joshi", { email: "meera@example.test" });
  const b = await applied("Meera J", { email: "MEERA@example.test" });
  const c = await applied("Asha Rao", { phone: "+91 90000 11111" });
  await applied("Ravi Rao", { phone: "090000-11111" });
  await applied("Nobody Else");
  const twins = Object.fromEntries((await list()).rows.map((r) => [r.name, r.twin?.name ?? null]));
  assert.deepEqual(twins, { "Meera Joshi": "Meera J", "Meera J": "Meera Joshi", "Asha Rao": "Ravi Rao", "Ravi Rao": "Asha Rao", "Nobody Else": null });
  await asHome(() => samePerson(actor, a, b)); // keep a
  assert.equal((await names()).length, 4);
  assert.equal((await list({ q: "Meera" })).rows[0].applied, 2, "one line, and how often they applied");
  await down([a]);
  assert.deepEqual([await stage(a), await stage(b)], ["NOT_GOING_AHEAD", "NOT_GOING_AHEAD"], "both status links say the same");
  await asHome(() => notSamePerson(actor, b));
  assert.equal(await stage(b), "RECEIVED");
  await refused(asHome(() => samePerson(actor, a, a)), /same application/);
  const elsewhere = await asHome(() => saveOpening(actor, null, { title: "Other", roleId: "acc", description: "", entityId: null, locationId: null, departmentId: null, employmentType: null, places: 1, lastDay: null }));
  await refused(asHome(async () => samePerson(actor, a, await applied("Meera", { to: elsewhere }))), /this job/);
  assert.equal((await asHome(() => applicantFor(c, actor.today)))!.alike.length, 1);
});

test("the export is what the list shows, logged first, and a name like =1+1 is only a name", opts, async () => {
  await applied("=HYPERLINK(1)", { source: "Naukri" }); await applied("Plain Person");
  const was = await logs("application.export");
  const { rows, headers } = await readSheet(await asHome(() => exportApplicants(actor, { openingId: job, q: "", stage: "all", source: "Naukri" })), "x.xlsx");
  assert.deepEqual(headers, ["name", "email", "phone", "applied on", "source", "stage", "reason", "link", "note"]);
  assert.deepEqual(rows.map((r) => r.cells.name), ["'=HYPERLINK(1)"]);
  assert.equal(await logs("application.export"), was + 1);
});

test("adding by hand needs a way to reach them and their agreement; the resume can wait", opts, async () => {
  const form = (x: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ name: "Walk In", email: "", phone: "", source: "A friend", agreed: "yes", ...x })) f.set(k, v); return f; };
  const add = (x: Record<string, string>) => asHome(() => addByHand(actor, job, form(x)));
  await refused(add({}), /email or a phone/);
  await refused(add({ phone: "+91 98765 43210", agreed: "" }), /agreed/);
  await refused(add({ phone: "+91 98765 43210", source: "" }), /how they came/);
  const id = await add({ phone: "+91 98765 43210" });
  const a = await app(id);
  assert.deepEqual([a.addedById, a.email, a.source, a.statusHash], ["admin", null, "A friend", null]);
  assert.match(a.consentText, /Asha Admin|someone in HR/i);
  await asHome(() => setEmail(actor, id, "walkin@example.test"));
  assert.equal((await app(id)).email, "walkin@example.test");
  await refused(asHome(() => setEmail(actor, id, "other@example.test")), /already has an email/);
  await asHome(() => setOpeningState(actor, job, "PAUSED"));
  await add({ phone: "+91 98765 43211" }); // paused: people outside can't, HR still can
  await asHome(() => setOpeningState(actor, job, "CLOSED"));
  await refused(add({ phone: "+91 98765 43212" }), /closed/);
});

test("a resume opens for HR and is logged first: no entry, no file (AC-A8, BR-9)", opts, async () => {
  const id = await applied("Meera Joshi");
  const bytes = new TextEncoder().encode("%PDF made up");
  await asHome(() => prisma.applicationFile.create({ data: { applicationId: id, ...sealResume({ bytes, type: "pdf", name: "cv.pdf", size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") }, id) } }));
  const [{ data }] = await d.query<{ data: Buffer }>(`SELECT data FROM "ApplicationFile" WHERE "applicationId" = '${id}'`);
  assert.ok(!Buffer.from(data).includes("made up"), "sealed in the database");
  const was = await logs("application.open");
  const f = await asHome(() => openResume(as("hr", "HR"), id));
  assert.deepEqual([new TextDecoder().decode(f!.bytes), f!.name, f!.type], ["%PDF made up", "cv.pdf", "pdf"]);
  assert.equal(await logs("application.open"), was + 1);
  for (const [u, role, college] of [["int", "INTERVIEWER"], ["coladm", "COLLEGE_ADMIN", "col"], ["student", "CANDIDATE", "col"]]) assert.equal(await asHome(() => openResume(as(u, role, college), id)), null, role);
  assert.equal(await asHome(() => openResume(as("hr", "HR"), "nothing")), null);
  await d.query(`ALTER TABLE "AuditLog" ADD CONSTRAINT broken CHECK (action <> 'application.open') NOT VALID`);
  await assert.rejects(asHome(() => openResume(as("hr", "HR"), id)));
  await d.query(`ALTER TABLE "AuditLog" DROP CONSTRAINT broken`);
});

test("junk goes in one press, logged; someone in the rounds doesn't", opts, async () => {
  await rounds();
  const [a, b, c] = [await applied("Junk one"), await applied("Junk two"), await applied("Real")];
  await move([{ id: c }]);
  const was = await logs("application.delete");
  assert.equal(await asHome(() => deleteApplicants(actor, job, [a, b, c])), 2);
  assert.deepEqual(await names(), ["Real"]);
  assert.equal(await logs("application.delete"), was + 2);
});

test("an applicant's page: who they are, their other applications, and whether they work here", opts, async () => {
  const p = await person("Dev Rao", {}, "2023-01-01", "dev@example.test");
  const a = await applied("Dev Rao", { email: "DEV@example.test" });
  const x = (await asHome(() => applicantFor(a, actor.today)))!;
  assert.deepEqual([x.stage, x.worksHere, x.opening.drive.title], ["RECEIVED", true, "Accounts Executive"]);
  assert.equal((await asHome(async () => applicantFor(await applied("Someone"), actor.today)))!.worksHere, false);
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2024-01-01' WHERE "employeeId" = '${p}'`);
  assert.equal((await asHome(() => applicantFor(a, actor.today)))!.worksHere, false, "they left");
  assert.equal(await asHome(() => applicantFor("nothing", actor.today)), null);
});

/* Task 8 */

test("who has that email: nobody, a candidate, staff, no email, the same person twice; never by pattern (AC-A6)", opts, async () => {
  const ids = [await applied("New", { email: "meera_j@example.test" }), await applied("Known", { email: "Student@Example.test" }), await applied("Staff", { email: "int@example.test" }), await applied("Phone only", { email: null, phone: "9876543210" }),
    await applied("Twice", { email: "twice@example.test" }), await applied("Twice again", { email: "TWICE@example.test" })];
  const m = await asHome(() => matchAccounts(ids));
  assert.deepEqual(m.map((x) => [x.name, x.found]), [["New", "new"], ["Known", "candidate"], ["Staff", "staff"], ["Phone only", "no-email"], ["Twice", "same-person"], ["Twice again", "same-person"]]);
  assert.deepEqual([m[1].accountId, m[1].who], ["student", "The student, North College"]);
  assert.match(m[2].who!, /an interviewer/);
});

test("moving in makes exactly one account, opens round 1, and only then (AC-A4, AC-A5, BR-1)", opts, async () => {
  const id = await applied("Meera Joshi", { email: "one@example.test", phone: "+91 98765 43210" });
  await refused(move([{ id }]), /rounds/);
  await rounds();
  await d.query(`INSERT INTO "Comment"(id, "applicationId", "authorId", text) VALUES ('c-${id}', '${id}', 'hr', 'Looks right')`);
  const [one, two] = await Promise.all([move([{ id }]), move([{ id }])]);
  assert.equal(one.moved.length + two.moved.length, 1);
  assert.match([...one.failed, ...two.failed][0].why, /already/);
  const { userId, movedById, accountMade } = await app(id);
  assert.deepEqual([movedById, accountMade], ["admin", true]);
  const [m] = [...one.moved, ...two.moved];
  assert.equal(m.email, "one@example.test"); assert.equal(m.password!.length, 10);
  const [u] = await d.query(`SELECT u.name, u.role, u."mustChangePassword" AS must, p.phone, (SELECT status::text FROM "Drive" WHERE id = '${drive}') AS drive FROM "User" u JOIN "CandidateProfile" p ON p."userId" = u.id WHERE u.id = '${userId}'`);
  assert.deepEqual(u, { name: "Meera Joshi", role: "CANDIDATE", must: true, phone: "+91 98765 43210", drive: "RUNNING" });
  assert.deepEqual(await d.query(`SELECT "candidateId", "applicationId" FROM "Comment" WHERE id = 'c-${id}'`), [{ candidateId: userId, applicationId: null }]);
  assert.deepEqual(await tests(userId!), ["t1"]);
  assert.equal(await stage(id), "IN_PROGRESS");
});

test("an account that exists is used only once HR confirms that very one; staff never; one failing leaves the others in", opts, async () => {
  await rounds();
  const [known, staff, fresh] = [await applied("Known", { email: "student@example.test" }), await applied("Staff", { email: "int@example.test" }), await applied("Fresh")];
  assert.deepEqual(await tests("student", "col"), [], "applying opens nothing");
  const first = await move([{ id: known }, { id: staff }, { id: fresh }]);
  assert.deepEqual(first.moved.map((m) => m.name), ["Fresh"]);
  assert.deepEqual(first.failed.map((f) => f.id), [known, staff]);
  assert.match(first.failed[0].why, /same person/); assert.match(first.failed[1].why, /an interviewer/);
  assert.equal((await move([{ id: known, confirmedAccountId: "wild" }])).moved.length, 0);
  const { moved: [m] } = await move([{ id: known, confirmedAccountId: "student" }]);
  assert.equal(m.password, null, "their password stays theirs");
  assert.deepEqual([(await app(known)).userId, (await app(known)).accountMade], ["student", false]);
  assert.deepEqual(await tests("student", "col"), ["t1"]);
  await d.query(`UPDATE "User" SET active = false WHERE id = 'wild'`);
  assert.match((await move([{ id: await applied("Off", { email: "meeraxj@example.test" }), confirmedAccountId: "wild" }])).failed[0].why, /switched off/);
});

test("a test that has ended is pointed out first; a closed job moves nobody", opts, async () => {
  await rounds();
  await d.query(`UPDATE "Assessment" SET "endsAt" = now() - interval '1 hour' WHERE id = 't1'`);
  const id = await applied("Late");
  await refused(move([{ id }]), /closed on/);
  assert.equal((await move([{ id }], true)).moved.length, 1);
  await d.query(`UPDATE "Assessment" SET "endsAt" = now() + interval '9 days' WHERE id = 't1'`);
  const next = await applied("Later");
  await asHome(() => setOpeningState(actor, job, "CLOSED"));
  assert.match((await move([{ id: next }])).failed[0].why, /closed/);
});

test("applicants and campus students keep apart: an opening admits only who was moved in, and withdrawing ends it", opts, async () => {
  const [r1] = await rounds();
  const id = await applied("Meera Joshi");
  await move([{ id }]);
  const userId = (await app(id)).userId!;
  await d.query(`INSERT INTO "StudentJobRole"("userId", "roleId") VALUES ('student', 'acc') ON CONFLICT DO NOTHING`); // the opening's role, but they never applied
  const board = async () => (await asHome(() => loadBoard(drive)))!.students.map((s) => s.userId);
  assert.deepEqual(await board(), [userId]);
  await decide(r1, [userId], "SHORTLISTED");
  assert.deepEqual((await tests(userId)).sort(), ["t1", "t2"]);
  await d.query(`UPDATE "Application" SET "withdrawnAt" = now() WHERE id = '${id}'`);
  assert.deepEqual(await tests(userId), []);
  assert.deepEqual(await decide(r1, [userId], "NOT_SHORTLISTED", "SKILLS"), [], "nothing is decided on someone who withdrew");
});

test("turning down says why; one undo brings everyone back as they were (FR-A13)", opts, async () => {
  const [r1, r2, r3] = await rounds();
  const ids = await Promise.all(["Waiting", "In round 1", "Passed everything"].map((x) => applied(x)));
  await move([{ id: ids[1] }, { id: ids[2] }]);
  const [, one, all] = await Promise.all(ids.map(async (id) => (await app(id)).userId!));
  await decide(r1, [all], "SHORTLISTED"); await decide(r2, [all], "SHORTLISTED"); await decide(r3, [all], "PASS");
  await refused(down(ids, ""), /reason/);
  await refused(down(ids, "RUDE"), /reason/);
  assert.deepEqual(await down(ids, "SKILLS", "Too junior"), { done: 3, offered: 0 });
  assert.deepEqual(await Promise.all(ids.map(stage)), Array(3).fill("NOT_GOING_AHEAD"));
  assert.deepEqual([await decisions(one), await decisions(all)], [[`${r1} NOT_SHORTLISTED`], [`${r1} SHORTLISTED`, `${r2} SHORTLISTED`, `${r3} FAIL`]]);
  assert.equal((await app(ids[0])).stopNote, "Too junior");
  assert.equal(await undo(ids), 3);
  assert.deepEqual(await Promise.all(ids.map(stage)), ["RECEIVED", "IN_PROGRESS", "IN_PROGRESS"]);
  assert.deepEqual([await decisions(one), await decisions(all)], [[], [`${r1} SHORTLISTED`, `${r2} SHORTLISTED`, `${r3} PASS`]]);
  await down(ids);
  await asHome(() => setOpeningState(actor, job, "CLOSED"));
  await refused(undo(ids), /closed/);
});

test("a round decision and the application never disagree, whichever was pressed", opts, async () => {
  const [r1] = await rounds();
  const id = await applied("Meera Joshi");
  await move([{ id }]);
  const userId = (await app(id)).userId!;
  await assert.rejects(decide(r1, [userId], "NOT_SHORTLISTED"), /reason/i);
  await decide(r1, [userId], "NOT_SHORTLISTED", "SKILLS");
  assert.deepEqual([await stage(id), (await app(id)).reason], ["NOT_GOING_AHEAD", "SKILLS"]);
  await decide(r1, [userId], "SHORTLISTED");
  assert.deepEqual([await stage(id), (await app(id)).reason, await decisions(userId)], ["IN_PROGRESS", null, [`${r1} SHORTLISTED`]]);
  await down([id]); await decide(`${drive}-2`, [userId], "PENDING");
  assert.deepEqual([await stage(id), await decisions(userId)], ["IN_PROGRESS", [`${r1} SHORTLISTED`]]);
});

test("someone with an offer under way isn't turned down here", opts, async () => {
  await rounds();
  const id = await applied("Meera Joshi");
  await move([{ id }]);
  const userId = (await app(id)).userId!;
  await d.query(`INSERT INTO "Offer"(id, "driveId", "candidateId", state) VALUES ('of-${id}', '${drive}', '${userId}', 'DRAFT')`);
  assert.deepEqual(await down([id]), { done: 0, offered: 1 });
  assert.equal(await stage(id), "IN_PROGRESS");
});

test("once a job is closed, everyone still without an answer is told at once; those on their way to an offer are not (FR-A17)", opts, async () => {
  const [r1, r2, r3] = await rounds();
  const ids = await Promise.all(["Waiting", "In round 1", "Selected"].map((x) => applied(x)));
  await move([{ id: ids[1] }, { id: ids[2] }]);
  const userId = (await app(ids[2])).userId!;
  await decide(r1, [userId], "SHORTLISTED"); await decide(r2, [userId], "SHORTLISTED"); await decide(r3, [userId], "PASS");
  await asHome(() => setOpeningState(actor, job, "CLOSED"));
  assert.deepEqual((await asHome(() => unanswered(job))).sort(), [ids[0], ids[1]].sort());
});

/* Task 11 */

test("a selected person's offer is filled in from the job, and only theirs (FR-A15)", opts, async () => {
  assert.deepEqual(await asHome(() => offerFrom(drive)), { title: "Accounts Executive", LEGAL_ENTITY: "acme", LOCATION: "pune", DEPARTMENT: "", EMPLOYMENT_TYPE: "PERMANENT" });
  await d.query(`UPDATE "Opening" SET "employmentType" = 'INTERN' WHERE id = '${job}'`);
  assert.equal((await asHome(() => offerFrom(drive)))!.EMPLOYMENT_TYPE, "INTERN");
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", "createdById") VALUES ('campus-${drive}', 'Campus', 'acc', 'admin')`);
  assert.equal(await asHome(() => offerFrom(`campus-${drive}`)), null);
});

test("places filled counts those who joined, and closing is suggested when the last one does (FR-A16)", opts, async () => {
  await rounds();
  const filled = async () => { const o = (await asHome(() => openingFor(job)))!; return [placesFilled(o), allFilled(o)]; };
  const [a, b] = [await applied("One"), await applied("Two")];
  const { moved } = await move([{ id: a }, { id: b }]);
  assert.equal(moved.length, 2);
  assert.deepEqual(await filled(), [0, false]);
  const offer = async (id: string, state: string) => d.query(`INSERT INTO "Offer"(id, "driveId", "candidateId", state, "endedAt", "employeeId") VALUES ('join-${id}', '${drive}', '${(await app(id)).userId}', '${state}', ${state === "JOINED" ? `now(), '${await person("Joined One")}'` : "NULL, NULL"})`);
  await offer(a, "JOINED"); await offer(b, "ACCEPTED");
  assert.deepEqual(await filled(), [1, false]);
  await d.query(`UPDATE "Offer" SET state = 'JOINED', "endedAt" = now(), "employeeId" = '${await person("Joined Two")}' WHERE id = 'join-${b}'`);
  assert.deepEqual(await filled(), [2, true]);
  assert.equal((await asHome(() => openingFor(job)))!.state, "OPEN", "it never closes itself");
});

test("a candidate's page and employee record say which jobs they came through (FR-A18)", opts, async () => {
  await rounds();
  const id = await applied("Meera Joshi", { source: "LinkedIn" });
  await move([{ id }]);
  const { userId, createdAt } = await app(id);
  assert.deepEqual((await asHome(() => hiringOf(userId!)))!.jobs, [{ id, openingId: job, title: "Accounts Executive", source: "LinkedIn", on: createdAt, file: false }]);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('campus-only', 'Campus Only', 'CANDIDATE', 'x')`);
  assert.deepEqual((await asHome(() => hiringOf("campus-only")))!.jobs, []);
});

/* From the reviews */

test("an email typed with capitals still signs in", opts, async () => {
  await rounds();
  const id = await applied("Capital", { email: "Capital.Letters@Example.test" });
  const { moved } = await move([{ id }]);
  assert.equal(moved[0].email, "capital.letters@example.test");
  assert.deepEqual(await d.query(`SELECT email FROM "User" WHERE id = '${(await app(id)).userId}'`), [{ email: "capital.letters@example.test" }]);
});

test("someone who withdrew is out of the rounds and gets no offer; applying again lets them back in", opts, async () => {
  const [r1, r2, r3] = await rounds();
  const id = await applied("Second Thoughts", { email: "again@example.test" });
  await move([{ id }]);
  const { userId } = await app(id);
  await decide(r1, [userId!], "SHORTLISTED"); await decide(r2, [userId!], "SHORTLISTED"); await decide(r3, [userId!], "PASS");
  const onBoard = async () => (await asHome(() => loadBoard(drive)))!.students.some((s) => s.userId === userId);
  const offer = () => asHome(() => createOffer({ scope: "all", userId: "admin" } as never, actor, { candidateId: userId!, driveId: drive }, {} as never));
  assert.equal(await onBoard(), true);
  await d.query(`UPDATE "Application" SET "withdrawnAt" = now() WHERE id = '${id}'`);
  assert.equal(await onBoard(), false);
  await refused(offer(), /isn't selected/);
  await d.query(`INSERT INTO "Offer"(id, "candidateId", "driveId", state, "answerBy") VALUES ('gone-offer', '${userId}', '${drive}', 'DRAFT', '2027-06-01')`);
  await d.query(`INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "editorIds") VALUES ('gone-v1', 'gone-offer', 1, 'x', 'x', 'acme', 'pune', '{admin}')`);
  const v = await asHome(() => viewerFor({ id: "admin", role: "SUPER_ADMIN", email: "asha@example.test" }, actor.today));
  await refused(asHome(() => submitOffer(v, actor, "gone-offer", 1)), /withdrew their application/);
  await d.query(`UPDATE "Offer" SET state = 'WITHDRAWN', "endedAt" = now() WHERE id = 'gone-offer'`);
  const next = await applied("Second Thoughts", { email: "again@example.test" });
  const { moved, failed } = await move([{ id: next, confirmedAccountId: userId! }]);
  assert.deepEqual([moved.length, failed], [1, []]);
  assert.deepEqual([(await app(next)).userId, (await app(next)).accountMade, (await app(id)).userId, (await app(id)).accountMade], [userId, true, null, false]);
  assert.equal(await onBoard(), true);
});

test("place filled is only for a job that is still closed", opts, async () => {
  const id = await applied("Waiting");
  await refused(asHome(() => turnDown(actor, job, [id], "FILLED", "", true)), /open again/);
  assert.equal(await stage(id), "RECEIVED");
});

test("a test's team opens the resume once they took it, not because they might", opts, async () => {
  await rounds();
  const id = await applied("On A Team", { email: "team@example.test" });
  await d.query(`INSERT INTO "ApplicationFile"("applicationId", name, type, size, sha256, data) VALUES ('${id}', 'cv.pdf', 'pdf', 1, 'x', '\\x00')`);
  await asHome(async () => { const f = sealResume({ bytes: new Uint8Array([1]), type: "pdf", name: "cv.pdf", size: 1, sha256: "x" }, id); await prisma.applicationFile.update({ where: { applicationId: id }, data: f }); });
  await move([{ id }]);
  const { userId } = await app(id);
  await d.query(`UPDATE "User" SET "collegeId" = 'col', department = 'CSE' WHERE id = '${userId}'`);
  await d.query(`INSERT INTO "AssessmentAssignment"(id, "assessmentId", "collegeId", department) VALUES ('team-as', 't1', 'col', '')`);
  await d.query(`INSERT INTO "AssessmentMember"(id, "assessmentId", "userId") VALUES ('team-m', 't1', 'int')`);
  const [open, jobs] = [() => asHome(() => openResume(as("int", "INTERVIEWER"), id)), () => asHome(() => jobsFor(as("int", "INTERVIEWER"), userId!))];
  assert.deepEqual([await open(), await jobs()], [null, []]);
  await d.query(`INSERT INTO "Attempt"(id, "assessmentId", "candidateId", items, "deadlineAt") VALUES ('team-at', 't1', '${userId}', '[]', now())`);
  assert.ok(await open());
  assert.equal((await jobs()).length, 1);
  assert.deepEqual(await asHome(() => jobsFor(as("coladm", "COLLEGE_ADMIN", "col"), userId!)), []);
});
