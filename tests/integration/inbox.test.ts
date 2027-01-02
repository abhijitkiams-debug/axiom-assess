// easy-to-use FR-5, FR-6, AC-5: everything that waits for somebody, in one list, and nothing else. Each kind by the rule of its own page.
process.env.SETTINGS_KEY ??= "k".repeat(32);
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { addItem, record } from "../../src/lib/desks/assets";
import { putMember, saveDesk, saveKind } from "../../src/lib/desks/desks";
import { saveHelpKind } from "../../src/lib/desks/help-setup";
import { ask } from "../../src/lib/desks/questions";
import { inboxOf, type Kind } from "../../src/lib/inbox";
import { answer } from "../../src/lib/leave/requests";
import { viewerFor } from "../../src/lib/people/access";
import type { Role } from "../../src/lib/session";
import { asHome, peopleDb, person } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const NOW = "2027-06-01", SECRET = "zebra"; // a Tuesday; the word is what somebody asked in private
let d: Awaited<ReturnType<typeof peopleDb>>;
const id: Record<string, string> = {};
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const box = async (who: string, role: Role) => { const u = { id: who, role, email: null, staff: null }; return inboxOf(u, await viewerFor(u, NOW)); };
/** What waits, as "kind: what". */
const waits = async (who: string, role: Role) => (await box(who, role)).rows.map((r) => `${r.kind}: ${r.what}`).sort();
const row = async (who: string, role: Role, kind: Kind) => (await box(who, role)).rows.find((r) => r.kind === kind)!;

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  id.top = await person("Top"); id.meera = await person("Meera", { MANAGER: id.top });
  for (const [n, at] of [["Dev", { MANAGER: id.meera }], ["Bala", { MANAGER: id.meera }], ["Quit", { MANAGER: id.meera }], ["Kiran", {}], ["Hana", { MANAGER: id.top }]] as const) id[n.toLowerCase()] = await person(n, at);
  for (const w of ["top", "meera", "dev", "bala", "quit", "kiran"]) { await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('${w}', '${w}', 'EMPLOYEE', 'x')`); await d.query(`UPDATE "Employee" SET "userId" = '${w}' WHERE id = '${id[w]}'`); }
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('hana', 'Hana', 'HR', 'x'), ('nohr', 'Nohr', 'HR', 'x'), ('rec', 'Rec', 'RECRUITER', 'x'), ('int', 'Int', 'INTERVIEWER', 'x'), ('nila', 'Nila', 'CANDIDATE', 'x'), ('omar', 'Omar', 'CANDIDATE', 'x'), ('friend', 'Friend', 'CANDIDATE', 'x'), ('joy', 'Joy', 'CANDIDATE', 'x')`);
  await d.query(`UPDATE "Employee" SET "userId" = 'hana', "candidateId" = 'friend' WHERE id = '${id.hana}'`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('hana', true, '{}', '{}', 'admin', now())`);

  // Dev asked his manager yesterday; Kiran, who has none, asked HR a week ago.
  await d.query(`INSERT INTO "LeaveType"(id, name, paid, private) VALUES ('casual', 'Casual', true, false)`);
  for (const [w, at] of [["dev", "2027-05-31"], ["kiran", "2027-05-25"]]) await d.query(`INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "fromDay", "toDay", note, state, "createdById", "createdAt") VALUES ('lv-${w}', '${id[w]}', 'casual', '2027-06-14', '2027-06-15', 'A wedding', 'WAITING', '${w}', '${at} 06:00')`);
  await d.query(`INSERT INTO "DayFix"(id, "employeeId", day, kind, "inAt", "outAt", reason, state, "createdById", "createdAt") VALUES ('fx', '${id.dev}', '2027-05-26', 'TIMES', 540, 1080, 'Forgot', 'WAITING', 'dev', '2027-05-31 06:00')`);
  await d.query(`INSERT INTO "Swap"(id, "fromId", "toId", day, state, "createdAt") VALUES ('sw', '${id.dev}', '${id.bala}', '2027-06-10', 'AGREED', '2027-05-31 06:00'), ('sw2', '${id.kiran}', '${id.bala}', '2027-06-11', 'ASKED', '2027-05-31 06:00')`);
  await d.query(`INSERT INTO "Probation"(id, "periodId", "endsOn") SELECT 'pr', id, '2027-05-31' FROM "EmploymentPeriod" WHERE "employeeId" = '${id.dev}'`);
  await d.query(`INSERT INTO "LetterTemplate"(id, name, body, purpose, askable, "updatedById", "updatedAt") VALUES ('tpl', 'Work letter', 'x', 'GENERAL', true, 'admin', now())`);
  await d.query(`INSERT INTO "LetterRequest"(id, "employeeId", "templateId", "forWhom", "createdAt") VALUES ('lr', '${id.dev}', 'tpl', 'A bank', '2027-05-28 06:00')`);
  await d.query(`INSERT INTO "CompanyPolicy"(id, name) VALUES ('pol', 'Travel')`);
  await d.query(`INSERT INTO "PolicyVersion"(id, "policyId", number, body, sha256, "startsOn", days, "publishedAt", "publishedById", "createdById", "updatedAt") VALUES ('pv', 'pol', 1, 'x', 'x', '2027-05-10', 14, now(), 'admin', 'admin', now())`);
  await d.query(`INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way) SELECT 'pa-' || "employeeId", 'pv', "employeeId", id, 'x', '2027-05-12', 'SIGNED_IN' FROM "EmploymentPeriod" WHERE "employeeId" <> '${id.dev}'`);
  await d.query(`INSERT INTO "Exit"(id, "periodId", kind, state, "askedLastDay", "createdById", "createdAt") SELECT 'x-quit', id, 'RESIGNED', 'ASKED', '2027-06-30', 'quit', '2027-05-28 06:00' FROM "EmploymentPeriod" WHERE "employeeId" = '${id.quit}'`);
  // Three offers wait: Nila's, which Hana may approve; Omar's, which Hana wrote; and the one to Hana's own account as a candidate.
  for (const [n, c, by] of [["a", "nila", "admin"], ["b", "omar", "hana"], ["c", "friend", "admin"]]) {
    await d.query(`INSERT INTO "Offer"(id, "candidateId", state, "createdAt") VALUES ('of-${n}', '${c}', 'WAITING', '2027-05-20 06:00')`);
    await d.query(`INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "joinOn", "editorIds", "submittedAt") VALUES ('ov-${n}', 'of-${n}', 1, '${c}', 'Analyst', 'acme', 'blr', '2027-06-14', '{${by}}', '2027-05-20 06:00')`);
  }
  await d.query(`INSERT INTO "Offer"(id, "candidateId", state) VALUES ('of-j', 'joy', 'ACCEPTED')`);
  await d.query(`INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "joinOn", "editorIds") VALUES ('ov-j', 'of-j', 1, 'Joy', 'Analyst', 'acme', 'blr', '2027-06-14', '{}')`);
  await d.query(`INSERT INTO "Joining"(id, "offerId", "joinOn") VALUES ('j', 'of-j', '2027-06-14')`);
  await d.query(`INSERT INTO "JoiningTask"(id, "joiningId", name, owner, "ownerId", days, "doneAt", "doneById") VALUES ('jt', 'j', 'Seat plan', 'PERSON', '${id.meera}', -14, NULL, NULL), ('jt2', 'j', 'Done already', 'PERSON', '${id.meera}', -14, now(), 'meera')`);

  await asHome(async () => {
    // Messages the agent wrote: Meera's own, one that moved on to somebody else, and the recruiter's.
    await prisma.agentMessage.createMany({ data: ([["m1", "meera", "meera"], ["m2", "hana", "meera"], ["m3", "rec", "rec"]] as const).map(([mid, s, f]) => ({ id: mid, toId: "dev", senderId: s, firstSenderId: f, askIds: ["x"], state: "WAITING", writtenOn: new Date("2027-05-31"), since: new Date("2027-05-20") })) });
    const as = (who: string) => viewerFor({ id: who, role: "EMPLOYEE", email: null }, NOW), admin = await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, NOW);
    const it = await saveDesk(admin, null, { name: "IT", locationId: null, lettersWait: true }); await putMember(admin, it, id.bala, true);
    const laptop = await saveKind(admin, null, { deskId: it, name: "Laptop", details: [] });
    for (const [tag, w] of [["L-1", "dev"], ["L-2", "meera"], ["L-3", "kiran"]]) { id[tag] = await addItem(admin, { kindId: laptop, tag, details: {}, locationId: null, on: "2027-05-10" }); await record(admin, id[tag], 1, "GIVEN", { on: NOW, holderId: id[w] }); }
    await record(await as("kiran"), id["L-3"], 2, "NOT_RECEIVED", { on: NOW });
    await record(await as("meera"), id["L-2"], 2, "CONFIRMED", { on: NOW });
    await d.query(`ALTER TABLE "AssetEntry" DISABLE TRIGGER USER`); await d.query(`UPDATE "AssetEntry" SET "createdAt" = '${NOW} 06:00'`);
    const priv = await saveHelpKind(admin, null, { deskId: it, name: "Personal", days: 2, firstId: null, private: true });
    id.q = await ask(await as("kiran"), { kindId: priv, subject: SECRET, text: SECRET, private: true, formKey: "k" }, []);
  });
});
after(async () => { await d?.close(); });

t("a manager: their team's answers, views and leavers, their own tasks and messages", async () => {
  assert.deepEqual(await waits("meera", "EMPLOYEE"), ["fix: Dev", "leave: Dev", "leaver: Quit", "message: A reminder", "swap: Dev and Bala", "task: Seat plan", "view: Dev"]);
});

t("an employee: an item to confirm, a policy, a swap asked of them, a reply; and a desk's work for who is on it", async () => {
  assert.deepEqual(await waits("dev", "EMPLOYEE"), ["item: Laptop L-1", "policy: Travel"]);
  assert.deepEqual(await waits("bala", "EMPLOYEE"), ["desk: Kiran", "desk: Laptop L-3", "trade: Kiran"]);
  assert.deepEqual(await waits("kiran", "EMPLOYEE"), []);
  await d.query(`INSERT INTO "HelpEntry"(id, "questionId", seq, step, text, "on", "createdById") SELECT 'he', "questionId", seq + 1, 'REPLY', text, '${NOW}', 'bala' FROM "HelpEntry" WHERE "questionId" = '${id.q}' ORDER BY seq DESC LIMIT 1`);
  assert.deepEqual(await waits("kiran", "EMPLOYEE"), ["reply: Personal"]);
  for (const who of ["bala", "kiran"]) assert.doesNotMatch(JSON.stringify(await box(who, "EMPLOYEE")), new RegExp(SECRET), "what it is about is read by opening it");
});

t("HR: offers they may approve, resignations, letters, and leave that waits for HR; nobody of their own, nothing they wrote", async () => {
  assert.deepEqual(await waits("hana", "HR"), ["leave: Kiran", "letter: Dev", "offer: nila", "resignation: Quit"]);
  assert.deepEqual(await waits("nohr", "HR"), [], "HR that looks after nobody");
});

t("who is both manager and HR sees a resignation once, as HR, who can answer it", async () => {
  await d.query(`UPDATE "User" SET role = 'HR' WHERE id = 'meera'`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('meera', true, '{}', '{}', 'admin', now())`);
  assert.deepEqual((await waits("meera", "HR")).filter((r) => r.endsWith("Quit")), ["resignation: Quit"]);
  await d.query(`DELETE FROM "EmployeeAccess" WHERE "userId" = 'meera'`); await d.query(`UPDATE "User" SET role = 'EMPLOYEE' WHERE id = 'meera'`);
});

