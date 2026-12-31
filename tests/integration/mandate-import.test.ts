// field-hiring FR-A3 (AC-2): mandates from a sheet. Matched, looked over, unknown names added, saved all at once, undone.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { addNames, cancelMandates, confirmMandates, listMandateImports, mandateImport, matchMandates, previewMandates, startMandates, undoMandates, type MandateMatch } from "../../src/lib/field/import";
import { switchField } from "../../src/lib/field/lists";
import { createMandate, listMandates } from "../../src/lib/field/mandates";
import { listImports } from "../../src/lib/people/import";
import { fieldBasics, someone } from "../helpers/field";
import { ACTOR, asHome, peopleDb, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => { if (hasTestDb) { d = await peopleDb(); await fieldBasics(d.query); await asHome(() => switchField(ACTOR, true)); } });
after(async () => { await d?.close(); });
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const HEAD = "Bank,City,State,No. of positions,Role,Recruiter,Priority,Open date,Target date,Account no\n";
const start = (rows: string[], head = HEAD) => startMandates(ACTOR, Buffer.from(head + rows.join("\n")), "mandates.csv");
const match = async (id: string, more: Partial<MandateMatch> = {}) => matchMandates(ACTOR, id, { columns: (await mandateImport(id))!.columns, kind: null, entityId: "acme", locationId: "pune", order: "dmy", openOn: TODAY, ...more });
const count = () => prisma.mandate.count();
let id: string;

t("the columns are found by their headings: Bank is the lender, a bank account is never read", async () => {
  id = await start([
    "A Bank,Mumbai,Maharashtra,5,Field officer,ravi@example.test,High,01/12/2026,31/01/2027,1", "a bank,surat,,3,Calling,Sara,,,31/01/2027,1", "B Finance,Mumbai,,2,FO,,low,,31/01/2027,1",
    "C Capital,Mumbai,,1,FO,,,,31/01/2027,1", "A Bank,Nashik,Maharashtra,1,FO,,,,31/01/2027,1", "A Bank,Nashik,,1,FO,,,,31/01/2027,1", "A Bank,Pune,Mordor,1,FO,,,,31/01/2027,1",
    "A Bank,Mumbai,,0,FO,,,,31/01/2027,1", "A Bank,Mumbai,,many,FO,,,,31/01/2027,1", "A Bank,Mumbai,,1,Driver,,,,31/01/2027,1", "A Bank,Mumbai,,1,FO,Nobody,,,31/01/2027,1", "A Bank,Mumbai,,1,FO,neha@example.test,,,31/01/2027,1",
    "A Bank,Mumbai,,1,FO,,soon,,31/01/2027,1", "A Bank,Mumbai,,1,FO,,,,,1", "A Bank,Mumbai,,1,FO,,,31/01/2027,31/01/2027,1", "A Bank,Mumbai,,1,FO,,,,01/11/2026,1", ",Mumbai,,1,FO,,,,31/01/2027,1",
  ]);
  const b = (await mandateImport(id))!;
  assert.deepEqual(b.columns, ["lender", "city", "state", "places", "kind", "assignee", "priority", "openOn", "targetOn", ""]);
  assert.deepEqual(b.samples[9], []);
  assert.equal((await listImports()).length, 0, "not among the employee imports");
  await refused(matchMandates(ACTOR, id, { columns: b.columns.map((c) => (c === "city" ? "" : c)), kind: null, entityId: "acme", locationId: "pune", order: "dmy", openOn: TODAY }), /city/);
  await refused(match(id, { columns: b.columns.map((c) => (c === "kind" ? "" : c)) }), /kind/);
  await refused(match(id, { columns: b.columns.map((c, i) => (i === 9 ? "priority" : c === "priority" ? "" : c)) }), /bank/i);
  await refused(match(id, { entityId: "pune" }), /entity/);
});

