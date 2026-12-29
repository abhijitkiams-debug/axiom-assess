// time-and-exit task 13: probation (FR-B1, FR-B2, BR-1, BR-2, BR-11, BR-12, AC-B1).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { decide, extend, giveView, probationOf, probationsDue, setProbation, startProbations, viewsWanted } from "../../src/lib/exit/probation";
import { removeTerm, saveTerm, setProbationStart, exitSetup } from "../../src/lib/exit/setup";
import { editDetails, rehire, setLeaving } from "../../src/lib/people/changes";
import { admin, as, HR, hrPune, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
const ids = {} as Record<"old" | "nia" | "intern" | "beta" | "future" | "gone", string>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  w = await asHome(() => leaveWorld(d));
  const under = { MANAGER: w.ids.mira };
  ids.old = await person("Old Hand", under, "2027-01-15");
  ids.nia = await person("Nia New", under, "2027-02-01");
  ids.intern = await person("Ivo Intern", { ...under, EMPLOYMENT_TYPE: "INTERN" }, "2027-05-20");
  ids.beta = await person("Bea Beta", { LEGAL_ENTITY: "beta", LOCATION: "pune" }, "2027-05-20");
  ids.future = await person("Fay Future", under, "2027-07-01");
  ids.gone = await person("Gus Gone", under, "2027-02-02");
  await asHome(() => setLeaving(HR, ids.gone, 1, { noticeFrom: null, lastDay: "2027-04-01", reason: "x" }));
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const names = async (today = NOW) => (await probationsDue(await admin(today))).map((p) => [p.name, p.endsOn, p.overdue]);
const row = async (id: string) => (await probationOf(id))!;

t("nothing starts until HR switches it on, and nobody already here is touched (nobody suddenly overdue)", async () => {
  assert.equal((await exitSetup()).on, null);
  assert.equal(await startProbations(NOW), 0);
  await setProbationStart(HR, "2027-02-01");
  await saveTerm(HR, null, { entityId: null, employmentType: "INTERN", months: 0, noticeDuring: 7, noticeAfter: 7 });
  await saveTerm(HR, null, { entityId: "beta", employmentType: null, months: 3, noticeDuring: 15, noticeAfter: 30 });
  assert.equal(await startProbations(NOW), 2);
  assert.equal(await startProbations(NOW), 0, "a second run does nothing");
  assert.deepEqual([(await row(ids.nia)).endsOn, (await row(ids.beta)).endsOn], ["2027-07-31", "2027-08-19"]);
  for (const id of [ids.old, ids.intern, ids.future, ids.gone, w.ids.dev]) assert.equal(await probationOf(id), null);
  assert.equal(await startProbations("2027-07-01"), 1, "from their first day");
});

t("one entry for each entity and type; the one for everyone else stays", async () => {
  await refused(saveTerm(HR, null, { entityId: "beta", employmentType: null, months: 1, noticeDuring: 1, noticeAfter: 1 }), /already/);
  await refused(saveTerm(HR, null, { entityId: "nowhere", employmentType: null, months: 1, noticeDuring: 1, noticeAfter: 1 }), /Choose/);
  await refused(saveTerm(HR, null, { entityId: null, employmentType: "PERMANENT", months: 25, noticeDuring: 1, noticeAfter: 1 }), /months/);
  const rest = (await exitSetup()).terms.find((x) => !x.entityId && !x.employmentType)!;
  assert.deepEqual([rest.months, rest.noticeDuring, rest.noticeAfter], [6, 30, 60], "what Axiom suggests");
  await refused(removeTerm(HR, rest.id), /everyone else/);
});

t("HR sees who is due within 30 days and who is overdue; a date that passes decides nothing (AC-B1)", async () => {
  assert.deepEqual(await names(), []);
  assert.deepEqual(await names("2027-07-01"), [["Nia New", "2027-07-31", false]]);
  assert.deepEqual(await names("2027-08-10"), [["Nia New", "2027-07-31", true], ["Bea Beta", "2027-08-19", false]]);
  assert.equal((await row(ids.nia)).decision, null);
  assert.deepEqual((await probationsDue(await hrPune("2027-08-10"))).map((p) => p.name), ["Bea Beta"], "only their own places");
  assert.deepEqual(await probationsDue(await as("mira", "2027-08-10")), [], "a manager has no list of HR's");
});

t("the manager is asked for a view, HR reads it and decides", async () => {
  const v = await as("mira", "2027-07-05");
  const wanted = await viewsWanted(v);
  assert.deepEqual(wanted.map((x) => x.name), ["Nia New"]);
  assert.deepEqual(await viewsWanted(await as("ceo", "2027-07-05")), [], "the manager, not the one above");
  await refused(giveView(await as("dev", "2027-07-05"), wanted[0].id, "CONFIRM", ""), /not found/);
  await refused(giveView(await as("ceo", "2027-07-05"), wanted[0].id, "CONFIRM", ""), /not found/); // their manager is asked, not whoever is above
  await refused(giveView(v, wanted[0].id, "MAYBE", ""), /Choose/);
  await refused(giveView(v, wanted[0].id, "EXTEND", " "), /Say why/);
  await giveView(v, wanted[0].id, "EXTEND", "Needs one more quarter");
  assert.deepEqual(await viewsWanted(v), []);
  const [p] = await probationsDue(await admin("2027-07-05"));
  assert.deepEqual([p.view, p.viewNote, p.viewBy], ["EXTEND", "Needs one more quarter", "mira"]);
});

t("extending needs a later date and a reason, asks the manager again, and keeps both dates in the log", async () => {
  const v = await admin("2027-07-06"), p = await row(ids.nia);
  await refused(extend(v, p.id, "2027-07-31", "Same"), /after/);
  await refused(extend(v, p.id, "2027-10-31", ""), /Say why/);
  await extend(v, p.id, "2027-10-31", "One more quarter");
  const now = await row(ids.nia);
  assert.deepEqual([now.endsOn, now.reason, now.view, now.decision], ["2027-10-31", "One more quarter", null, null]);
  const [log] = await prisma.auditLog.findMany({ where: { action: "employee.probation", entityId: ids.nia }, orderBy: { createdAt: "desc" }, take: 1 });
  assert.deepEqual(log.meta, { did: "extended", from: "2027-07-31", to: "2027-10-31", why: "One more quarter" });
  assert.equal((await viewsWanted(await as("mira", "2027-10-05"))).length, 1);
});

t("HR confirms once; nobody confirms themself; HR elsewhere finds nothing", async () => {
  const p = await row(ids.nia), v = await admin("2027-10-06");
  await refused(decide(await hrPune("2027-10-06"), p.id, "CONFIRMED", ""), /not found/);
  await refused(decide(await as("mira", "2027-10-06"), p.id, "CONFIRMED", ""), /not found/);
  await prisma.employee.update({ where: { id: ids.nia }, data: { userId: "admin" } });
  await refused(decide(await admin("2027-10-06"), p.id, "CONFIRMED", ""), /not found/);
  await prisma.employee.update({ where: { id: ids.nia }, data: { userId: null } });
  await decide(v, p.id, "CONFIRMED", "");
  assert.equal((await row(ids.nia)).decision, "CONFIRMED");
  await refused(decide(v, p.id, "CONFIRMED", ""), /already/);
  await refused(extend(v, p.id, "2027-12-31", "x"), /already/);
});

t("HR can set a date for someone who was here before", async () => {
  await refused(setProbation(await admin(), ids.old, "2027-01-01", "x"), /joined/);
  await setProbation(await admin(), ids.old, "2027-07-14", "Agreed in their letter");
  assert.equal((await row(ids.old)).endsOn, "2027-07-14");
  await refused(setProbation(await admin(), ids.old, "2027-08-14", "x"), /already/);
});

t("someone who comes back starts a probation of their own; the first stays", async () => {
  const { version } = await prisma.employee.findUniqueOrThrow({ where: { id: ids.gone } });
  await rehire(HR, ids.gone, version, { joinedOn: "2027-05-01", values: {} });
  await startProbations(NOW);
  assert.equal((await row(ids.gone)).endsOn, "2027-10-31");
});

t("a corrected joining date moves a probation nobody has touched; one with a view or a decision stays", async () => {
  const [a, b] = [await person("Kim Kept", { MANAGER: w.ids.mira }, "2027-05-10"), await person("Lou Later", { MANAGER: w.ids.mira }, "2027-05-10")];
  await startProbations(NOW);
  assert.equal((await row(b)).endsOn, "2027-11-09");
  await extend(await admin(), (await row(a)).id, "2027-12-31", "Away for a month");
  for (const [id, name] of [[a, "Kim Kept"], [b, "Lou Later"]]) await editDetails(HR, id, 1, { name, workEmail: null, joinedOn: "2027-04-10" });
  await startProbations(NOW);
  assert.deepEqual([(await row(a)).endsOn, (await row(b)).endsOn], ["2027-12-31", "2027-10-09"]);
});
