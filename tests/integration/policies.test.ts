// run-the-day tasks 3 and 4: writing, publishing, reading and accepting policies, and who has (FR-A1 to FR-A6, AC-A1 to AC-A3, BR-1).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/db";
import { checked } from "../../src/lib/offers/files";
import { makeLetter } from "../../src/lib/offers/pdf";
import { changeValues, saveItem } from "../../src/lib/people/changes";
import { deleteGroup, leaveByDepartment, saveGroup } from "../../src/lib/people/groups";
import { accept, discardDraft, openPolicyFile, policiesAbout, policiesFor, policyList, publish, readPolicy, retirePolicy, saveDetails, saveDraft, toAccept, type DraftInput } from "../../src/lib/policies/policies";
import { admin, as, HR, hrPune, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const PASSWORD = "test-only-pass-1";
let d: Awaited<ReturnType<typeof peopleDb>>, w: World, sales: string, conduct: string, selling: string;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await asHome(async () => {
    w = await leaveWorld(d);
    sales = await saveGroup(HR, null, { name: "Sales people", rules: { DEPARTMENT: ["sales"] } });
  });
  await d.query(`UPDATE "User" SET "passwordHash" = '${bcrypt.hashSync(PASSWORD, 4)}'`);
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const draft = (body: string, more: Partial<DraftInput> = {}): DraftInput => ({ body, startsOn: NOW, mustAccept: true, days: 14, again: true, reviewOn: null, ...more });
const version = async (policyId: string, number: number) => prisma.policyVersion.findUniqueOrThrow({ where: { policyId_number: { policyId, number } } });
/** Writes a policy, or its next version, and publishes it. */
const out = async (id: string | null, details: { name: string; groupId: string | null }, x: DraftInput) => {
  const policy = await saveDraft(await admin(), id, id ? null : details, x);
  const v = await prisma.policyVersion.findFirstOrThrow({ where: { policyId: policy, publishedAt: null } });
  return { policy, ...(await publish(await admin(), v.id, v.updatedAt.toISOString())) };
};
const mine = async (who: string, today = NOW) => (await policiesFor(await as(who, today))).map((p) => [p.name, p.state, p.due]);

t("a policy is a draft until it is published, and says how many it reaches", async () => {
  conduct = await saveDraft(await admin(), null, { name: "Code of conduct", groupId: null }, draft("# Be kind\r\n\r\nTo everyone, elephants too."));
  assert.deepEqual(await mine("dev"), []);
  assert.equal(await readPolicy(await as("dev"), conduct), null);
  const v = await version(conduct, 1);
  await saveDraft(await admin(), conduct, null, draft("# Be kind\n\nTo everyone, elephants too."));
  await refused(publish(await admin(), v.id, v.updatedAt.toISOString()), /changed since you opened it/);
  const { reaches } = await publish(await admin(), v.id, (await version(conduct, 1)).updatedAt.toISOString());
  assert.equal(reaches, await prisma.employee.count());
  assert.deepEqual(await mine("dev"), [["Code of conduct", "waiting", "2027-06-15"]]);
  await refused(publish(await admin(), v.id, v.updatedAt.toISOString()), /Reload/);
  await refused(saveDraft(await admin(), null, { name: "Code of Conduct", groupId: null }, draft("x")), /already a policy/);
});

t("only whoever looks after everyone writes, publishes or retires", async () => {
  for (const v of [await hrPune(), await as("mira"), await as("dev")]) {
    await refused(saveDraft(v, null, { name: "Mine", groupId: null }, draft("x")), /not found/);
    await refused(saveDraft(v, conduct, null, draft("x")), /not found/);
    await refused(publish(v, (await version(conduct, 1)).id, ""), /not found/);
    await refused(saveDetails(v, conduct, { name: "Mine", groupId: null }), /not found/);
    await refused(retirePolicy(v, conduct, true), /not found/);
    await refused(discardDraft(v, conduct), /not found/);
  }
});

t("what can't be right is refused", async () => {
  const bad = (x: Partial<DraftInput>, why: RegExp) => admin().then((v) => refused(saveDraft(v, null, { name: "Bad", groupId: null }, draft("x", x)), why));
  await bad({ body: "  " }, /Write the policy/);
  await bad({ days: 0 }, /1 to 365/);
  await bad({ startsOn: "2027-02-30" }, /real date/);
  await bad({ startsOn: "2027-05-31" }, /today or later/);
  await bad({ reviewOn: "2027-05-01" }, /after it starts/);
  await refused(saveDraft(await admin(), null, { name: "Bad", groupId: "nope" }, draft("x")), /group from the list/);
  assert.equal(await prisma.companyPolicy.count({ where: { name: "Bad" } }), 0);
});

t("accepting takes the person's own password, for the version they read, once (AC-A2)", async () => {
  const { id, sha256 } = await version(conduct, 1);
  await refused(accept(await as("dev"), id, "wrong"), /password is incorrect/);
  assert.equal(await toAccept(await as("dev")), 1);
  await accept(await as("dev"), id, PASSWORD);
  await accept(await as("dev"), id, PASSWORD); // pressed twice
  const [a, ...more] = await prisma.policyAcceptance.findMany({ where: { versionId: id } });
  assert.deepEqual([more.length, a.employeeId, a.sha256, a.way, a.recordedById], [0, w.ids.dev, sha256, "SIGNED_IN", null]);
  assert.deepEqual([await toAccept(await as("dev")), await mine("dev")], [0, [["Code of conduct", "accepted", null]]]);
  assert.equal(await prisma.auditLog.count({ where: { action: "policy.accept", entityId: conduct } }), 1);
  await refused(accept(await admin(), id, PASSWORD), /not found/);
});

t("a newer version is shown instead of the one someone was reading, and what they accepted stays readable (AC-A1)", async () => {
  const old = await version(conduct, 1);
  await out(conduct, { name: "", groupId: null }, draft("# Be kinder", { days: 7 }));
  await refused(accept(await as("bala"), old.id, PASSWORD), /newer version/);
  assert.deepEqual(await mine("dev"), [["Code of conduct", "waiting", "2027-06-08"]]);
  assert.equal((await readPolicy(await as("dev"), conduct))!.body, "# Be kinder");
  assert.equal((await readPolicy(await as("dev"), conduct, old.id))!.body, "# Be kind\n\nTo everyone, elephants too.");
  assert.equal(await readPolicy(await as("bala"), conduct, old.id), null, "Bala never accepted the old one");
  await accept(await as("dev"), (await version(conduct, 2)).id, PASSWORD);
  // A small change later: the yes to version 2 still counts, and a version that starts later isn't there yet.
  await out(conduct, { name: "", groupId: null }, draft("# Be kinder!", { again: false }));
  assert.deepEqual(await mine("dev"), [["Code of conduct", "accepted", null]]);
  await out(conduct, { name: "", groupId: null }, draft("# Be kindest", { startsOn: "2027-07-01" }));
  assert.equal((await readPolicy(await as("dev"), conduct))!.body, "# Be kinder!");
  await refused(accept(await as("dev"), (await version(conduct, 4)).id, PASSWORD), /not found/);
});

t("who comes into the group today has the days from today, once; who leaves it isn't chased, and keeps what they accepted (AC-A3)", async () => {
  selling = (await out(null, { name: "Selling fairly", groupId: sales }, draft("Never promise what we can't do."))).policy;
  assert.deepEqual((await mine("chitra")).at(-1), ["Selling fairly", "waiting", "2027-06-15"]);
  assert.equal((await mine("dev")).length, 1);
  const move = async (who: string, to: string, on: string) => changeValues({ id: "admin", today: on }, who, (await prisma.employee.findUniqueOrThrow({ where: { id: who } })).version, { startsOn: on, reason: "Moved", values: { DEPARTMENT: to } });
  await move(w.ids.dev, "sales", "2027-08-02");
  assert.deepEqual((await mine("dev", "2027-08-02")).at(-1), ["Selling fairly", "waiting", "2027-08-16"]);
  assert.deepEqual((await mine("dev", "2027-08-17")).at(-1), ["Selling fairly", "late", "2027-08-16"]);
  await accept(await as("dev", "2027-08-03"), (await version(selling, 1)).id, PASSWORD);
  await move(w.ids.dev, "risk", "2027-09-01");
  assert.deepEqual((await mine("dev", "2027-09-01")).at(-1), ["Selling fairly", "none", null]);
  assert.equal((await readPolicy(await as("dev", "2027-09-01"), selling))!.body, "Never promise what we can't do.");
  assert.equal(await toAccept(await as("dev", "2027-09-01")), 1, "only the code of conduct");
  await refused(accept(await as("bala"), (await version(selling, 1)).id, PASSWORD), /not found/);
});

t("a wider group gives the new people their days from that day, and nobody else (FR-A5)", async () => {
  const last = async (who: string, day: string) => (await mine(who, day)).find(([n]) => n === "Selling fairly")?.slice(1);
  await changeValues({ id: "admin", today: "2027-07-01" }, w.ids.bala, (await prisma.employee.findUniqueOrThrow({ where: { id: w.ids.bala } })).version, { startsOn: "2027-07-01", reason: "Moved", values: { DEPARTMENT: "risk" } });
  assert.deepEqual(await last("chitra", "2027-10-01"), ["late", "2027-06-15"]);
  await saveGroup({ id: "admin", today: "2027-10-01" }, sales, { name: "Sales people", rules: { DEPARTMENT: ["sales", "risk"] } });
  assert.deepEqual(await last("bala", "2027-10-01"), ["waiting", "2027-10-15"]);
  assert.deepEqual(await last("chitra", "2027-10-01"), ["late", "2027-06-15"], "already in it: a wider group gives no new days");
  await saveGroup({ id: "admin", today: "2027-10-20" }, sales, { name: "Sales and risk", rules: { DEPARTMENT: ["risk", "sales"] } });
  assert.deepEqual(await last("bala", "2027-10-20"), ["late", "2027-10-15"], "a new name moves nobody");
  await saveDetails(await admin("2027-11-01"), selling, { name: "Selling fairly", groupId: null });
  assert.deepEqual([await last("chitra", "2027-11-01"), await last("bala", "2027-11-01")], [["late", "2027-06-15"], ["late", "2027-10-15"]], "everyone holds them still");
  await refused(deleteGroup(HR, sales), /was for this group before/);
  await saveDetails(await admin("2027-11-01"), selling, { name: "Selling fairly", groupId: sales });
  await retirePolicy(await admin("2027-11-02"), selling, true);
  await retirePolicy(await admin("2027-11-05"), selling, false);
  assert.deepEqual(await last("chitra", "2027-11-05"), ["waiting", "2027-11-19"], "brought back: the days start again");
  await prisma.companyPolicy.update({ where: { id: selling }, data: { past: [] } });
  await prisma.peopleGroup.update({ where: { id: sales }, data: { past: [] } });
});

t("a department that moves into the group brings its people in from that day, not from when they joined (FR-A5)", async () => {
  const top = await saveItem(HR, { kind: "DEPARTMENT" }, { name: "Field", code: null, parentId: null });
  const group = await saveGroup(HR, null, { name: "Field people", rules: { DEPARTMENT: [top] } });
  const { policy } = await out(null, { name: "Zones", groupId: group }, draft("Know your zone."));
  assert.equal((await mine("bala", "2027-10-01")).some(([n]) => n === "Zones"), false);
  assert.equal(await leaveByDepartment(), true, "so only who looks after everyone moves one");
  const risk = await prisma.orgItem.findUniqueOrThrow({ where: { id: "risk" } });
  await saveItem({ id: "admin", today: "2027-10-01" }, { id: "risk" }, { name: risk.name, code: risk.code, parentId: top });
  assert.deepEqual((await mine("bala", "2027-10-01")).at(-1), ["Zones", "waiting", "2027-10-15"]);
  await saveItem({ id: "admin", today: "2027-10-01" }, { id: "risk" }, { name: risk.name, code: risk.code, parentId: risk.parentId });
  await prisma.orgItem.update({ where: { id: "risk" }, data: { past: [] } });
  await retirePolicy(await admin(), policy, true);
});

t("leave stops the days", async () => {
  await d.query(`INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "ruleId", "fromDay", "toDay", state, "createdById", "answeredById", "answeredAt") SELECT 'long', '${w.ids.bala}', "typeId", id, '2027-06-03', '2027-09-02', 'APPROVED', 'admin', 'admin', now() FROM "LeaveRule" LIMIT 1`);
  assert.deepEqual((await mine("bala", "2027-09-03"))[0], ["Code of conduct", "waiting", "2027-09-16"]);
});

t("a PDF is sealed, found by its words, and opened only by those it is for", async () => {
  const pdf = checked(await makeLetter("Acme India", "Travel by train where you can. Zeppelins are out."), "pdf", "Travel.pdf");
  const id = await saveDraft(await admin(), null, { name: "Travel", groupId: null }, { ...draft(""), file: pdf });
  const v = await version(id, 1);
  assert.match(v.body, /Zeppelins/);
  assert.ok(!Buffer.from(v.data!).includes("%PDF"), "sealed");
  assert.equal(await openPolicyFile(await as("dev"), v.id), null, "a draft");
  assert.ok(await openPolicyFile(await admin(), v.id));
  // Changing a detail of a draft keeps its file.
  await saveDraft(await admin(), id, null, { ...draft("", { days: 3 }), file: "keep" });
  const now = await version(id, 1);
  assert.deepEqual([now.days, now.sha256], [3, pdf.sha256]);
  await publish(await admin(), v.id, now.updatedAt.toISOString());
  const f = (await openPolicyFile(await as("dev"), v.id))!;
  assert.deepEqual([f.name, Buffer.from(f.bytes).equals(Buffer.from(pdf.bytes))], ["Travel.pdf", true]);
  const found = async (words: string) => (await policiesFor(await as("dev"), words)).map((p) => p.name);
  assert.deepEqual([await found("zeppelins train"), await found("kinder"), await found("TRAV"), await found("zeppelins kinder"), await found("100%")], [["Travel"], ["Code of conduct"], ["Travel"], [], []]);
  assert.deepEqual(await policiesFor(await as("bala"), "promise"), [], "words of a policy that isn't theirs find nothing");
  // Before asking a desk (FR-C2): any of the words will do, most of them first; small words don't count.
  const about = async (who: string, subject: string) => (await policiesAbout(await as(who), subject)).map((p) => p.name);
  assert.deepEqual(await about("dev", "Can I be kinder about the zeppelins and the train?"), ["Travel", "Code of conduct"]);
  assert.deepEqual([await about("dev", "how do I"), await about("dev", ""), await about("dev", "platypus"), await about("bala", "promise")], [[], [], [], []]);
});

t("a long PDF is found by a word on its last page (FR-A3)", async () => {
  const pdf = checked(await makeLetter("Acme India", `${"Nothing to see on this line.\n\n".repeat(1500)}Platypus.`), "pdf", "Handbook.pdf");
  const id = await saveDraft(await admin(), null, { name: "Handbook", groupId: null }, { ...draft(""), file: pdf });
  assert.match((await version(id, 1)).body, /Platypus/);
  await discardDraft(await admin(), id);
});

t("a PDF without words is taken, and HR is told it is found by its name only", async () => {
  const { PDFDocument } = await import("@cantoo/pdf-lib");
  const doc = await PDFDocument.create();
  doc.addPage();
  const id = await saveDraft(await admin(), null, { name: "Scanned", groupId: null }, { ...draft(""), file: checked(await doc.save(), "pdf", "Scan.pdf") });
  assert.equal((await version(id, 1)).body, "");
  await discardDraft(await admin(), id);
  assert.equal(await prisma.companyPolicy.count({ where: { id } }), 0, "a policy that was never published goes with its draft");
});

t("retiring ends the asking and keeps what was accepted; a group in use stays", async () => {
  await retirePolicy(await admin(), conduct, true);
  assert.deepEqual((await mine("bala")).map(([n]) => n), ["Travel"]);
  assert.deepEqual((await mine("dev")).map(([n, s]) => [n, s]), [["Code of conduct", "none"], ["Selling fairly", "none"], ["Travel", "waiting"]], "they still find what they accepted");
  await refused(accept(await as("bala"), (await version(conduct, 3)).id, PASSWORD), /not found/);
  await retirePolicy(await admin(), conduct, false);
  assert.equal((await mine("bala")).length, 2);
  await refused(deleteGroup(HR, sales), /the policy Selling fairly/);
});

t("someone who comes back accepts again", async () => {
  const id = await person("Returner");
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "loginId") VALUES ('u-returner', 'Returner', 'EMPLOYEE', '${bcrypt.hashSync(PASSWORD, 4)}', 'u-returner')`);
  await d.query(`UPDATE "Employee" SET "userId" = 'u-returner' WHERE id = '${id}'`);
  await accept(await as("returner"), (await version(conduct, 3)).id, PASSWORD);
  assert.equal((await mine("returner"))[0][1], "accepted");
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2027-06-10' WHERE "employeeId" = '${id}'`);
  await d.query(`INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn") VALUES ('again', '${id}', '2027-08-01')`);
  assert.deepEqual((await mine("returner", "2027-08-01"))[0], ["Code of conduct", "waiting", "2027-08-15"]);
});

