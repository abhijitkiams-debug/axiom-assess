// run-the-day tasks 9 and 10: items and what happens to them. FR-B3, FR-B5 to FR-B7, FR-B10, AC-B1, AC-B2, AC-B4, BR-1.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { addItem, assetsBook, editItem, hadBy, heldBy, itemFor, listItems, record, type StepInput } from "../../src/lib/desks/assets";
import { putMember, saveDesk, saveKind } from "../../src/lib/desks/desks";
import type { Step } from "../../src/lib/desks/line";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { setLeaving } from "../../src/lib/people/changes";
import { addDays, toDay } from "../../src/lib/people/fields";
import { readBook } from "../helpers/books";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { exportPeople } from "../../src/lib/people/export";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
let it: string, office: string, laptop: string, card: string, serial: string;
let asha: string, ravi: string, meera: string, dev: string;
let admin: Viewer, vAsha: Viewer, vRavi: Viewer, vMeera: Viewer, vDev: Viewer;
const view = (id: string, role = "EMPLOYEE", on = TODAY) => asHome(() => viewerFor({ id, role: role as "EMPLOYEE", email: null }, on));
let n = 0;
const item = (tag = `LAP-${++n}`, on = "2026-01-01") => asHome(() => addItem(admin, { kindId: laptop, tag, details: { [serial]: `SN-${tag}` }, locationId: "blr", on }));
const seqOf = async (id: string) => Number((await d.query<{ s: number }>(`SELECT max(seq) AS s FROM "AssetEntry" WHERE "assetId" = '${id}'`))[0].s);
const step = async (v: Viewer, id: string, s: Step, x: Partial<StepInput> = {}, seq?: number) => { const at = seq ?? (await seqOf(id)); return asHome(() => record(v, id, at, s, { on: TODAY, ...x })); };
const state = async (id: string) => (await asHome(() => itemFor(admin, id)))!.state;

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  [asha, ravi, meera, dev] = [await person("Asha"), await person("Ravi"), await person("Meera"), await person("Dev")];
  for (const [u, e] of [["asha", asha], ["ravi", ravi], ["meera", meera], ["dev", dev]]) {
    await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('${u}', '${u}', 'EMPLOYEE', 'x')`);
    await d.query(`UPDATE "Employee" SET "userId" = '${u}' WHERE id = '${e}'`);
  }
  admin = await view("admin", "SUPER_ADMIN");
  await asHome(async () => {
    it = await saveDesk(admin, null, { name: "IT", locationId: "blr", lettersWait: true });
    office = await saveDesk(admin, null, { name: "Admin", locationId: null, lettersWait: false });
    laptop = await saveKind(admin, null, { deskId: it, name: "Laptop", details: [{ id: null, name: "Serial number" }] });
    card = await saveKind(admin, null, { deskId: office, name: "Access card", details: [] });
    await putMember(admin, it, asha, true);
    await putMember(admin, office, dev, true);
  });
  serial = (await d.query<{ s: string }>(`SELECT details->0->>'id' AS s FROM "AssetKind" WHERE id = '${laptop}'`))[0].s;
  [vAsha, vRavi, vMeera, vDev] = [await view("asha"), await view("ravi"), await view("meera"), await view("dev")];
});
after(async () => { await d?.close(); });

test("an item is added with its details, once, by its desk", opts, async () => {
  const id = await asHome(() => addItem(vAsha, { kindId: laptop, tag: " LAP-A ", details: { [serial]: "SN1", other: "x" }, locationId: null, on: TODAY }));
  const x = (await asHome(() => itemFor(vAsha, id)))!;
  assert.deepEqual([x.tag, x.kind, x.desk, x.state, x.holderId, x.details], ["LAP-A", "Laptop", "IT", "STOCK", null, [{ id: serial, name: "Serial number", value: "SN1" }]]);
  await refused(asHome(() => addItem(vAsha, { kindId: laptop, tag: "lap-a", details: {}, locationId: null, on: TODAY })), /already an item with this tag/);
  await refused(asHome(() => addItem(vAsha, { kindId: laptop, tag: "", details: {}, locationId: null, on: TODAY })), /tag/);
  await refused(asHome(() => addItem(vAsha, { kindId: laptop, tag: "Z", details: {}, locationId: null, on: "2026-12-26" })), /today or earlier/);
  for (const v of [vDev, vRavi]) await refused(asHome(() => addItem(v, { kindId: laptop, tag: "LAP-Z", details: {}, locationId: null, on: TODAY })), /not found/);
  await asHome(() => editItem(vAsha, id, { tag: "LAP-AA", details: { [serial]: "SN2" }, locationId: "pune" }));
  assert.deepEqual((await asHome(() => itemFor(vAsha, id)))!.location, "Pune");
  await refused(asHome(() => editItem(vDev, id, { tag: "MINE", details: {}, locationId: null })), /not found/);
});

test("given, confirmed, damaged, left with them, returned with its condition", opts, async () => {
  const id = await item();
  await step(vAsha, id, "GIVEN", { holderId: ravi });
  let mine = (await asHome(() => heldBy([ravi]))).get(ravi)!;
  assert.deepEqual([mine[0].id, mine[0].confirm, mine[0].desk, mine[0].since], [id, true, "IT", TODAY]);
  await refused(step(vAsha, id, "CONFIRMED"), /not found/);
  await step(vRavi, id, "CONFIRMED");
  assert.equal((await asHome(() => heldBy([ravi]))).get(ravi)![0].confirm, false);
  await refused(step(vRavi, id, "NOT_RECEIVED"), /answered already/);
  await refused(step(vRavi, id, "DAMAGED"), /what is wrong/);
  await step(vRavi, id, "DAMAGED", { note: "The screen is cracked" });
  await refused(step(vRavi, id, "KEPT"), /not found/);
  await step(vAsha, id, "KEPT");
  await refused(step(vRavi, id, "RETURNED", { condition: "GOOD" }), /not found/);
  await refused(step(vAsha, id, "RETURNED"), /condition/);
  await step(vAsha, id, "RETURNED", { condition: "DAMAGED" });
  mine = (await asHome(() => heldBy([ravi]))).get(ravi) ?? [];
  assert.ok(!mine.some((h) => h.id === id));
  assert.deepEqual((await asHome(() => itemFor(vAsha, id)))!.line.map((e) => [e.step, e.holder, e.condition, e.note, e.by]).at(-1), ["RETURNED", null, "DAMAGED", null, "asha"]);
  await step(vAsha, id, "REPAIR"); await step(vAsha, id, "REPAIRED"); await step(vAsha, id, "RETIRED");
  assert.equal(await state(id), "RETIRED");
});

test("“I don't have it” goes back to the desk, which settles it", opts, async () => {
  const id = await item();
  await step(vAsha, id, "GIVEN", { holderId: ravi });
  await step(vRavi, id, "NOT_RECEIVED");
  assert.equal(await state(id), "NOT_RECEIVED");
  await refused(step(vRavi, id, "LOST", { note: "gone" }), /already/);
  await step(vAsha, id, "RETURNED", { condition: "GOOD" });
  assert.equal(await state(id), "STOCK");
});

test("lost by who has it, found by the desk", opts, async () => {
  const id = await item();
  await step(vAsha, id, "GIVEN", { holderId: ravi });
  await refused(step(vRavi, id, "LOST"), /what happened/);
  await step(vRavi, id, "LOST", { note: "Left it on the train" });
  assert.ok((await asHome(() => heldBy([ravi]))).get(ravi)!.some((h) => h.id === id && h.state === "LOST"), "still theirs to settle");
  await refused(step(vRavi, id, "FOUND"), /not found/);
  await step(vAsha, id, "FOUND");
  assert.equal(await state(id), "STOCK");
});

test("nobody gives an item to themself, or to someone who isn't here (BR-1)", opts, async () => {
  const id = await item(), left = await person("Lata");
  await refused(step(vAsha, id, "GIVEN", { holderId: asha }), /yourself/);
  await d.query(`UPDATE "User" SET email = 'boss@example.test' WHERE id = 'admin'`);
  const boss = await person("Boss", {}, "2023-01-01", "boss@example.test");
  const self = await asHome(() => viewerFor({ id: "admin", role: "SUPER_ADMIN", email: "boss@example.test" }, TODAY));
  await refused(step(self, id, "GIVEN", { holderId: boss }), /yourself/);
  await asHome(() => setLeaving(ACTOR, left, 1, { noticeFrom: null, lastDay: "2026-12-24", reason: "Resigned" }));
  await refused(step(vAsha, id, "GIVEN", { holderId: left }), /don't work here/);
  await refused(step(vAsha, id, "GIVEN", { holderId: "nobody" }), /who gets it/);
  const later = await person("Nila", {}, "2027-01-04");
  await refused(step(vAsha, id, "GIVEN", { holderId: later }), /don't work here/);
  await refused(step(vAsha, id, "GIVEN", { holderId: ravi, on: "2022-01-01" }), /last entry|didn't work here/);
});

test("nobody on a desk settles an item they have themself; a colleague or HR does", opts, async () => {
  const id = await item();
  await step(admin, id, "GIVEN", { holderId: asha });
  await step(vAsha, id, "CONFIRMED"); await step(vAsha, id, "DAMAGED", { note: "Hinge is loose" });
  await refused(step(vAsha, id, "KEPT"), /have this item yourself/);
  await refused(step(vAsha, id, "RETURNED", { condition: "GOOD" }), /have this item yourself/);
  await step(vAsha, id, "LOST", { note: "Left in a cab" });
  for (const s of ["FOUND", "RETIRED"] as const) await refused(step(vAsha, id, s), /have this item yourself/);
  await step(admin, id, "FOUND");
  await step(vAsha, id, "REPAIR");
  assert.equal(await state(id), "REPAIR", "in stock it is the desk's again");
});

test("two at once: one gets it, the other is told it has just changed (AC-B1)", opts, async () => {
  const id = await item();
  const r = await Promise.allSettled([step(vAsha, id, "GIVEN", { holderId: ravi }, 1), step(admin, id, "GIVEN", { holderId: meera }, 1)]);
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.match((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason.message, /just/);
  assert.equal(await seqOf(id), 2);
  await refused(step(vAsha, id, "RETURNED", { condition: "GOOD" }, 1), /just/);
});

test("a day in the past, but not before the last entry; and who had it then (AC-B2)", opts, async () => {
  const id = await item("OLD-1", "2026-02-01");
  await refused(step(vAsha, id, "GIVEN", { holderId: ravi, on: "2026-01-31" }), /last entry/);
  await refused(step(vAsha, id, "GIVEN", { holderId: ravi, on: "2026-12-26" }), /today or earlier/);
  await step(vAsha, id, "GIVEN", { holderId: ravi, on: "2026-02-10" });
  await step(vAsha, id, "RETURNED", { condition: "GOOD", on: "2026-03-20" });
  await step(vAsha, id, "REPAIR", { on: "2026-03-21" }); await step(vAsha, id, "REPAIRED", { on: "2026-04-01" });
  await step(vAsha, id, "GIVEN", { holderId: meera, on: "2026-04-02" });
  await step(vAsha, id, "LOST", { note: "Never came back", on: "2026-05-01" });
  const had = async (day: string) => (await asHome(() => hadBy([ravi, meera]))).filter((h) => h.id === id && h.from <= day && (!h.until || day < h.until)).map((h) => (h.holderId === ravi ? "Ravi" : "Meera"));
  assert.deepEqual([await had("2026-02-09"), await had("2026-03-15"), await had("2026-03-20"), await had("2026-04-15")], [[], ["Ravi"], [], ["Meera"]]);
  assert.deepEqual((await asHome(() => hadBy([ravi]))).filter((h) => h.tag === "OLD-1").map((h) => [h.from, h.until, h.end]), [["2026-02-10", "2026-03-20", "RETURNED"]]);
});

test("a desk sees its own kinds, and of a person only name, number, job, place and work email (AC-B4)", opts, async () => {
  const id = await item("SEE-1");
  await step(vAsha, id, "GIVEN", { holderId: ravi });
  const q = { q: "", show: "all" as const, page: 1 };
  const row = (await asHome(() => listItems(vAsha, { ...q, q: "see-1" }))).rows[0];
  assert.deepEqual(Object.keys(row.holder!).sort(), ["email", "id", "job", "lastDay", "location", "name", "number"]);
  assert.equal((await asHome(() => listItems(vAsha, { ...q, q: "Ravi" }))).rows.some((r) => r.id === id), true, "found by who has it");
  assert.equal((await asHome(() => listItems(vDev, q))).total, 0);
  assert.equal((await asHome(() => listItems(vDev, { ...q, deskId: it }))).total, 0);
  assert.equal((await asHome(() => listItems(vRavi, q))).total, 0);
  for (const v of [vDev, vRavi]) assert.equal(await asHome(() => itemFor(v, id)), null);
  for (const s of ["RETURNED", "LOST", "RETIRED", "GIVEN"] as const) await refused(step(vDev, id, s, { condition: "GOOD", note: "x", holderId: meera }), /not found/);
  for (const s of ["CONFIRMED", "NOT_RECEIVED", "DAMAGED", "LOST"] as const) await refused(step(vMeera, id, s, { note: "x" }), /not found/);
  await asHome(() => addItem(vDev, { kindId: card, tag: "CARD-1", details: {}, locationId: null, on: TODAY }));
  assert.equal((await asHome(() => listItems(vDev, q))).total, 1);
  assert.ok((await asHome(() => listItems(admin, q))).total > 5);
});

test("unanswered for three working days, damaged, lost and not received wait for the desk", opts, async () => {
  const id = await item("WAIT-1");
  await step(vAsha, id, "GIVEN", { holderId: ravi });
  const asked = toDay(new Date()); // the database says when it was asked, whatever day the item changed hands
  const waits = async (today: string) => (await asHome(async () => listItems({ ...vAsha, today }, { q: "WAIT-1", show: "attention", page: 1 }))).total;
  // Working days after `asked`, Monday to Friday; the fixture has no holidays.
  const work: string[] = [];
  for (let day = addDays(asked, 1); work.length < 4; day = addDays(day, 1)) if (![0, 6].includes(new Date(day).getUTCDay())) work.push(day);
  assert.deepEqual([await waits(work[2]), await waits(work[3])], [0, 1]);
  await step(vRavi, id, "CONFIRMED");
  assert.equal(await waits(work[3]), 0);
  await step(vRavi, id, "DAMAGED", { note: "Keys stick" });
  assert.equal(await waits(TODAY), 1);
  await step(vAsha, id, "KEPT");
  assert.equal(await waits(TODAY), 0);
});

test("whoever is leaving shows with the day, never why; also once they have left", opts, async () => {
  const id = await item("GO-1"), kiran = await person("Kiran");
  await step(vAsha, id, "GIVEN", { holderId: kiran });
  const leaving = async () => (await asHome(() => listItems(vAsha, { q: "GO-1", show: "leaving", page: 1 }))).rows.map((r) => r.holder!.lastDay);
  assert.deepEqual(await leaving(), []);
  await asHome(() => setLeaving(ACTOR, kiran, 1, { noticeFrom: null, lastDay: TODAY, reason: "Dismissed" }));
  assert.deepEqual(await leaving(), [TODAY]);
  assert.ok(!JSON.stringify(await asHome(() => itemFor(vAsha, id))).includes("Dismissed"));
  const next = await view("asha", "EMPLOYEE", "2026-12-28");
  await step(next, id, "RETURNED", { condition: "GOOD", on: "2026-12-28" });
  assert.equal(await state(id), "STOCK", "it can come back after they left");
});

test("the download holds the desk's own items, and says what they are", opts, async () => {
  const sheets = await readBook(await asHome(() => assetsBook(vAsha)));
  assert.deepEqual(Object.keys(sheets), ["Items", "Who had what"]);
  assert.ok(!JSON.stringify(sheets).includes("CARD-1"));
  assert.ok(JSON.stringify(sheets).includes("SN-SEE-1"));
  const id = await item("SINCE-1");
  await step(vAsha, id, "GIVEN", { holderId: ravi, on: "2026-03-01" }); await step(vRavi, id, "CONFIRMED");
  const line = JSON.stringify((await readBook(await asHome(() => assetsBook(vAsha)))).Items.find((r: unknown) => JSON.stringify(r).includes('"SINCE-1"')));
  assert.ok(line.includes("2026-03-01") && !line.includes(TODAY), `since it was given, not since the last word on it: ${line}`);
  await refused(asHome(() => assetsBook(vRavi)), /not found/);
});

test("every step is logged with who, which item and whose", opts, async () => {
  const [{ meta }] = await d.query<{ meta: Record<string, unknown> }>(`SELECT meta FROM "AuditLog" WHERE action = 'asset.given' ORDER BY "createdAt" LIMIT 1`);
  assert.equal(meta.employeeId, ravi);
});

test("the download of every employee has the items and who had them", opts, async () => {
  const v = await asHome(() => viewerFor({ id: "admin", role: "SUPER_ADMIN", email: "boss@example.test" }, TODAY));
  const sheets = await readBook((await asHome(() => exportPeople(v, ACTOR))).body);
  assert.ok(JSON.stringify(sheets.Items).includes("CARD-1") && JSON.stringify(sheets["Who had what"]).includes("GO-1"));
});
