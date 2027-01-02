// time-and-exit tasks 14 and 15: resigning, exits, notice, the checklist, what is left on the last day (FR-B3 to FR-B9, FR-B11, FR-B13, BR-1, BR-6 to BR-8, AC-B2, AC-B5, AC-B6).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/db";
import { cancelExit, changeKind, confirmExit, decideAndOpen, exitFor, exitsOf, listExits, myExit, myExitTasks, openExit, removeExitTask, resign, saveExitTask, teamExits, tickExitTask, withdraw } from "../../src/lib/exit/exits";
import { probationOf, setProbation } from "../../src/lib/exit/probation";
import { exitSetup, saveExitAsk } from "../../src/lib/exit/setup";
import { ask } from "../../src/lib/leave/requests";
import { findPerson, viewerFor, type Viewer } from "../../src/lib/people/access";
import { closeAccess } from "../../src/lib/exit/access";
import { moveReports, rehire } from "../../src/lib/people/changes";
import { toDay } from "../../src/lib/people/fields";
import { saveHoliday } from "../../src/lib/time/setup";
import { admin, as, form, HR, hrPune, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  w = await asHome(() => leaveWorld(d));
  await d.query(`UPDATE "User" SET "passwordHash" = '${await bcrypt.hash("right-one", 4)}' WHERE id LIKE 'u-%'`);
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const version = async (id: string) => (await prisma.employee.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;
const dates = async (id: string) => { const p = await prisma.employmentPeriod.findFirstOrThrow({ where: { employeeId: id }, orderBy: { joinedOn: "desc" } }); return [p.noticeFrom && toDay(p.noticeFrom), p.lastDay && toDay(p.lastDay), p.reason]; };
const letter = (more = {}) => ({ lastDay: "2027-07-15", reason: "ROLE", note: "Thank you all", password: "right-one", ...more });
const confirm = async (id: string, who: string, lastDay: string, noticeFrom: string | null = null, why = "Agreed", v = admin()) => confirmExit(await v, id, { noticeFrom, lastDay, why, version: await version(who) });
let x: string;

const asked = async (v: Viewer) => (await listExits(v, { q: "", show: "open", page: 1 })).rows.filter((r) => r.state === "ASKED").length;

t("resigning needs the password, a day ahead and a reason from the list", async () => {
  const dev = await as("dev");
  await refused(resign(dev, letter({ password: "wrong" })), /incorrect/);
  await refused(resign(dev, letter({ lastDay: "2027-05-31" })), /today or later/);
  await refused(resign(dev, letter({ lastDay: "2027-02-30" })), /real date/);
  await refused(resign(dev, letter({ reason: "NONE" })), /Choose a reason/);
  await prisma.user.update({ where: { id: "u-dev" }, data: { mustChangePassword: true } });
  await refused(resign(dev, letter()), /Set your own password/);
  await prisma.user.update({ where: { id: "u-dev" }, data: { mustChangePassword: false } });
  assert.equal(await prisma.exit.count(), 0);
  x = await resign(dev, letter());
  await refused(resign(dev, letter()), /already/);
  assert.deepEqual(await dates(w.ids.dev), [null, null, null], "the record waits for HR");
});

t("the person, the managers above and HR in scope see it; nobody else does, by page, list or count (BR-8, AC-B5)", async () => {
  assert.equal((await myExit(await as("dev")))?.id, x);
  for (const who of ["mira", "ceo"]) assert.deepEqual((await teamExits(await as(who))).map((e) => [e.name, e.state, e.askedLastDay]), [["Dev", "ASKED", "2027-07-15"]]);
  for (const who of ["bala", "chitra", "pune"]) {
    const v = await as(who);
    assert.deepEqual([await myExit(v), await teamExits(v), (await listExits(v, { q: "", show: "open", page: 1 })).total, await exitFor(v, x)], [null, [], 0, null]);
    assert.equal((await findPerson(v, w.ids.dev, "directory"))?.status, "active");
  }
  const pune = await hrPune();
  assert.deepEqual([await exitFor(pune, x), (await listExits(pune, { q: "", show: "open", page: 1 })).counts.open], [null, 0]);
  assert.equal(await exitFor(await as("mira"), x), null, "the exit itself is HR's");
  const list = await listExits(await admin(), { q: "de", show: "open", page: 1 });
  assert.deepEqual([list.total, list.rows[0].name, list.rows[0].state], [1, "Dev", "ASKED"]);
  assert.deepEqual([await asked(await admin()), await asked(pune), await asked(await as("mira"))], [1, 0, 0], "whose answer it waits for");
});

t("Axiom works out the last day from the notice; HR confirms it, or gives a reason for another (FR-B6)", async () => {
  await prisma.exit.update({ where: { id: x }, data: { createdAt: new Date(`${NOW}T04:00:00Z`) } });
  const e = (await exitFor(await admin(), x))!;
  assert.deepEqual(e.proposal, { noticeFrom: NOW, lastDay: "2027-07-31", noticeDays: 60, probation: false });
  await refused(confirm(x, w.ids.dev, "2027-07-15", NOW, ""), /Say why/);
  await refused(confirm(x, w.ids.dev, "2027-07-15", NOW, "x", hrPune()), /not found/);
  await refused(confirmExit(await admin(), x, { noticeFrom: NOW, lastDay: "2027-07-31", why: "", version: 99 }), /Someone else/);
  await confirm(x, w.ids.dev, "2027-07-31", NOW, "");
  assert.deepEqual(await dates(w.ids.dev), [NOW, "2027-07-31", "Resigned"], "in the one place they always were (FR-B7, AC-B2)");
  assert.equal((await findPerson(await as("bala"), w.ids.dev, "directory"))?.status, "notice");
  await refused(withdraw(await as("dev"), x), /HR/);
});

t("the checklist starts with the confirmed day and shows under My tasks without the reason (FR-B8)", async () => {
  const [mine] = await myExitTasks(await as("mira"));
  assert.deepEqual({ ...mine, id: "" }, { id: "", task: "Hand over their work", due: "2027-07-30", done: false, name: "Dev", role: null, location: "Bengaluru", lastDay: "2027-07-31" });
  assert.deepEqual([await myExitTasks(await as("dev")), await myExitTasks(await as("ceo"))], [[], []]);
  await refused(tickExitTask(await as("bala"), mine.id, true), /not found/);
  await refused(tickExitTask(await as("dev"), mine.id, true), /not found/);
  await tickExitTask(await as("mira"), mine.id, true);
  await tickExitTask(await as("mira"), mine.id, true);
  assert.equal(await prisma.auditLog.count({ where: { action: "employee.exit", meta: { path: ["did"], equals: "task done" } } }), 1);
  const add = { name: "Return the car", owner: "PERSON" as const, ownerId: w.ids.bala, days: 1, needed: true };
  await saveExitTask(await admin(), x, null, add);
  const [bala] = await myExitTasks(await as("bala"));
  assert.deepEqual([bala.task, bala.due], ["Return the car", "2027-08-01"]);
  await refused(saveExitTask(await admin(), x, null, { ...add, ownerId: w.ids.dev }), /leaving/);
  await refused(saveExitTask(await as("mira"), x, null, add), /not found/);
  await removeExitTask(await admin(), x, bala.id);
  assert.deepEqual(await myExitTasks(await as("bala")), []);
});

t("tasks chosen for a kind of exit go only to that kind", async () => {
  await saveExitAsk(HR, null, { name: "Write to the family", owner: "HR", ownerId: null, days: 1, needed: false, kinds: ["DIED"] });
  assert.equal((await exitSetup()).tasks.length, 4);
  assert.ok(!(await exitFor(await admin(), x))!.tasks.some((k) => k.name === "Write to the family"));
});

t("leave left by type and the day final wages are due, past a weekend and a holiday (FR-B11, AC-B4)", async () => {
  await saveHoliday(HR, null, { locationId: "blr", day: "2027-08-02", name: "A Monday off", optional: false });
  const e = (await exitFor(await admin(), x))!;
  assert.equal(e.wagesDue, "2027-08-04", "Saturday the 31st, then Tuesday and Wednesday");
  assert.ok(e.leave.find((l) => l.name === "Casual")!.left > 0);
  const mine = (await myExit(await as("dev")))!;
  assert.deepEqual([mine.lastDay, mine.wagesDue, mine.leave.map((l) => l.name)], ["2027-07-31", "2027-08-04", e.leave.map((l) => l.name)]);
});

t("the dates can move, with a reason, and tasks move along", async () => {
  await refused(confirm(x, w.ids.dev, "2027-08-13", NOW, ""), /Say why/);
  await confirm(x, w.ids.dev, "2027-08-13", NOW, "Two more weeks for the audit");
  const e = (await exitFor(await admin(), x))!;
  assert.deepEqual([e.lastDay, e.why, e.tasks.find((k) => k.owner === "MANAGER")!.due], ["2027-08-13", "Two more weeks for the audit", "2027-08-12"]);
  assert.deepEqual(e.history.map((h) => h.did), ["asked", "confirmed", "task done", "task added", "task removed", "dates changed"]);
});

t("cancelling puts the record back; the history stays; they can resign again (FR-B13, AC-B6)", async () => {
  await refused(cancelExit(await admin(), x, " "), /Say why/);
  await cancelExit(await admin(), x, "They are staying");
  assert.deepEqual(await dates(w.ids.dev), [null, null, null]);
  assert.deepEqual([await myExitTasks(await as("mira")), await teamExits(await as("mira")), await myExit(await as("dev"))], [[], [], null]);
  const e = (await exitFor(await admin(), x))!;
  assert.deepEqual([e.state, e.endReason], ["CANCELLED", "They are staying"]);
  await refused(cancelExit(await admin(), x, "x"), /closed/);
  assert.deepEqual([(await exitsOf(w.ids.dev)).map((e) => [e.id, e.state, e.open]), await asked(await admin())], [[[x, "CANCELLED", false]], 0]);
  const again = await resign(await as("dev"), letter());
  await withdraw(await as("dev"), again);
  assert.equal((await prisma.exit.findUniqueOrThrow({ where: { id: again } })).state, "WITHDRAWN");
  await refused(withdraw(await as("dev"), again), /not found|closed/);
});

t("someone with people under them, and the last Company Admin, are shown and refused (BR-6)", async () => {
  const id = await openExit(await admin(), w.ids.mira, { kind: "RETRENCHED", note: "" });
  const e = (await exitFor(await admin(), id))!;
  assert.deepEqual(e.ties.reports.map((r) => r.name), ["Bala", "Chitra", "Dev"]);
  await refused(confirm(id, w.ids.mira, "2027-07-31", NOW), /report to them/);
  assert.equal((await prisma.exit.findUniqueOrThrow({ where: { id } })).state, "ASKED", "nothing half done");
  assert.deepEqual([await myExit(await as("mira")), await teamExits(await as("ceo"))], [null, []], "what HR prepares is HR's until it is confirmed");
  await assert.rejects(resign(await as("mira"), letter()), (e: Error) => /Talk to HR/.test(e.message) && !/last day|arranged|already/.test(e.message), "and resigning does not give it away");
  await moveReports(HR, w.ids.mira, await Promise.all(["dev", "bala", "chitra"].map(async (n) => ({ id: w.ids[n as "dev"], version: await version(w.ids[n as "dev"]) }))), { managerId: w.ids.ceo, startsOn: NOW, reason: "x" });
  assert.deepEqual((await exitFor(await admin(), id))!.ties.reports, []);
  await confirm(id, w.ids.mira, "2027-07-31", NOW);
  await cancelExit(await admin(), id, "x");
  await prisma.employee.update({ where: { id: w.ids.ceo }, data: { userId: "admin" } });
  await prisma.user.create({ data: { id: "hr-all", name: "Hr All", role: "HR", passwordHash: "x", email: "all@example.test" } });
  await prisma.employeeAccess.create({ data: { userId: "hr-all", everyone: true, grantedById: "admin" } });
  await refused(openExit(await admin(), w.ids.ceo, { kind: "RETIRED", note: "" }), /not found/);
  const hr = await viewerFor({ id: "hr-all", role: "HR", email: "all@example.test" }, NOW);
  const last = await openExit(hr, w.ids.ceo, { kind: "RETIRED", note: "" });
  assert.equal((await exitFor(hr, last))!.ties.lastAdmin, true);
  await cancelExit(hr, last, "x");
  await prisma.employee.update({ where: { id: w.ids.ceo }, data: { userId: "u-ceo" } });
});

t("they resign, then stop coming: HR changes the kind and both stay in the history", async () => {
  const id = await resign(await as("bala"), letter());
  await confirm(id, w.ids.bala, "2027-07-15", NOW);
  await refused(changeKind(await admin(), id, "ABSENT", ""), /Say why/);
  await changeKind(await admin(), id, "ABSENT", "No answer since Monday");
  const e = (await exitFor(await admin(), id))!;
  assert.deepEqual([e.kind, e.reason, e.lastDay, (await dates(w.ids.bala))[2]], ["ABSENT", "ROLE", "2027-07-15", "Stopped coming to work"]);
  assert.deepEqual(e.history.at(-1), { did: "kind changed", by: "Asha Admin", from: "RESIGNED", to: "ABSENT", why: "No answer since Monday", at: e.history.at(-1)!.at });
});

t("a death: no notice, no task for them, their emergency contact, two months for wages", async () => {
  const later = () => admin("2027-06-05");
  await prisma.employeePrivate.create({ data: { employeeId: w.ids.chitra, emergencyName: "Ravi", emergencyPhone: "000" } });
  await saveExitAsk(HR, null, { name: "Named for her", owner: "PERSON", ownerId: w.ids.chitra, days: 0, needed: false, kinds: [] });
  const id = await openExit(await later(), w.ids.chitra, { kind: "DIED", note: "" });
  assert.equal((await exitFor(await later(), id))!.proposal, null);
  await confirm(id, w.ids.chitra, "2027-06-02", NOW, "", later());
  const e = (await exitFor(await later(), id))!;
  assert.deepEqual([(await dates(w.ids.chitra))[0], e.wagesDue, e.emergency], [null, "2027-08-02", { name: "Ravi", phone: "000" }]);
  assert.deepEqual(e.tasks.map((k) => [k.name, k.owner]).sort(), [["Close their email and other accounts", "HR"], ["Collect the laptop, ID card and keys", "HR"], ["Named for her", "HR"], ["Write to the family", "HR"]]);
  await refused(cancelExit(await later(), id, "x"), /has passed/);
  const left = await listExits(await later(), { q: "", show: "left", page: 1 });
  assert.deepEqual(left.rows.map((r) => r.name), ["Chitra"]);
});

t("ending probation opens the exit in the same save, and cancelling that opens the probation again (FR-B3)", async () => {
  await setProbation(await admin(), w.ids.dev, "2027-06-20", "x");
  const p = (await probationOf(w.ids.dev))!;
  await refused(decideAndOpen(await admin(), p.id, "DIED", "x"), /Choose/);
  const id = await decideAndOpen(await admin(), p.id, "DISMISSED", "Not the right job");
  assert.deepEqual([(await probationOf(w.ids.dev))!.decision, (await exitFor(await admin(), id))!.kind], ["ENDED", "DISMISSED"]);
  await cancelExit(await admin(), id, "Another chance");
  assert.equal((await probationOf(w.ids.dev))!.decision, null);
  const y = await resign(await as("dev"), letter({ lastDay: "2027-06-05" }));
  await prisma.exit.update({ where: { id: y }, data: { createdAt: new Date(`${NOW}T04:00:00Z`) } });
  assert.deepEqual((await exitFor(await admin(), y))!.proposal, { noticeFrom: NOW, lastDay: "2027-07-01", noticeDays: 30, probation: true });
  // Notice given on paper before it was entered: the day it gives needs no reason, any other does.
  await refused(confirm(y, w.ids.dev, "2027-07-01", "2027-05-20", ""), /gives 19 Jun 2027.*Say why/);
  await confirm(y, w.ids.dev, "2027-06-19", "2027-05-20", "");
});

t("leave booked past the last day is shown to HR", async () => {
  await ask(await as("pune"), form(w.types.casual, "2027-07-20", "2027-07-21"));
  const id = await openExit(await admin(), w.ids.pune, { kind: "CONTRACT_END", note: "" });
  await confirm(id, w.ids.pune, "2027-07-16");
  assert.deepEqual((await exitFor(await admin(), id))!.ties.leave.map((l) => [l.fromDay, l.toDay]), [["2027-07-20", "2027-07-21"]]);
});

t("someone who comes back starts anew: the old exit can't touch their new job, and they can resign from it", async () => {
  const old = (await prisma.exit.findFirstOrThrow({ where: { period: { employeeId: w.ids.pune } } })).id, day = "2027-08-02", who = w.ids.pune;
  assert.equal((await exitFor(await admin(day), old))!.rehired, false);
  await rehire({ ...HR, today: day }, who, await version(who), { joinedOn: day, values: {} });
  const hr = await admin(day), me = await as("pune", day);
  assert.equal(await myExit(me), null, "what is over isn't shown as theirs now");
  await refused(confirm(old, who, "2027-09-30", null, "x", admin(day)), /work here again/);
  await refused(changeKind(hr, old, "DISMISSED", "x"), /work here again/);
  await refused(cancelExit(hr, old, "x"), /work here again/);
  await refused(closeAccess(hr, old), /work here again/);
  assert.deepEqual(await dates(who), [null, null, null]);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: "u-pune" } })).active, true);
  const e = (await exitFor(hr, old))!;
  assert.deepEqual([e.rehired, e.lastDay], [true, "2027-07-16"], "it stays as history");
  await saveExitTask(hr, old, null, { name: "Send the certificate", owner: "HR", ownerId: null, days: 5, needed: false }); // what was left to do can still be done
  const next = await resign(me, letter({ lastDay: "2027-10-01" }));
  assert.equal((await myExit(me))!.id, next);
});
