// run-the-day task 11: items from a file. FR-B4: matched columns, preview, undo; the same tag twice, an unknown holder, undo refused once an item moved.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { assetImport, cancelAssets, confirmAssets, listAssetImports, matchAssets, previewAssets, startAssets, undoAssets, type AssetMatch } from "../../src/lib/desks/asset-import";
import { addItem, heldBy, itemFor, record } from "../../src/lib/desks/assets";
import { putMember, saveDesk, saveKind } from "../../src/lib/desks/desks";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { confirmImport, listImports, matchImport, matchView, previewImport, saveWords, startImport, undoImport } from "../../src/lib/people/import";
import type { Target } from "../../src/lib/people/import-read";
import { setLeaving } from "../../src/lib/people/changes";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-1234";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, v: Viewer, laptop: string, phone: string, it: string, ravi: string, numbers: Record<string, string>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await asHome(async () => {
    v = await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: "boss@example.test" }, TODAY);
    it = await saveDesk(v, null, { name: "IT", locationId: null, lettersWait: true });
    laptop = await saveKind(v, null, { deskId: it, name: "Laptop", details: [{ id: null, name: "Serial number" }] });
    phone = await saveKind(v, null, { deskId: it, name: "Phone", details: [{ id: null, name: "Serial number" }, { id: null, name: "IMEI" }] });
  });
  ravi = await person("Ravi", {}, "2024-06-01", "ravi@example.test");
  const left = await person("Lata"), boss = await person("Boss", {}, "2023-01-01", "boss@example.test");
  await asHome(() => setLeaving(ACTOR, left, 1, { noticeFrom: null, lastDay: "2026-12-01", reason: "Resigned" }));
  numbers = Object.fromEntries((await d.query<{ name: string; number: string }>(`SELECT name, number FROM "Employee"`)).map((e) => [e.name, e.number]));
  v = await asHome(() => viewerFor({ id: "admin", role: "SUPER_ADMIN", email: "boss@example.test" }, TODAY));
  assert.ok(v.selves.includes(boss));
  await asHome(() => addItem(v, { kindId: laptop, tag: "LAP-9", details: {}, locationId: null, on: TODAY }));
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const HEAD = "Asset Tag,Asset Type,Serial No,IMEI,Location,Employee Code,Issued on,Purchase price\n";
const start = (rows: string[], head = HEAD) => startAssets(v, Buffer.from(head + rows.join("\n")), "assets.csv");
const match = async (id: string, more: Partial<AssetMatch> = {}) => { const a = (await assetImport(id))!; await matchAssets(v, id, { columns: a.columns, kindId: null, order: "dmy", on: TODAY, ...more }); };
let id: string;

t("columns are suggested by their headings, and nothing we don't keep", async () => {
  id = await start([
    `LAP-1,laptop,SN1,,Bengaluru,${numbers.Ravi},02/03/2026,50000`, "LAP-2,Laptop,SN2,,,,,1", "PH-1,Phone,SN3,3567,pune,ravi@example.test,,1",
    "LAP-3,Laptop,,,,E-999,,1", "LAP-4,Laptop,,,,,,1", "lap-4,Laptop,,,,,,1", "LAP-9,Laptop,,,,,,1", ",Laptop,,,,,,1", "TAB-1,Tablet,,,,,,1", "LAP-5,Laptop,,99,,,,1",
    `LAP-6,Laptop,,,,${numbers.Lata},,1`, `LAP-7,Laptop,,,,${numbers.Boss},,1`, "LAP-8,Laptop,,,Goa,,,1", `LAP-10,Laptop,,,,${numbers.Ravi},01/01/2020,1`, `LAP-11,Laptop,,,,${numbers.Ravi},soon,1`, `LAP-12,Laptop,,,,${numbers.Ravi},25/12/2027,1`,
  ]);
  const a = (await assetImport(id))!;
  assert.deepEqual(a.columns, ["tag", "kind", "detail serial number", "detail imei", "location", "holder", "since", ""]);
  assert.equal(a.rows, 16);
  assert.deepEqual((await listImports()).length, 0, "not among the employee imports");
  await refused(matchAssets(v, id, { columns: a.columns.map((c) => (c === "tag" ? "" : c)), kindId: null, order: "dmy", on: TODAY }), /tag/);
  await refused(matchAssets(v, id, { columns: a.columns.map((c) => (c === "kind" ? "" : c)), kindId: null, order: "dmy", on: TODAY }), /kind/);
  await refused(matchAssets(v, id, { columns: a.columns, kindId: null, order: "dmy", on: "2027-01-01" }), /today or earlier/);
});

t("a column headed just Employee is who has it, unless one with their number is there too", async () => {
  const heads = async (head: string) => { const x = await start(["A,B,C"], `${head}\n`), { columns } = (await assetImport(x))!; await cancelAssets(v, x); return columns; };
  assert.deepEqual(await heads("Asset tag,Asset type,Employee"), ["tag", "kind", "holder"]);
  assert.deepEqual(await heads("Asset tag,Employee,Employee code"), ["tag", "", "holder"]);
});