t("the preview says which come in and why the others don't; names nobody knows yet can be added from there", async () => {
  await match(id);
  const p = await previewMandates(ACTOR, id), why = Object.fromEntries(p.bad.map((r) => [r.row, r.why]));
  assert.deepEqual(p.good.map((g) => [g.row, g.lender, g.city, g.places, g.kind, g.assignee, g.priority, g.openOn, g.targetOn]), [
    [2, "A Bank", "Mumbai", 5, "FIELD", "Ravi", "HIGH", "2026-12-01", "2027-01-31"], [3, "A Bank", "Surat", 3, "CALLING", "Sara", "NORMAL", TODAY, "2027-01-31"], [4, "B Finance", "Mumbai", 2, "FIELD", null, "LOW", TODAY, "2027-01-31"]]);
  for (const [row, re] of [[5, /No lender/], [6, /No city/], [7, /state/], [8, /No state/], [9, /1 to 1,000/], [10, /1 to 1,000/], [11, /field officer/i], [12, /recruiter/i], [13, /recruiter/i], [14, /priority/i], [15, /target date/i], [16, /future/], [17, /before/], [18, /lender/]] as const) assert.match(why[row], re, `row ${row}`);
  assert.deepEqual(p.unknown, { lenders: ["C Capital"], cities: [{ name: "Nashik", state: "Maharashtra", stateId: "mh" }] });
  assert.equal(await count(), 0, "nothing is saved until confirmed");
  await addNames(ACTOR, id);
  const again = await previewMandates(ACTOR, id);
  assert.deepEqual([again.good.length, again.unknown.lenders.length + again.unknown.cities.length], [6, 0], "Nashik without a state is known now too");
  await refused(confirmMandates(ACTOR, id, p.digest), /changed since/);
});

t("confirmed once, also when it is pressed twice; the rest is listed", async () => {
  const { digest } = await previewMandates(ACTOR, id);
  const done = await Promise.allSettled([confirmMandates(ACTOR, id, digest), confirmMandates(ACTOR, id, digest)]);
  assert.deepEqual(done.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(await count(), 6);
  const b = (await mandateImport(id))!;
  assert.deepEqual([b.status, b.made, b.skipped!.length], ["DONE", 6, 11]);
  assert.equal((await prisma.importBatch.findUniqueOrThrow({ where: { id } })).file, null);
  assert.equal((await listMandates({ id: "ravi", role: "RECRUITER" }, { q: "", status: "all", lender: "", state: "", assignee: "", kind: "", late: false, page: 1 }, TODAY))!.total, 1);
});

t("undone: those with somebody in them stay, and are named", async () => {
  const m = await prisma.mandate.findFirstOrThrow({ where: { importId: id }, orderBy: { number: "asc" } }), byHand = await createMandate(ACTOR, { kind: "FIELD", cityId: "mumbai", lenderId: "abank", places: 1, assigneeId: null, openOn: TODAY, targetOn: TODAY, priority: "NORMAL", entityId: "acme", locationId: "pune" });
  await someone("none", { openingId: m.openingId });
  await undoMandates(ACTOR, id);
  assert.deepEqual((await prisma.mandate.findMany({ orderBy: { number: "asc" } })).map((x) => x.id), [m.id, byHand]);
  assert.deepEqual([await prisma.opening.count(), await prisma.drive.count()], [2, 2]);
  const b = (await mandateImport(id))!;
  assert.deepEqual([b.status, b.kept], ["UNDONE", ["M-00001"]]);
  await refused(undoMandates(ACTOR, id), /moved on/);
});

t("cancelled, its file is gone", async () => {
  const x = await start(["A Bank,Mumbai,,1,FO,,,,31/01/2027,1"]);
  assert.equal((await listMandateImports()).length, 2);
  await cancelMandates(ACTOR, x);
  assert.equal(await mandateImport(x), null);
});

t("1,000 rows with 20 bad ones: those 20 are named, and looking and saving each take under 30 seconds", async () => {
  const x = await start(Array.from({ length: 1000 }, (_, i) => `A Bank,${i % 50 === 7 ? "Atlantis" : "Mumbai"},,${1 + (i % 9)},FO,ravi@example.test,,,31/01/2027,1`));
  await match(x);
  let from = performance.now();
  const p = await previewMandates(ACTOR, x), looked = performance.now() - from;
  assert.deepEqual([p.good.length, p.bad.length, p.bad[0].row], [980, 20, 9]);
  const before_ = await count();
  from = performance.now();
  await confirmMandates(ACTOR, x, p.digest);
  const saved = performance.now() - from;
  assert.equal((await count()) - before_, 980);
  assert.ok(looked < 30_000 && saved < 30_000, `${looked} ${saved}`);
  console.log(`looked ${Math.round(looked)} ms, saved ${Math.round(saved)} ms`);
});
