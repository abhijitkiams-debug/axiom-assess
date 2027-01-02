// apply-page task 1: what the database itself refuses about the form, and the way back to the release before.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_FORM, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);

test("a job's facts and somebody's kind hold only what can be true", opts, async () => {
  for (const [set, why] of [["takes = 'X'", /takes_check/], ["\"yearsFrom\" = 7, \"yearsTo\" = 6", /years_check/], ["\"yearsTo\" = 61", /years_check/], ["\"workMode\" = 'X'", /workMode_check/]] as const) await no(`UPDATE "Opening" SET ${set} WHERE id = 'home-opening'`, why);
  await d.query(`UPDATE "Opening" SET "yearsFrom" = 3, "yearsTo" = NULL WHERE id = 'home-opening'`);
  await no(`UPDATE "Application" SET kind = 'X' WHERE id = 'home-application'`, /kind_check/);
  await no(`UPDATE "Prospect" SET kind = 'X' WHERE id = 'home-prospect'`, /kind_check/);
});

test("a field is set once for the company and once for a job, and a question has its words and its kind", opts, async () => {
  const add = (id: string, key: string, more = "", values = "") => `INSERT INTO "FormField"(id, key, rule${more}) VALUES ('${id}', '${key}', 'OFF'${values})`;
  await d.query(add("a", "projects"));
  await no(add("b", "projects"), /already exists/);
  await d.query(add("c", "projects", `, "openingId"`, ", 'home-opening'"));
  await no(add("e", "projects", `, "openingId"`, ", 'home-opening'"), /already exists/);
  await no(add("f", "q", ", words", ", 'Why?'"), /question_check/);
  await no(add("g", "q", ", asks", ", 'X'"), /asks_check/);
});

test("the other company's form is not there, and a field can't be for its job", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    assert.equal(await app.formField.count({ where: { id: { startsWith: "other" } } }), 0);
    await assert.rejects(app.formField.create({ data: { key: "skills", rule: "OFF", openingId: "other-opening" } }), { code: "P2003" });
  } finally { await app.$disconnect(); }
});

test("the undo is refused while there is something to lose, and it can be applied again", opts, async () => {
  const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9s_apply_form/undo.sql", "--url", d.url], d.url);
  const people = await d.query(`SELECT count(*)::int AS n FROM "Application"`);
  for (const sql of EMPTY_FORM) { assert.match(undo().out, /answers to the form/); await d.query(sql); }
  const u = undo();
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT count(*)::int AS n FROM "Application"`), people);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
