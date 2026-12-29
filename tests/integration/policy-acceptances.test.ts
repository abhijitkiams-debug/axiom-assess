// run-the-day task 4: who has accepted, who is late, paper copies and the download (FR-A6, D3, D4, BR-1, BR-5).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/db";
import { checked } from "../../src/lib/offers/files";
import { makeLetter } from "../../src/lib/offers/pdf";
import { saveGroup } from "../../src/lib/people/groups";
import { accept, acceptances, everyYes, openPaper, policiesBook, policiesFor, publish, recordPaper, retirePolicy, saveDraft } from "../../src/lib/policies/policies";
import { readBook } from "../helpers/books";
import { admin, as, HR, hrPune, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const PASSWORD = "test-only-pass-1", LATER = "2027-06-20";
let d: Awaited<ReturnType<typeof peopleDb>>, w: World, conduct: string, first: string;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await asHome(async () => {
    w = await leaveWorld(d);
    await person("Nosignin");
    conduct = await out("Code of conduct");
    first = (await prisma.policyVersion.findFirstOrThrow({ where: { policyId: conduct } })).id;
    await out("Notes to read", { mustAccept: false });
  });
  await d.query(`UPDATE "User" SET "passwordHash" = '${bcrypt.hashSync(PASSWORD, 4)}'`);
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const out = async (name: string, more = {}) => {
  const id = await saveDraft(await admin(), null, { name, groupId: null }, { body: "Be kind.", startsOn: NOW, mustAccept: true, days: 14, again: true, reviewOn: null, ...more });
  const v = await prisma.policyVersion.findFirstOrThrow({ where: { policyId: id } });
  await publish(await admin(), v.id, v.updatedAt.toISOString());
  return id;
};
const scan = async () => checked(await makeLetter("Acme India", "Signed on paper."), "pdf", "Signed.pdf");
const names = (rows: { name: string }[]) => rows.map((r) => r.name).sort();

t("each viewer sees their own people, and only policies that must be accepted", async () => {
  const all = await acceptances(await admin());
  assert.deepEqual([...new Set(all.map((r) => r.policy))], ["Code of conduct"]);
  assert.equal(all.length, await prisma.employee.count());
  assert.deepEqual(names(await acceptances(await hrPune())), ["Pune"]);
  assert.deepEqual(names(await acceptances(await as("mira"))), ["Bala", "Chitra", "Dev"], "their reports, not themself");
  assert.deepEqual(await acceptances(await as("dev")), []);
  assert.deepEqual(await acceptances(await admin(), "nope"), []);
  assert.deepEqual(all.filter((r) => !r.signIn).map((r) => r.name).includes("Nosignin"), true);
});

t("accepted, waiting, late and joined since", async () => {
  await accept(await as("dev"), first, PASSWORD);
  await d.query(`UPDATE "EmploymentPeriod" SET "joinedOn" = '2027-06-10' WHERE "employeeId" = '${w.ids.chitra}'`);
  const rows = await acceptances(await as("mira", LATER));
  assert.deepEqual(rows.map((r) => [r.name, r.state, r.due, r.on, r.joinedSince]).sort(), [
    ["Bala", "late", "2027-06-15", null, false], ["Chitra", "waiting", "2027-06-24", null, true], ["Dev", "accepted", null, NOW, false],
  ]);
});

t("HR records a signed paper copy, sealed, for someone they look after and never for themself (D4, BR-1)", async () => {
  const file = await scan();
  await refused(recordPaper(await hrPune(), w.ids.bala, first, NOW, file), /not found/);
  await refused(recordPaper(await as("mira"), w.ids.bala, first, NOW, file), /not found/);
  await d.query(`UPDATE "Employee" SET "workEmail" = 'asha@example.test' WHERE id = '${w.ids.ceo}'`);
  await refused(recordPaper(await admin(), w.ids.ceo, first, NOW, file), /not found/);
  await refused(recordPaper(await admin(), w.ids.bala, first, "2027-06-02", file), /today or earlier/);
  await refused(recordPaper(await admin(), w.ids.bala, first, "2027-05-31", file), /before/);
  await refused(recordPaper(await admin(), w.ids.dev, first, NOW, file), /already/);
  await recordPaper(await admin(LATER), w.ids.bala, first, "2027-06-14", file);
  const [r] = (await acceptances(await as("mira", LATER))).filter((x) => x.name === "Bala");
  assert.deepEqual([r.state, r.on, r.way], ["accepted", "2027-06-14", "PAPER"]);
  const a = await prisma.policyAcceptance.findUniqueOrThrow({ where: { id: r.acceptanceId! } });
  assert.ok(!Buffer.from(a.data!).includes("%PDF"), "sealed");
  assert.equal((await policiesFor(await as("bala", LATER)))[0].state, "accepted");
  for (const v of [await admin(), await as("bala")]) assert.deepEqual(Buffer.from((await openPaper(v, a.id))!.bytes), Buffer.from(file.bytes));
  for (const v of [await as("mira"), await hrPune(), await as("dev")]) assert.equal(await openPaper(v, a.id), null);
  assert.equal(await prisma.auditLog.count({ where: { action: "policy.paper" } }), 1);
});

t("paper is for the version people read now", async () => {
  await saveDraft(await admin(), conduct, null, { body: "Be kinder.", startsOn: NOW, mustAccept: true, days: 14, again: true, reviewOn: null });
  const v = await prisma.policyVersion.findFirstOrThrow({ where: { policyId: conduct, number: 2 } });
  await publish(await admin(), v.id, v.updatedAt.toISOString());
  await refused(recordPaper(await admin(), w.ids.pune, first, NOW, await scan()), /newer version/);
  const group = await saveGroup(HR, null, { name: "Selling", rules: { DEPARTMENT: ["sales"] } });
  await prisma.companyPolicy.update({ where: { id: conduct }, data: { groupId: group } });
  await refused(recordPaper(await admin(), w.ids.pune, v.id, NOW, await scan()), /isn't theirs/);
  await prisma.companyPolicy.update({ where: { id: conduct }, data: { groupId: null } });
});

t("the download holds the rows the page shows, for the viewer's people, and is logged", async () => {
  const v = await hrPune(LATER), rows = await acceptances(v), { Policies: sheet } = await readBook(await policiesBook(v));
  assert.ok(rows.length > 0);
  assert.equal(sheet.length, rows.length + 1, "and its headings");
  assert.ok(JSON.stringify(sheet).includes("Pune"));
  assert.ok(!JSON.stringify(sheet).includes("Bala"));
  assert.equal(await prisma.auditLog.count({ where: { action: "policy.export" } }), 1);
});

t("a yes names the version it was for, and stays provable after a new version, retirement and leaving (FR-A6, BR-5)", async () => {
  const v = () => admin(LATER), again = async (more: object) => {
    await saveDraft(await admin(), conduct, null, { body: `Be kind ${JSON.stringify(more)}`, startsOn: NOW, mustAccept: true, days: 14, again: true, reviewOn: null, ...more });
    const x = await prisma.policyVersion.findFirstOrThrow({ where: { policyId: conduct, publishedAt: null } });
    await publish(await admin(), x.id, x.updatedAt.toISOString());
    return x;
  };
  const third = await again({}), dev = async () => (await acceptances(await v(), conduct)).find((r) => r.name === "Dev")!;
  await accept(await as("dev"), third.id, PASSWORD);
  await again({ again: false });
  assert.deepEqual([(await dev()).version, (await dev()).yesTo, (await dev()).state], [4, 3, "accepted"]);
  const { Policies: sheet } = await readBook(await policiesBook(await v(), conduct));
  assert.deepEqual([sheet[0].includes("Version accepted"), sheet.find((r) => r.includes("Dev"))![sheet[0].indexOf("Version accepted")]], [true, "3"]);
  const proof = async () => (await everyYes(await v(), conduct)).map((r) => [r.name, r.version, r.on, r.way, r.left]);
  assert.deepEqual(await proof(), [["Bala", 1, "2027-06-14", "PAPER", false], ["Dev", 1, NOW, "SIGNED_IN", false], ["Dev", 3, NOW, "SIGNED_IN", false]]);
  await retirePolicy(await admin(), conduct, true);
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2027-06-10' WHERE "employeeId" = '${w.ids.dev}'`);
  assert.deepEqual((await proof()).slice(1), [["Dev", 1, NOW, "SIGNED_IN", true], ["Dev", 3, NOW, "SIGNED_IN", true]]);
  const book = await readBook(await policiesBook(await v(), conduct));
  assert.equal(book["Every acceptance"].length, 4);
  for (const other of [await hrPune(LATER), await as("mira", LATER), await as("dev")]) assert.deepEqual(await everyYes(other, conduct), [], "only HR who look after them");
});

t("HR for some places sees a report who works elsewhere, without the paper copy they may not touch (BR-2)", async () => {
  await retirePolicy(await admin(), conduct, false);
  const v = await hrPune(LATER), rows = await acceptances({ ...v, reports: [w.ids.chitra] }, conduct);
  assert.deepEqual(rows.map((r) => [r.name, r.manage]), [["Chitra", false], ["Pune", true]]);
});