t("HR's list: drafts for those who write them, what is published for every HR, nothing for others", async () => {
  const drafted = await saveDraft(await admin(), null, { name: "Zebra crossing", groupId: sales }, draft("Look both ways."));
  const [row] = await policyList(await admin(), drafted);
  assert.deepEqual([row.name, row.group?.name, row.now, row.draft?.number], ["Zebra crossing", "Sales and risk", null, 1]);
  const pune = await policyList(await hrPune());
  assert.ok(pune.length > 0 && pune.every((p) => p.draft === null && p.versions.length > 0 && p.now));
  assert.ok(!pune.some((p) => p.id === drafted));
  assert.deepEqual(await policyList(await hrPune(), drafted), []);
  for (const v of [await as("mira"), await as("dev")]) assert.deepEqual(await policyList(v), []);
  await saveDraft(await admin(), conduct, null, draft("Next year's text.", { startsOn: "2027-12-01" }));
  const next = (await policyList(await admin(), conduct))[0];
  assert.equal(next.draft?.number, Math.max(...next.versions.map((x) => x.number)) + 1, "the draft is apart from what is published");
  assert.ok(!JSON.stringify(next).includes("Next year"), "a list never carries the texts");
});

t("two versions that both start later: the page names the first that will count", async () => {
  const { policy } = await out(null, { name: "Later", groupId: null }, draft("One.", { startsOn: "2027-12-01" }));
  await out(policy, { name: "Later", groupId: null }, draft("Two.", { startsOn: "2027-09-01" }));
  assert.equal((await policyList(await admin(), policy))[0].now!.number, 2);
  await retirePolicy(await admin(), policy, true);
});
