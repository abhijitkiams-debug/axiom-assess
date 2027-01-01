// hr-home task 5: what is open for people, their time and their exits; never more than the reader may see (FR-B1, FR-B7, AC-B1, AC-B3).
process.env.SETTINGS_KEY ??= "k".repeat(32);
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { addItem, record } from "../../src/lib/desks/assets";
import { putMember, saveDesk, saveKind } from "../../src/lib/desks/desks";
import { saveHelpKind } from "../../src/lib/desks/help-setup";
import { ask } from "../../src/lib/desks/questions";
import { homeFor, linesFor, rowsOf, type LineKey, type Places } from "../../src/lib/home/lines";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { setLeaving } from "../../src/lib/people/changes";
import { asHome, peopleDb, person } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const NOW = "2027-06-01", SECRET = "zebra"; // a Tuesday; the word stands in everything nobody may read off the dashboard
let d: Awaited<ReturnType<typeof peopleDb>>;
const id: Record<string, string> = {}, v: Record<string, Viewer> = {};
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const rows = (who: Viewer, key: LineKey, f: Places = {}) => rowsOf(who, key, f);
const what = async (who: Viewer, key: LineKey, f: Places = {}) => (await rows(who, key, f)).map((r) => r.what);
const leave = async (e: string, lastDay: string) => setLeaving({ id: "admin", today: NOW }, id[e], (await prisma.employee.findUniqueOrThrow({ where: { id: id[e] } })).version, { noticeFrom: null, lastDay, reason: null });

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  id.meera = await person("Meera");
  for (const [n, at] of [["Dev", { MANAGER: id.meera }], ["Bala", { DEPARTMENT: "sales" }], ["Pia", { LOCATION: "pune", MANAGER: id.meera }], ["Hana", { LOCATION: "pune" }], ["Gone", {}], ["Going", { LOCATION: "pune", MANAGER: id.meera }], ["Quit", {}]] as const) id[n.toLowerCase()] = await person(n, { DEPARTMENT: "risk", ...at });
  for (const w of ["meera", "dev", "bala", "pia", "gone", "going", "quit"]) { await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('${w}', '${w}', 'EMPLOYEE', 'x')`); await d.query(`UPDATE "Employee" SET "userId" = '${w}' WHERE id = '${id[w]}'`); }
  // Hana looks after Pune, works there herself, and has asked for things too.
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('hana', 'hana', 'HR', 'x'), ('nohr', 'nohr', 'HR', 'x'), ('hrall', 'hrall', 'HR', 'x')`);
  await d.query(`UPDATE "Employee" SET "userId" = 'hana' WHERE id = '${id.hana}'`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('hana', false, '{}', '{pune}', 'admin', now()), ('hrall', true, '{}', '{}', 'admin', now())`);
  await d.query(`INSERT INTO "Holiday"(id, "locationId", day, name) VALUES ('h1', 'pune', '2027-05-28', 'Made-up day')`);

  // Leave asked for on Thursday 27 May: three working days in Bengaluru, two in Pune.
  await d.query(`INSERT INTO "LeaveType"(id, name, paid, private) VALUES ('casual', 'Casual', true, false), ('hidden', '${SECRET} leave', true, true)`);
  for (const [w, type] of [["dev", "hidden"], ["pia", "casual"], ["hana", "casual"]]) await d.query(`INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "fromDay", "toDay", note, state, "createdById", "createdAt") VALUES ('lv-${w}', '${id[w]}', '${type}', '2027-06-14', '2027-06-15', '${SECRET}', 'WAITING', '${w}', '2027-05-27 06:00')`);
  await d.query(`INSERT INTO "DayFix"(id, "employeeId", day, kind, "inAt", "outAt", reason, state, "createdById", "createdAt") VALUES ('fx', '${id.dev}', '2027-05-26', 'TIMES', 540, 1080, '${SECRET}', 'WAITING', 'dev', '2027-05-31 06:00')`);
  await d.query(`INSERT INTO "Swap"(id, "fromId", "toId", day, state, "createdAt") VALUES ('sw', '${id.dev}', '${id.bala}', '2027-06-10', 'AGREED', '2027-05-20 06:00')`);
  // Probation: over since yesterday, and in 20 days; a third in two months.
  for (const [w, ends] of [["dev", "2027-05-31"], ["pia", "2027-06-21"], ["bala", "2027-08-01"]]) await d.query(`INSERT INTO "Probation"(id, "periodId", "endsOn") SELECT 'pr-${w}', id, '${ends}' FROM "EmploymentPeriod" WHERE "employeeId" = '${id[w]}'`);
  await d.query(`INSERT INTO "LetterTemplate"(id, name, body, purpose, askable, "updatedById", "updatedAt") VALUES ('tpl', 'Work letter', 'x', 'GENERAL', true, 'admin', now())`);
  for (const w of ["dev", "hana"]) await d.query(`INSERT INTO "LetterRequest"(id, "employeeId", "templateId", "forWhom", "createdAt") VALUES ('lr-${w}', '${id[w]}', 'tpl', '${SECRET}', '2027-05-28 06:00')`);
  await d.query(`INSERT INTO "CompanyPolicy"(id, name) VALUES ('pol', 'Travel')`);
  await d.query(`INSERT INTO "PolicyVersion"(id, "policyId", number, body, sha256, "startsOn", days, "publishedAt", "publishedById", "createdById", "updatedAt") VALUES ('pv', 'pol', 1, 'x', 'x', '2027-05-10', 14, now(), 'admin', 'admin', now())`);
  await d.query(`INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way) SELECT 'pa', 'pv', "employeeId", id, 'x', '2027-05-12', 'SIGNED_IN' FROM "EmploymentPeriod" WHERE "employeeId" = '${id.dev}'`);

  const see = (who: string, role: "SUPER_ADMIN" | "HR" | "EMPLOYEE", on = NOW) => asHome(() => viewerFor({ id: who, role, email: null }, on));
  v.admin = await see("admin", "SUPER_ADMIN"); v.hrall = await see("hrall", "HR"); v.none = await see("nohr", "HR");
  await asHome(async () => {
    const it = await saveDesk(v.admin, null, { name: "IT", locationId: null, lettersWait: true }), people = await saveDesk(v.admin, null, { name: "Care", locationId: null, lettersWait: false });
    await putMember(v.admin, it, id.bala, true); await putMember(v.admin, people, id.meera, true);
    const laptop = await saveKind(v.admin, null, { deskId: it, name: "Laptop", details: [] });
    for (const [tag, w] of [["L-1", "pia"], ["L-2", "going"]]) { const a = await addItem(v.admin, { kindId: laptop, tag, details: {}, locationId: null, on: "2027-05-10" }); await record(v.admin, a, 1, "GIVEN", { on: "2027-05-25", holderId: id[w] }); id[tag] = a; }
    await d.query(`ALTER TABLE "AssetEntry" DISABLE TRIGGER USER`); await d.query(`UPDATE "AssetEntry" SET "createdAt" = '2027-05-25 06:00' WHERE step = 'GIVEN'`);
    const open = await saveHelpKind(v.admin, null, { deskId: it, name: "Laptop help", days: 2, firstId: null, private: false }), priv = await saveHelpKind(v.admin, null, { deskId: people, name: "Personal", days: 2, firstId: null, private: true });
    for (const [w, kindId, on] of [["dev", open, "2027-05-26"], ["pia", priv, "2027-05-26"], ["going", open, "2027-05-31"]]) id[`q-${w}`] = await ask(await see(w, "EMPLOYEE", on), { kindId, subject: SECRET, text: SECRET, private: kindId === priv, formKey: `k-${w}` }, []);
    // Gone: left last month, sign-in open, a task undone. Going: leaves next week. Quit has asked. Dev's exit was cancelled.
    await leave("gone", "2027-05-14"); await leave("going", "2027-06-08");
  });
  const exit = (w: string, state: string, at: string) => d.query(`INSERT INTO "Exit"(id, "periodId", kind, state, "askedLastDay", reason, note, "createdById", "createdAt", "confirmedById", "confirmedAt", "endReason", "endedById", "endedAt") SELECT 'x-${w}', id, 'RESIGNED', '${state}', '2027-06-30', NULL, '${SECRET}', '${w}', '${at}', ${state === "CONFIRMED" ? "'admin', now()" : "NULL, NULL"}, ${state === "CANCELLED" ? "'x', 'admin', now()" : "NULL, NULL, NULL"} FROM "EmploymentPeriod" WHERE "employeeId" = '${id[w]}'`);
  await exit("gone", "CONFIRMED", "2027-05-01"); await exit("going", "CONFIRMED", "2027-05-01"); await exit("quit", "ASKED", "2027-05-28 06:00"); await exit("dev", "CANCELLED", "2027-05-01");
  await d.query(`INSERT INTO "ExitTask"(id, "exitId", name, owner, days, "doneAt", "doneById") VALUES ('k1', 'x-gone', 'Close their email', 'HR', 0, NULL, NULL), ('k2', 'x-going', 'Hand over', 'MANAGER', -1, NULL, NULL), ('k3', 'x-going', 'Card', 'HR', 0, now(), 'admin'), ('k4', 'x-dev', 'Old', 'HR', 0, NULL, NULL)`);
  v.hana = await see("hana", "HR"); v.meera = await see("meera", "EMPLOYEE");
});
after(async () => { await d?.close(); });

t("leave: whose answer it waits for, the dates and never the kind, by the holidays of the place", async () => {
  const [a, b, c] = await rows(v.admin, "leave");
  assert.deepEqual([a, b, c].map((r) => [r.what, r.who, r.late, r.lateBy]), [["Dev", "Meera", true, 1], ["Hana", "HR", false, 0], ["Pia", "Meera", false, 0]].sort((x, y) => Number(y[2]) - Number(x[2])));
  assert.match(a.detail!, /14 Jun/);
  // Approved long ago, asked to take back yesterday: it waits since yesterday, whatever was asked and answered before.
  await d.query(`INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "fromDay", "toDay", state, "createdById", "createdAt", "answeredById", "answeredAt", "cancelFrom") VALUES ('lv-back', '${id.bala}', 'casual', '2027-06-21', '2027-06-22', 'APPROVED', 'bala', '2027-03-01 06:00', 'admin', '2027-03-02', '2027-06-21')`);
  await d.query(`INSERT INTO "AuditLog"(id, action, entity, "entityId", "createdAt") VALUES ('b1', 'leave.cancel.ask', 'leave-request', 'lv-back', '2027-04-01'), ('b2', 'leave.cancel.ask', 'leave-request', 'lv-back', '2027-05-31 06:00')`);
  assert.deepEqual((await rows(v.admin, "leave")).filter((r) => r.id === "lv-back").map((r) => [r.since, r.late]), [["2027-05-31", false]]);
  await d.query(`DELETE FROM "LeaveRequest" WHERE id = 'lv-back'`);
});

t("corrections and swaps stand in one line", async () => {
  assert.deepEqual((await rows(v.admin, "fixes")).map((r) => [r.what, r.since, r.late]), [["Dev and Bala", "2027-05-20", true], ["Dev", "2027-05-31", false]]);
  await d.query(`INSERT INTO "AuditLog"(id, action, entity, "entityId", "createdAt") VALUES ('s1', 'attendance.swap.agree', 'swap', 'sw', '2027-05-31 06:00')`);
  assert.deepEqual((await rows(v.admin, "fixes")).find((r) => r.id === "sw")!.since, "2027-05-31", "it waits for an answer from when the colleague agreed");
});

t("probation, letters and policies", async () => {
  assert.deepEqual((await rows(v.admin, "probation")).map((r) => [r.what, r.since, r.lateBy]), [["Dev", "2027-05-31", 1], ["Pia", "2027-06-21", 0]]);
  assert.deepEqual((await rows(v.admin, "letters")).map((r) => [r.what, r.detail, r.late]), [["Dev", "Work letter", false], ["Hana", "Work letter", false]]);
  const p = await rows(v.admin, "policies");
  assert.ok(!p.some((r) => r.what === "Dev") && p.some((r) => r.what === "Pia"));
  assert.deepEqual([p[0].detail, p[0].since, p[0].lateBy], ["Travel", "2027-05-24", 8]);
});

t("items not confirmed, as the desks count them", async () => {
  assert.deepEqual((await rows(v.admin, "items")).map((r) => [r.what, r.detail, r.late]).sort(), [["Going", "Laptop L-2", true], ["Pia", "Laptop L-1", true]]);
});

t("a private question is in nobody's number unless they may read it (AC-B3)", async () => {
  assert.deepEqual((await what(v.admin, "questions")).sort(), ["Dev", "Going"]);
  assert.deepEqual((await rows(v.admin, "questions")).map((r) => [r.what, r.detail, r.late]), [["Dev", "Laptop help", true], ["Going", "Laptop help", false]]);
  await d.query(`UPDATE "User" SET role = 'HR' WHERE id = 'meera'`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('meera', true, '{}', '{}', 'admin', now())`);
  const lead = await viewerFor({ id: "meera", role: "HR", email: null }, NOW);
  assert.deepEqual((await what(lead, "questions")).sort(), ["Dev", "Going", "Pia"], "Meera leads the desk it was asked at");
  assert.doesNotMatch(JSON.stringify(await rows(lead, "questions")), new RegExp(SECRET));
});

