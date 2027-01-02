// employee-profile task 1: what the database itself refuses about employees' papers, and the way back to the release before.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_EMPLOYEE_PAPERS, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const paper = (id: string, more = "", values = "") => `INSERT INTO "EmployeePaper"(id, "employeeId", "askId", name, type, size, sha256, "addedById"${more}) VALUES ('${id}', 'home-person', 'pan', 'PAN.jpg', 'jpg', 1, 'x', 'home-hr'${values})`;

test("a PAN has its fingerprint, a yes has its words, and a paper its file", opts, async () => {
  await no(`UPDATE "EmployeeIdentity" SET pan = 'x' WHERE "employeeId" = 'home-person'`, /pan_check/);
  await no(`UPDATE "EmployeeIdentity" SET "consentText" = ' ' WHERE "employeeId" = 'home-person'`, /consentText_check/);
  await no(paper("a", ", state, data", ", 'X', 'x'"), /state_check/);
  await no(paper("a"), /data_check/);
});

test("of each paper one is in use and one more may wait", opts, async () => {
  await d.query(paper("a", ", state, data", ", 'ACCEPTED', 'x'"));
  await no(paper("b", ", state, data", ", 'ACCEPTED', 'x'"), /already exists/);
  await d.query(paper("b", ", data", ", 'x'"));
  await no(paper("c", ", state", ", 'AGAIN'"), /already exists/);
});

test("the other company's papers are not there, and none can be for its people", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    assert.equal(await app.employeePaper.count({ where: { employeeId: "other-person" } }), 0);
    await assert.rejects(app.employeeIdentity.create({ data: { employeeId: "other-person", consentText: "x", consentAt: new Date() } }), { code: "P2003" });
  } finally { await app.$disconnect(); }
});

test("the undo says how many people it concerns, is refused while there are any, and it can be applied again", opts, async () => {
  const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9t_employee_profile/undo.sql", "--url", d.url], d.url);
  await d.query(`UPDATE "EmployeePrivate" SET more = 'x' WHERE "employeeId" = 'home-person'`);
  for (const sql of EMPTY_EMPLOYEE_PAPERS) { assert.match(undo().out, /of [12] employees/); await d.query(sql); }
  const u = undo();
  assert.equal(u.code, 0, u.out);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
