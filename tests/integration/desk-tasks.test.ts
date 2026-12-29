// run-the-day task 12: what a leaver still has, letters that wait for it, and tasks for a desk. FR-B8, FR-B9, AC-B3, D7.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { addItem, listItems, record, type StepInput } from "../../src/lib/desks/assets";
import { putMember, saveDesk, saveKind } from "../../src/lib/desks/desks";
import type { Step } from "../../src/lib/desks/line";
import { cancelExit, confirmExit, exitFor, listExits, myExit, myExitTasks, openExit, saveExitTask, tickExitTask } from "../../src/lib/exit/exits";
import { releaseLetters } from "../../src/lib/exit/letters";
import { joiningOf, myTasks, tickTask } from "../../src/lib/offers/joining";
import { admin, as, leaveWorld, type World } from "../helpers/leave";
import { asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const NOW = "2027-06-01";
let d: Awaited<ReturnType<typeof peopleDb>>, w: World, it: string, office: string, laptop: string, card: string, x: string;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  w = await asHome(() => leaveWorld(d));
  await asHome(async () => {
    const v = await admin();
    it = await saveDesk(v, null, { name: "IT", locationId: null, lettersWait: true });
    office = await saveDesk(v, null, { name: "Admin", locationId: null, lettersWait: false });
    [laptop, card] = [await saveKind(v, null, { deskId: it, name: "Laptop", details: [] }), await saveKind(v, null, { deskId: office, name: "Card", details: [] })];
    await putMember(v, it, w.ids.bala, true);
    await putMember(v, it, w.ids.chitra, false);
  });
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const step = async (id: string, s: Step, more: Partial<StepInput> = {}, v = admin()) => {
  const last = await prisma.assetEntry.findFirstOrThrow({ where: { assetId: id }, orderBy: { seq: "desc" } });
  await record(await v, id, last.seq, s, { on: NOW, ...more });
};
const give = async (tag: string, kindId: string, holderId: string) => { const id = await addItem(await admin(), { kindId, tag, details: {}, locationId: null, on: "2027-01-01" }); await step(id, "GIVEN", { holderId }); return id; };
const version = async (id: string) => (await prisma.employee.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;
const lines = async () => (await exitFor(await admin(), x))!.items.map((l) => [l.name, l.left.length, l.lettersWait]);
let lap1: string, lap2: string, lost: string;

t("everything a leaver has is on their exit, one line for each desk, once the last day is confirmed", async () => {
  lap1 = await give("LAP-1", laptop, w.ids.dev);
  await give("CARD-1", card, w.ids.dev);
  x = await openExit(await admin(), w.ids.dev, { kind: "DISMISSED", note: "" });
  assert.deepEqual(await lines(), []);
  assert.equal((await listItems(await as("bala"), { q: "", show: "leaving", page: 1 })).total, 0, "what HR prepares is HR's");
  await confirmExit(await admin(), x, { noticeFrom: null, lastDay: "2027-06-30", why: "Agreed", version: await version(w.ids.dev) });
  assert.deepEqual(await lines(), [["Return 1 item to Admin", 1, false], ["Return 1 item to IT", 1, true]]);
  const desk = await listItems(await as("bala"), { q: "", show: "leaving", page: 1 });
  assert.deepEqual([desk.total, desk.rows[0].holder!.lastDay, JSON.stringify(desk).includes("Dismissed")], [1, "2027-06-30", false]);
  assert.deepEqual((await myExit(await as("dev")))!.items.map((l) => l.name), ["Return 1 item to Admin", "Return 1 item to IT"]);
});

t("an item given after it began is there too (AC-B3)", async () => {
  lap2 = await give("LAP-2", laptop, w.ids.dev);
  lost = await give("LAP-3", laptop, w.ids.dev);
  await step(lost, "LOST", { note: "On the train" }, as("dev"));
  assert.deepEqual(await lines(), [["Return 1 item to Admin", 1, false], ["Return 3 items to IT", 3, true]]);
});

t("letters wait for a desk that says so, or go out with a reason; wages and the last day don't (D7)", async () => {
  await prisma.employeeFile.create({ data: { employeeId: w.ids.dev, exitId: x, purpose: "LEAVING", name: "Relieving.pdf", type: "pdf", size: 1, sha256: "x", data: Buffer.from("x"), createdById: "admin" } });
  await prisma.exitTask.updateMany({ where: { exitId: x }, data: { doneAt: new Date(), doneById: "admin" } }); // only the items are left open
  await refused(releaseLetters(await admin(), x, ""), /Still open: Return 3 items to IT/);
  const e = (await exitFor(await admin(), x))!;
  assert.ok(e.wagesDue);
  assert.deepEqual(e.waitsFor, ["Return 3 items to IT"]);
  const row = async (on?: string) => { const { rows } = await listExits(await admin(on), { q: "Dev", show: on ? "left" : "open", page: 1 }); return [rows[0].tasks, rows[0].late]; };
  assert.deepEqual([await row(), await row("2027-07-05")], [[2, 0], [2, 2]], "the list counts what a desk still waits for");
});

t("items come back after they left, a lost one stays until the desk settles it, and then the line is done", async () => {
  const later = () => admin("2027-07-05"), on = "2027-07-05";
  await step(lap1, "RETURNED", { condition: "GOOD", on }, later());
  await step(lap2, "RETURNED", { condition: "BROKEN", on }, later());
  assert.deepEqual((await lines())[1], ["Return 1 item to IT", 1, true]);
  await step(lost, "RETIRED", { on }, later());
  assert.deepEqual((await lines())[1], ["Return items to IT", 0, true]);
  await releaseLetters(await later(), x, "");
});

t("a last day entered late doesn't hide what they got after it, and a later job's things are not on the old exit", async () => {
  const kiran = await person("Kiran");
  await give("LAP-8", laptop, kiran); // on 2027-06-01
  const y = await openExit(await admin(), kiran, { kind: "DISMISSED", note: "" });
  await confirmExit(await admin(), y, { noticeFrom: null, lastDay: "2027-05-28", why: "Agreed", version: await version(kiran) });
  const left = async () => (await exitFor(await admin("2027-07-05"), y))!.items.map((l) => l.left.length);
  assert.deepEqual(await left(), [1]);
  await prisma.employmentPeriod.create({ data: { employeeId: kiran, joinedOn: new Date("2027-06-01") } });
  assert.deepEqual(await left(), []);
});

t("a cancelled exit asks for nothing", async () => {
  await give("LAP-9", laptop, w.ids.pune);
  const y = await openExit(await admin(), w.ids.pune, { kind: "CONTRACT_END", note: "" });
  await confirmExit(await admin(), y, { noticeFrom: null, lastDay: "2027-06-30", why: "Agreed", version: await version(w.ids.pune) });
  assert.equal((await exitFor(await admin(), y))!.items.length, 1);
  await cancelExit(await admin(), y, "They stay");
  assert.deepEqual((await exitFor(await admin(), y))!.items, []);
  assert.equal((await listItems(await as("bala"), { q: "LAP-9", show: "leaving", page: 1 })).total, 0);
});

t("an exit task for a desk goes to everyone on it, and any of them ticks it", async () => {
  await saveExitTask(await admin(), x, null, { name: "Close the mailbox", owner: "DESK", ownerId: null, deskId: it, days: 0, needed: false });
  const mine = async (who: string) => (await myExitTasks(await as(who))).filter((k) => k.task === "Close the mailbox");
  assert.deepEqual([(await mine("bala")).length, (await mine("chitra")).length, (await mine("pune")).length], [1, 1, 0]);
  const [k] = await mine("chitra");
  await refused(tickExitTask(await as("pune"), k.id, true), /not found/);
  await tickExitTask(await as("chitra"), k.id, true);
  assert.equal((await mine("bala"))[0].done, true);
  assert.equal((await exitFor(await admin(), x))!.tasks.find((r) => r.id === k.id)!.ownerName, "IT");
});

t("a joining task for a desk says what to have ready, and any member ticks it (FR-B9)", async () => {
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('nila', 'Nila', 'CANDIDATE', 'x', 'nila@example.test')`);
  await d.query(`INSERT INTO "Offer"(id, "candidateId", state) VALUES ('of', 'nila', 'ACCEPTED')`);
  await d.query(`INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "joinOn", "editorIds") VALUES ('ov', 'of', 1, 'Nila', 'Analyst', 'acme', 'blr', '2027-06-14', '{}')`);
  await d.query(`INSERT INTO "Joining"(id, "offerId", "joinOn", documents) VALUES ('jo', 'of', '2027-06-14', '[]')`);
  await d.query(`INSERT INTO "JoiningTask"(id, "joiningId", name, owner, "deskId", "kindId", days) VALUES ('jt', 'jo', 'Get it ready', 'DESK', '${it}', '${laptop}', -2)`);
  const [k] = await myTasks(await as("chitra"));
  assert.deepEqual([k.task, k.kind, k.name, k.location, k.due], ["Get it ready", "Laptop", "Nila", "Bengaluru", "2027-06-12"]);
  assert.equal((await myTasks(await as("pune"))).length, 0);
  assert.equal((await myTasks({ ...(await as("chitra")), employed: false })).length, 0, "only while they work here");
  await tickTask(await as("bala"), "jt", true);
  assert.equal((await myTasks(await as("chitra")))[0].done, true);
  assert.equal((await joiningOf({ id: "of" }))!.tasks[0].ownerName, "IT: Laptop");
});
