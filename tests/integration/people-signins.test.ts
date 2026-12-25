// hrms-foundation release 7, task 43: giving, linking and stopping an employee's sign-in (FR-B8, BR-1, BR-5). Nothing here sends email (FR-B23).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/db";
import { findPeople, viewerFor, type Person } from "../../src/lib/people/access";
import { editDetails, lastingAdmins, savePrivate, setLeaving } from "../../src/lib/people/changes";
import { hasLeft } from "../../src/lib/people/fields";
import { giveSignIns, linkSignIn, signInsOf, stopSignIn } from "../../src/lib/people/signins";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => { if (hasTestDb) d = await peopleDb(); });
after(async () => { await d?.close(); });

const user = (id: string, role: string, extra = "") => d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "loginId") VALUES ('${id}', '${id}', '${role}', 'old', '${id}@example.test', ${role === "CANDIDATE" ? `'${id.toUpperCase()}'` : "NULL"}) ${extra}`);
const account = async (where: string) => (await d.query<{ id: string; role: string; active: boolean; email: string; name: string; passwordHash: string; mustChangePassword: boolean; passwordChangedAt: Date | null }>(`SELECT * FROM "User" WHERE ${where}`))[0];
const row = async (id: string) => (await d.query<{ userId: string | null; candidateId: string | null; version: number }>(`SELECT "userId", "candidateId", version FROM "Employee" WHERE id = '${id}'`))[0];
const admin = () => asHome(() => viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, TODAY));
const rows = async (...ids: string[]): Promise<Person[]> => { const v = await admin(); return asHome(() => findPeople(v, ids)); };
const state = async (id: string) => { const p = await rows(id); return (await asHome(() => signInsOf(p))).get(id)!; };
const give = async (ids: string[], again = false) => { const p = await rows(...ids); return asHome(() => giveSignIns(ACTOR, p, again)); };
const leave = async (id: string, lastDay: string | null) => { const { version } = await row(id); return asHome(() => setLeaving(ACTOR, id, version, { noticeFrom: null, lastDay, reason: "x" })); };

test("several people get a sign-in at once: their own role, their work email, a password to change, and it is logged without it", opts, async () => {
  const [a, b, noEmail, left] = [await person("Ann Give", {}, "2023-01-01", "ann.give@example.test"), await person("Ben Give", {}, "2027-02-01", "ben.give@example.test"), await person("No Email"), await person("Left Give", {}, "2023-01-01", "left.give@example.test")];
  await leave(left, "2026-12-01");
  assert.deepEqual([(await state(a)).state, (await state(noEmail)).state, (await state(left)).state], ["none", "noEmail", "left"]);
  const given = await give([a, b, noEmail, left]);
  assert.deepEqual(given.map((g) => g.email).sort(), ["ann.give@example.test", "ben.give@example.test"], "nobody without an email, nobody who has left");
  const u = await account(`email = 'ann.give@example.test'`);
  assert.deepEqual([u.role, u.active, u.mustChangePassword, u.name, (await row(a)).userId], ["EMPLOYEE", true, true, "Ann Give", u.id]);
  assert.ok(await bcrypt.compare(given.find((g) => g.name === "Ann Give")!.password, u.passwordHash));
  assert.equal((await state(a)).state, "on");
  assert.equal((await row(a)).version, 2, "so the import that brought them in can no longer be undone under them");
  assert.deepEqual(await give([a]), [], "someone who has one keeps their password");
  const log = await d.query<{ meta: unknown }>(`SELECT meta FROM "AuditLog" WHERE action = 'employee.signin' AND "entityId" = '${a}'`);
  assert.equal(log.length, 1);
  assert.ok(!JSON.stringify(log).includes(given[0].password));
  assert.equal((await d.query(`SELECT 1 FROM "EmailLog"`)).length, 0, "nothing is emailed");
});

test("a forgotten password: a new one ends the old sessions; stopping ends the sign-in and it can come back", opts, async () => {
  const a = await person("Cy Again", {}, "2023-01-01", "cy@example.test");
  await give([a]);
  const was = await account(`email = 'cy@example.test'`);
  const [again] = await give([a], true);
  const now = await account(`email = 'cy@example.test'`);
  assert.ok(now.passwordHash !== was.passwordHash && now.passwordChangedAt && now.mustChangePassword && again.password);
  await asHome(() => stopSignIn(ACTOR, a));
  assert.equal((await account(`email = 'cy@example.test'`)).active, false);
  assert.equal((await state(a)).state, "off");
  assert.equal((await give([a])).length, 1);
  assert.deepEqual([(await account(`email = 'cy@example.test'`)).active, (await state(a)).state], [true, "on"]);
});

test("existing staff are linked to their record, keep their role and password, and are let go without losing their account", opts, async () => {
  await user("ivy", "INTERVIEWER");
  const a = await person("Ivy Staff", {}, "2023-01-01", "ivy@example.test");
  const s = await state(a);
  assert.deepEqual([s.state, s.role, s.holderId], ["account", "INTERVIEWER", "ivy"]);
  assert.deepEqual(await give([a]), [], "never a second account, never linked without being told to");
  assert.equal(await asHome(() => linkSignIn(ACTOR, a, "ivy")), null, "no new password");
  const u = await account(`id = 'ivy'`);
  assert.deepEqual([u.role, u.passwordHash, (await row(a)).userId, (await state(a)).state], ["INTERVIEWER", "old", "ivy", "own"]);
  assert.deepEqual(await give([a], true), [], "their password is not HR's to reset here");
  assert.equal((await account(`id = 'ivy'`)).passwordHash, "old");
  await asHome(() => stopSignIn(ACTOR, a));
  assert.deepEqual([(await account(`id = 'ivy'`)).active, (await row(a)).userId], [true, null]);
});

test("an email that belongs to a candidate: HR is told; linking keeps the test account, points the record to it and gives a new password", opts, async () => {
  await user("tess", "CANDIDATE");
  const a = await person("Tess Taker", {}, "2023-01-01", "tess@example.test");
  const s = await state(a);
  assert.deepEqual([s.state, s.role], ["account", "CANDIDATE"]);
  const password = await asHome(() => linkSignIn(ACTOR, a, "tess"));
  const u = await account(`id = 'tess'`);
  assert.equal(u.role, "CANDIDATE", "so results stay where HR finds them");
  assert.ok(password && (await bcrypt.compare(password, u.passwordHash)) && u.mustChangePassword && u.passwordChangedAt, "whoever knew the old password is out");
  assert.deepEqual([(await row(a)).userId, (await row(a)).candidateId], ["tess", "tess"]);
  assert.equal((await give([a], true)).length, 1, "a forgotten password is HR's to replace, on the record");
  await asHome(() => stopSignIn(ACTOR, a));
  assert.deepEqual([(await row(a)).userId, (await row(a)).candidateId], [null, "tess"]);
});

test("a link only ever goes to the account with their work email, once, never one's own or a leaver's", opts, async () => {
  await user("lou", "VIEWER"); await user("off", "VIEWER"); await d.query(`UPDATE "User" SET active = false WHERE id = 'off'`);
  const [a, b, c, gone] = [await person("Lou One", {}, "2023-01-01", "lou@example.test"), await person("Max Two", {}, "2023-01-01", "max@example.test"), await person("Off Three", {}, "2023-01-01", "off@example.test"), await person("Gone Four", {}, "2023-01-01", "gone4@example.test")];
  await refused(asHome(() => linkSignIn(ACTOR, b, "lou")), /changed/);
  await refused(asHome(() => linkSignIn(ACTOR, c, "off")), /switched off/);
  await asHome(() => linkSignIn(ACTOR, a, "lou"));
  await refused(asHome(() => linkSignIn(ACTOR, a, "lou")), /already/);
  const v = (await row(a)).version;
  await asHome(() => editDetails(ACTOR, a, v, { name: "Lou One", workEmail: "lou.new@example.test", joinedOn: "2023-01-01" }));
  await asHome(() => editDetails(ACTOR, b, 1, { name: "Max Two", workEmail: "lou@example.test", joinedOn: "2023-01-01" }));
  assert.equal((await state(b)).state, "taken", "it is already someone else's sign-in");
  assert.deepEqual(await give([b]), []);
  await user("gone4", "VIEWER"); await leave(gone, "2026-12-01");
  await refused(asHome(() => linkSignIn(ACTOR, gone, "gone4")), /left/);
});

test("a new name or work email changes the sign-in with it, and never takes someone else's", opts, async () => {
  const a = await person("Old Name", {}, "2023-01-01", "old.name@example.test");
  await give([a]);
  const edit = async (name: string, workEmail: string | null) => { const { version } = await row(a); return asHome(() => editDetails(ACTOR, a, version, { name, workEmail, joinedOn: "2023-01-01" })); };
  await edit("New Name", "new.name@example.test");
  const u = await account(`id = '${(await row(a)).userId}'`);
  assert.deepEqual([u.name, u.email], ["New Name", "new.name@example.test"]);
  await user("held", "VIEWER");
  await refused(edit("New Name", "held@example.test"), /already signs in with/);
  await refused(edit("New Name", null), /sign in with/);
  assert.equal((await account(`id = '${u.id}'`)).email, "new.name@example.test");
});

test("a leaver's own staff or candidate account is not let go: that would let them back in", opts, async () => {
  await user("wes", "INTERVIEWER");
  const a = await person("Wes Went", {}, "2023-01-01", "wes@example.test");
  await asHome(() => linkSignIn(ACTOR, a, "wes"));
  await leave(a, "2026-12-01");
  await refused(asHome(() => stopSignIn(ACTOR, a)), /left/);
  assert.equal((await row(a)).userId, "wes");
});

test("someone has left from the day after their last day, exactly when the record says so", opts, async () => {
  const people = await d.query<{ id: string }>(`SELECT id FROM "Employee"`);
  const back = await person("Back Again", {}, "2020-01-01");
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2026-06-30' WHERE "employeeId" = '${back}'`);
  await d.query(`INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn") VALUES ('back2', '${back}', '2026-12-26')`);
  const soon = await person("Last Today"); await leave(soon, TODAY);
  for (const id of [...people.map((p) => p.id), back, soon]) for (const day of ["2019-01-01", "2026-06-30", "2026-07-01", TODAY, "2026-12-26", "2027-06-01"]) {
    const periods = await d.query<{ joinedOn: Date; lastDay: Date | null }>(`SELECT "joinedOn", "lastDay" FROM "EmploymentPeriod" WHERE "employeeId" = '${id}'`);
    const [{ status }] = await d.query<{ status: string }>(`SELECT status FROM (SELECT set_config('app.company', 'home', false)) c, employees_as_of('${day}') WHERE id = '${id}'`);
    assert.equal(hasLeft(periods, day), status === "left", `${id} ${day}`);
  }
});