t("exits: resignations, tasks with the desks' own, and a sign-in left open", async () => {
  assert.deepEqual((await rows(v.admin, "resignations")).map((r) => [r.what, r.since, r.lateBy, r.href]), [["Quit", "2027-05-28", 1, "/console/exits/x-quit"]]);
  assert.deepEqual((await rows(v.admin, "exits")).map((r) => [r.what, r.detail, r.who, r.since, r.lateBy]), [
    ["Close their email", "Gone", "HR", "2027-05-14", 18], ["Hand over", "Going", "Meera", "2027-06-07", 0], ["Return 1 item to IT", "Going", "IT", "2027-06-08", 0]]);
  assert.deepEqual((await rows(v.admin, "signins")).map((r) => [r.what, r.since, r.late]), [["Gone", "2027-05-14", true]]);
  await d.query(`UPDATE "User" SET active = false WHERE id = 'gone'`);
  assert.deepEqual(await rows(v.admin, "signins"), []);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('second', 'Second', 'HR', 'x', 'gone@example.test')`);
  await d.query(`UPDATE "Employee" SET "workEmail" = 'gone@example.test' WHERE id = '${id.gone}'`);
  assert.deepEqual(await what(v.admin, "signins"), ["Gone"], "an account with their work email counts too");
});

t("HR for some places gets those people only, and never themself", async () => {
  assert.deepEqual(await what(v.hana, "leave"), ["Pia"]);
  assert.deepEqual(await what(v.hana, "fixes"), []);
  assert.deepEqual(await what(v.hana, "letters"), []);
  assert.deepEqual(await what(v.hana, "probation"), ["Pia"]);
  assert.deepEqual((await what(v.hana, "policies")).sort(), ["Going", "Pia"]);
  assert.deepEqual((await rows(v.hana, "exits")).map((r) => r.detail), ["Going", "Going"]);
  for (const key of ["resignations", "signins", "questions", "items"] as const) assert.deepEqual(await what(v.hana, key), [], key);
});

t("HR without employees, and someone who isn't HR, get none of these", async () => {
  for (const who of [v.none, v.meera]) for (const key of ["leave", "fixes", "probation", "letters", "policies", "items", "questions", "resignations", "exits", "signins"] as const) assert.deepEqual(await rows(who, key), [], key);
  assert.equal(linesFor(v.none).length, 14);
});

t("filters hold for people too, and every number is its list (AC-B1)", async () => {
  assert.deepEqual(await what(v.admin, "leave", { location: "pune" }), ["Hana", "Pia"]);
  assert.deepEqual(await what(v.admin, "fixes", { department: "sales" }), [], "a swap belongs to who asked for it");
  for (const who of [v.admin, v.hrall, v.hana]) for (const f of [{}, { location: "pune" }, { department: "sales" }, { entity: "beta" }] as Places[])
    for (const { line, rows: r } of await homeFor(who, f)) assert.deepEqual(r, await rows(who, line.key, f), line.key);
});

t("nothing private is anywhere on it, and one line that fails leaves the rest", async () => {
  assert.doesNotMatch(JSON.stringify(await homeFor(v.admin, {})), new RegExp(SECRET));
  const lines = linesFor(v.admin).map((l) => (l.key === "letters" ? { ...l, rows: async () => { throw new Error("made to fail"); } } : l));
  const all = await homeFor(v.admin, {}, lines);
  assert.equal(all.find((x) => x.line.key === "letters")!.rows, null);
  assert.ok(all.find((x) => x.line.key === "leave")!.rows!.length > 0);
});
