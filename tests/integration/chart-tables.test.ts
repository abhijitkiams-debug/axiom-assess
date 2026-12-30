// hr-home task 9: what the database itself holds about heads of departments and photos, whatever the code does, and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_CHART, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const photo = (who: string, type = "jpg", size = 3) => `INSERT INTO "EmployeePhoto"("employeeId", type, size, data) VALUES ('${who}', '${type}', ${size}, 'abc')`;

test("only a department has a head", opts, async () => {
  await no(`UPDATE "OrgItem" SET "headId" = 'home-boss' WHERE id = 'home-location'`, /OrgItem_headId_check/);
  await no(`INSERT INTO "OrgItem"(id, kind, name, "headId") VALUES ('x', 'GRADE', 'x', 'home-boss')`, /OrgItem_headId_check/);
  await d.query(`UPDATE "OrgItem" SET "headId" = 'home-boss' WHERE id = 'home-team'`);
});

test("one photo a person, a JPEG of at most 300 KB", opts, async () => {
  await no(photo("home-person"), /EmployeePhoto_pkey|employeeId/);
  await no(photo("home-boss", "png"), /EmployeePhoto_type_check/);
  await no(photo("home-boss", "jpg", 307_201), /EmployeePhoto_size_check/);
  await no(photo("home-boss", "jpg", 0), /EmployeePhoto_size_check/);
  await d.query(photo("home-boss"));
});

test("links stay inside the company, and the other company's photos are not there", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    for (const sql of [`UPDATE "OrgItem" SET "headId" = 'other-boss' WHERE id = 'home-team'`, photo("other-boss")]) await assert.rejects(app.$executeRawUnsafe(sql), /not found in this company/, sql);
    assert.deepEqual((await app.employeePhoto.findMany({ select: { employeeId: true }, orderBy: { employeeId: "asc" } })).map((p) => p.employeeId), ["home-boss", "home-person"]);
  } finally { await app.$disconnect(); }
});

test("the way back is refused while there is a head or a photo, takes only what this release added, and it can be run again", opts, async () => {
  const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9i_org_chart/undo.sql", "--url", d.url], d.url);
  assert.match(undo().out, /photos or heads of departments exist/);
  await d.query(EMPTY_CHART[0]);
  assert.match(undo().out, /photos or heads of departments exist/, "a head alone is enough");
  await d.query(EMPTY_CHART[1]);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'EmployeePhoto' OR column_name = 'headId'`), []);
  assert.equal((await d.query(`SELECT id FROM "OrgItem" WHERE id = 'home-team'`)).length, 1, "departments stay");
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
