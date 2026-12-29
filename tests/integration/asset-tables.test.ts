// run-the-day task 8: what the database itself holds about desks, items and their history, whatever the code does, and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_ASSETS, EMPTY_HELP, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const entry = (id: string, seq: number, step: string, state: string, holder: string | null, on = "2026-06-01", item = "home-asset") =>
  `INSERT INTO "AssetEntry"(id, "assetId", seq, step, state, "holderId", "on", "createdById") VALUES ('${id}', '${item}', ${seq}, '${step}', '${state}', ${holder ? `'${holder}'` : "NULL"}, '${on}', 'home-hr')`;

test("a desk has one lead, someone is on it once, and it stays while it looks after something", opts, async () => {
  await no(`INSERT INTO "DeskMember"(id, "deskId", "employeeId", lead) VALUES ('m2', 'home-desk', 'home-person', true)`, /deskId/);
  await no(`INSERT INTO "DeskMember"(id, "deskId", "employeeId") VALUES ('m3', 'home-desk', 'home-boss')`, /employeeId/);
  await no(`DELETE FROM "Desk" WHERE id = 'home-desk'`, /foreign key/);
  await no(`DELETE FROM "AssetKind" WHERE id = 'home-asset-kind'`, /foreign key/);
  await no(`INSERT INTO "Desk"(id, name) VALUES ('d2', (SELECT name FROM "Desk" WHERE id = 'home-desk'))`, /name/);
});

test("a tag is one item's in a company, however it is typed", opts, async () => {
  await no(`INSERT INTO "Asset"(id, "kindId", tag) VALUES ('a2', 'home-asset-kind', 'homemark-lap-1')`, /Asset_tag_key|tag/);
  assert.equal((await d.query(`SELECT id FROM "Asset"`)).length, 2, "each company has its own");
});

test("an item's line has every number once, goes forward in days, and stays as it is", opts, async () => {
  await no(entry("e1", 3, "RETURNED", "STOCK", null), /assetId|next in its line/);
  await no(entry("e2", 5, "RETURNED", "STOCK", null), /next in its line/);
  await no(entry("e3", 4, "RETURNED", "STOCK", null, "2026-01-01"), /before the entry before it/);
  await no(entry("e4", 4, "RETURNED", "STOCK", "home-person"), /AssetEntry_holder_check/);
  await no(entry("e5", 4, "LOST", "WITH", null), /AssetEntry_holder_check/);
  await no(entry("e6", 4, "STOLEN", "STOCK", null), /AssetEntry_step_check/);
  await no(`UPDATE "AssetEntry" SET "holderId" = 'home-boss' WHERE seq = 2`, /history cannot be changed/);
  await no(`DELETE FROM "AssetEntry" WHERE id = 'home-asset-given'`, /history cannot be changed/);
  await no(`DELETE FROM "Asset" WHERE id = 'home-asset'`, /has a history/);
  await d.query(entry("e7", 4, "RETURNED", "STOCK", null));
});

test("an item from a file goes again only while nothing has happened to it", opts, async () => {
  const item = (id: string) => d.query(`INSERT INTO "Asset"(id, "kindId", tag, "importId") VALUES ('${id}', 'home-asset-kind', '${id}', 'home-import')`);
  await item("f1");
  await d.query(entry("f1a", 1, "ADDED", "STOCK", null, "2026-06-01", "f1"));
  await d.query(entry("f1b", 2, "GIVEN", "WITH", "home-person", "2026-06-01", "f1"));
  await d.query(`DELETE FROM "Asset" WHERE id = 'f1'`);
  assert.deepEqual(await d.query(`SELECT id FROM "AssetEntry" WHERE id LIKE 'f1%'`), []);
  await item("f2");
  await d.query(entry("f2a", 1, "ADDED", "STOCK", null, "2026-06-01", "f2"));
  await d.query(entry("f2b", 2, "REPAIR", "REPAIR", null, "2026-06-01", "f2"));
  await no(`DELETE FROM "Asset" WHERE id = 'f2'`, /has a history/);
});

test("who has or had an item can't be deleted", opts, async () => {
  await no(`DELETE FROM "Employee" WHERE id = 'home-person'`, /foreign key/);
});