t("a recruiter has their messages, an interviewer the times to answer, and each opens where they may go", async () => {
  assert.deepEqual(await waits("rec", "RECRUITER"), ["message: A reminder"]);
  assert.equal((await row("rec", "RECRUITER", "message")).href, "/console/to-send");
  assert.equal((await row("meera", "EMPLOYEE", "message")).href, "/my/to-send");
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('jr', 'Analyst')`);
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", "createdById") VALUES ('dr', 'Drive', 'jr', 'admin')`);
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind) VALUES ('rd', 'dr', 1, 'Talk', 'INTERVIEW')`);
  await d.query(`INSERT INTO "InterviewBooking"(id, "roundId", "studentId", "interviewerId", "startsAt", minutes, status, "createdById", "askedAt") VALUES ('ib', 'rd', 'nila', 'int', now() + interval '5 days', 30, 'HELD', 'admin', now())`);
  assert.deepEqual(await waits("int", "INTERVIEWER"), ["time: Nila"]);
  await d.query(`UPDATE "InterviewBooking" SET "interviewerYesAt" = now() WHERE id = 'ib'`);
  assert.deepEqual(await waits("int", "INTERVIEWER"), []);
});

t("late first, then the longest waiting; late by the company's own limits", async () => {
  const { rows } = await box("hana", "HR");
  assert.deepEqual(rows.map((r) => [r.what, r.late]), [["nila", true], ["Kiran", true], ["Quit", true], ["Dev", false]]);
  assert.deepEqual((await box("meera", "EMPLOYEE")).rows.filter((r) => r.late).map((r) => [r.what, r.lateBy]), [["Seat plan", 1], ["Dev", 1]], "a task due yesterday, a probation that ended yesterday");
});

t("answered: it leaves the list", async () => {
  const v = await viewerFor({ id: "meera", role: "EMPLOYEE", email: null }, NOW);
  assert.equal((await answer(v, ["lv-dev"], false, "No")).done, 1);
  assert.ok(!(await waits("meera", "EMPLOYEE")).includes("leave: Dev"));
});

t("a kind that can't be read is said so, and the others stand", async () => {
  await d.query(`ALTER TABLE "AgentMessage" RENAME TO "Elsewhere"`);
  try {
    const { rows, failed } = await box("meera", "EMPLOYEE");
    assert.deepEqual(failed, ["message"]); assert.ok(rows.length > 3);
  } finally { await d.query(`ALTER TABLE "Elsewhere" RENAME TO "AgentMessage"`); }
});