test("the last Company Admin cannot leave, and one who is leaving does not count (BR-1)", opts, async () => {
  const a = await person("Asha Admin", {}, "2023-01-01", "asha@example.test");
  await user("hr", "HR");
  await refused(asHome(() => linkSignIn({ ...ACTOR, id: "hr" }, a, "admin")), /Only a Company Admin/);
  await asHome(() => linkSignIn(ACTOR, a, "admin"));
  assert.equal(await asHome(() => lastingAdmins(prisma)), 1);
  await refused(leave(a, "2027-01-31"), /Company Admin/);
  await user("second", "SUPER_ADMIN");
  const { version } = await row(a);
  await refused(asHome(() => setLeaving({ ...ACTOR, id: "hr" }, a, version, { noticeFrom: null, lastDay: "2027-01-31", reason: "x" })), /Only a Company Admin/);
  await d.query(`UPDATE "EmploymentPeriod" SET "joinedOn" = '2099-01-01' WHERE "employeeId" = '${a}'`);
  assert.equal(await asHome(() => lastingAdmins(prisma, "second")), 0, "one who only comes back later is not here to let anyone in");
  await d.query(`UPDATE "EmploymentPeriod" SET "joinedOn" = '2023-01-01' WHERE "employeeId" = '${a}'`);
  await leave(a, "2027-01-31");
  assert.equal(await asHome(() => lastingAdmins(prisma)), 1);
  assert.equal(await asHome(() => lastingAdmins(prisma, "second")), 0, "so the second one may not be demoted either");
  await leave(a, null);
});

test("an employee's own contact details can be saved without touching their date of birth (AC-B7)", opts, async () => {
  const a = await person("Own Contact");
  const all = { personalEmail: null, phone: "1", birthDate: "1990-01-02", address: null, emergencyName: null, emergencyPhone: null };
  await asHome(() => savePrivate(ACTOR, a, 1, all));
  await asHome(() => savePrivate(ACTOR, a, 2, { phone: "2", address: "Home" }));
  const [p] = await d.query<{ phone: string; address: string; b: string }>(`SELECT phone, address, "birthDate"::text AS b FROM "EmployeePrivate" WHERE "employeeId" = '${a}'`);
  assert.deepEqual(p, { phone: "2", address: "Home", b: "1990-01-02" });
});