test("a task belongs to a desk, to a person, or to neither", opts, async () => {
  const task = (id: string, owner: string, more: string, values: string) => `INSERT INTO "JoiningTask"(id, "joiningId", name, owner, days${more}) VALUES ('${id}', 'home-joining', 'Laptop', '${owner}', 0${values})`;
  await no(task("t1", "DESK", "", ""), /JoiningTask_owner_check/);
  await no(task("t2", "HR", `, "deskId"`, ", 'home-desk'"), /JoiningTask_owner_check/);
  await no(task("t3", "HR", `, "kindId"`, ", 'home-asset-kind'"), /JoiningTask_kind_check/);
  await d.query(task("t4", "DESK", `, "deskId", "kindId"`, ", 'home-desk', 'home-asset-kind'"));
  await no(`INSERT INTO "ExitTask"(id, "exitId", name, owner, days) VALUES ('t5', 'home-exit', 'Things', 'DESK', 0)`, /ExitTask_owner_check/);
  await d.query(`INSERT INTO "ExitTask"(id, "exitId", name, owner, days, "deskId") VALUES ('t6', 'home-exit', 'Things', 'DESK', 0, 'home-desk')`);
});

test("links stay inside the company, and the other company's desks are not there", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    const no = (sql: string) => assert.rejects(app.$executeRawUnsafe(sql), /not found in this company/, sql);
    await no(`INSERT INTO "DeskMember"(id, "deskId", "employeeId") VALUES ('x', 'home-desk', 'other-person')`);
    await no(`INSERT INTO "AssetKind"(id, "deskId", name) VALUES ('x', 'other-desk', 'x')`);
    await no(`INSERT INTO "Asset"(id, "kindId", tag) VALUES ('x', 'other-asset-kind', 'x')`);
    await no(entry("x", 5, "GIVEN", "WITH", "other-person"));
    await no(`UPDATE "ExitTask" SET "deskId" = 'other-desk' WHERE id = 't6'`);
    await no(`UPDATE "JoiningTask" SET "kindId" = 'other-asset-kind' WHERE id = 't4'`);
    assert.deepEqual([await app.desk.count(), await app.deskMember.count(), await app.assetKind.count(), await app.asset.count({ where: { importId: null } })], [1, 1, 1, 1]);
  } finally { await app.$disconnect(); }
});

test("the way back is refused while there is something to lose, takes only what this release added, and it can be run again", opts, async () => {
  const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9g_assets/undo.sql", "--url", d.url], d.url);
  await d.query(EMPTY_HELP);
  assert.equal(prismaCli(["db", "execute", "--file", "prisma/migrations/9h_helpdesk/undo.sql", "--url", d.url], d.url).code, 0, "the helpdesk (9h) goes first");
  assert.match(undo().out, /items, or tasks for a desk, exist/);
  for (const sql of EMPTY_ASSETS) await d.query(sql);
  await d.query(`INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('exit.tasks', '[{"id":"x","owner":"DESK","deskId":"home-desk"}]', now(), 'home')`);
  assert.match(undo().out, /items, or tasks for a desk, exist/, "also in the list everyone starts with");
  await d.query(`DELETE FROM "Setting" WHERE key = 'exit.tasks'`);
  await d.query(`INSERT INTO "ImportBatch"(id, status, state, "createdById", "companyId") VALUES ('left', 'UNDONE', '{"kind":"ASSETS"}', 'home-admin', 'home')`);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT tablename::text AS t FROM pg_tables WHERE tablename IN ('Desk', 'DeskMember', 'AssetKind', 'Asset', 'AssetEntry')`), []);
  assert.equal((await d.query(`SELECT id FROM "ExitTask" WHERE id = 'home-exit-task'`)).length, 1, "other tasks stay");
  assert.equal((await d.query(`SELECT id FROM "ImportBatch" WHERE state->>'kind' = 'ASSETS'`)).length, 0, "release 16 would list them as files of employees");
  await no(`UPDATE "ExitTask" SET owner = 'DESK', "ownerId" = NULL`, /ExitTask_owner_check/);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