t("the preview says what comes in, what doesn't and why", async () => {
  await match(id);
  const p = await previewAssets(v, id);
  assert.deepEqual(p.good.map((r) => [r.tag, r.kind, r.location, r.holder, r.since]), [["LAP-1", "Laptop", "Bengaluru", "Ravi", "2026-03-02"], ["LAP-2", "Laptop", null, null, TODAY], ["PH-1", "Phone", "Pune", "Ravi", TODAY]]);
  const why = Object.fromEntries(p.bad.map((r) => [r.tag || "none", r.why]));
  assert.match(why["LAP-3"], /No employee/);
  assert.match(why["LAP-4"], /more than once/); assert.match(why["lap-4"], /more than once/);
  assert.match(why["LAP-9"], /already/); assert.match(why.none, /tag/); assert.match(why["TAB-1"], /No kind/); assert.match(why["LAP-5"], /no IMEI/);
  assert.match(why["LAP-6"], /don't work here/); assert.match(why["LAP-7"], /yourself/); assert.match(why["LAP-8"], /No location/); assert.match(why["LAP-10"], /didn't work here/); assert.match(why["LAP-11"], /date/); assert.match(why["LAP-12"], /today or earlier/);
});

t("confirming saves what the preview showed; whoever has an item is asked to confirm it", async () => {
  await refused(confirmAssets(v, id, "other"), /changed since/);
  const { digest } = await previewAssets(v, id);
  await confirmAssets(v, id, digest);
  await refused(confirmAssets(v, id, digest), /moved on/);
  const mine = (await heldBy([ravi])).get(ravi)!;
  assert.deepEqual(mine.map((h) => [h.tag, h.confirm, h.since]), [["LAP-1", true, "2026-03-02"], ["PH-1", true, TODAY]]);
  const x = (await itemFor(v, mine[0].id))!;
  assert.deepEqual([x.details[0].value, x.location, x.line.map((e) => e.step)], ["SN1", "Bengaluru", ["ADDED", "GIVEN"]]);
  const a = (await assetImport(id))!;
  assert.deepEqual([a.status, a.items, a.given, a.skipped!.length], ["DONE", 3, 2, 13]);
  assert.equal((await prisma.importBatch.findUniqueOrThrow({ where: { id } })).file, null);
});

t("undo takes them out, until one has moved on", async () => {
  await undoAssets(v, id);
  assert.equal(await prisma.asset.count(), 1);
  assert.equal((await assetImport(id))!.status, "UNDONE");
  const again = await start(["LAP-1,Laptop,,,,,,1"]);
  await match(again);
  await confirmAssets(v, again, (await previewAssets(v, again)).digest);
  const lap = (await prisma.asset.findFirstOrThrow({ where: { tag: "LAP-1" } })).id;
  await record(v, lap, 1, "GIVEN", { holderId: ravi, on: TODAY });
  await refused(undoAssets(v, again), /1 item has moved on/);
  assert.equal(await prisma.asset.count(), 2);
});

t("a file with one kind, and one that is cancelled", async () => {
  const one = await startAssets(v, Buffer.from("Tag,Serial\nPH-7,S7"), "phones.csv");
  await match(one, { kindId: phone });
  assert.deepEqual((await previewAssets(v, one)).good.map((r) => r.kind), ["Phone"]);
  await cancelAssets(v, one);
  assert.equal(await assetImport(one), null);
  assert.equal((await listAssetImports()).length, 2);
});

t("an import of people can't be undone once someone it added holds or held an item, or is on a desk", async () => {
  const bring = async (number: string) => {
    const x = await startImport(ACTOR, Buffer.from(`Employee Number,Employee Name,Date Of Joining,Legal Entity,Location,Department,Worker Type\n${number},New ${number},2024-01-01,Acme India,Bengaluru,Risk,Permanent`), "people.csv", "PEOPLE"), m = await matchView(x);
    await matchImport(ACTOR, x, { sheet: m.sheet, row: m.row, columns: m.columns as (Target | null)[], order: null, same: {} });
    await saveWords(ACTOR, x, {});
    await confirmImport(v, ACTOR, x, { digest: (await previewImport(v, x)).digest, take: [] });
    return { x, who: (await prisma.employee.findFirstOrThrow({ where: { number } })).id };
  };
  const a = await bring("N-1"), b = await bring("N-2"), lap = (await prisma.asset.findFirstOrThrow({ where: { tag: "LAP-9" } })).id;
  await record(v, lap, 1, "GIVEN", { holderId: a.who, on: TODAY });
  await record(v, lap, 2, "RETURNED", { condition: "GOOD", on: TODAY });
  await putMember(v, it, b.who, true);
  await refused(undoImport(v, ACTOR, a.x), /has or had an item/);
  await refused(undoImport(v, ACTOR, b.x), /on a desk/);
  // Nor once they asked a desk something, or one was handed to them (release 18).
  const c = await bring("N-3"), e = await bring("N-4"), kind = (await prisma.helpKind.create({ data: { deskId: it, name: "Help", days: 1 } })).id;
  const q = (await prisma.helpQuestion.create({ data: { askerId: c.who, kindId: kind, subject: new Uint8Array(1), askedOn: new Date(TODAY), days: 1, formKey: "k" } })).id;
  await prisma.helpEntry.create({ data: { questionId: q, seq: 1, step: "HANDED", deskId: it, toId: e.who, on: new Date(TODAY), createdById: "admin" } });
  for (const i of [c, e]) await refused(undoImport(v, ACTOR, i.x), /a question for a desk/);
});
