// experienced-candidates task 1: what the database itself refuses about somebody with no job yet, and the way back to the release before.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_FORM, EMPTY_PROSPECTS, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const prospect = (id: string, more: Record<string, string> = {}, c = "home") => {
  const x = { id: `'${id}'`, name: "'Ravi Menon'", email: "'ravi@example.test'", source: "'x'", '"consentText"': "'x'", '"consentAt"': "now()", '"addedById"': "'admin'", '"deleteOn"': "'2027-12-31'", '"formKey"': `'${id}-key'`, '"companyId"': `'${c}'`, ...more };
  return `INSERT INTO "Prospect"(${Object.keys(x).join(", ")}) VALUES (${Object.values(x).join(", ")})`;
};
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9r_prospects/undo.sql", "--url", d.url], d.url);

test("the facts hold only what can be true, and may all be empty", opts, async () => {
  await d.query(prospect("empty"));
  await d.query(prospect("full", { years: "60", company: "'Acme'", '"jobTitle"': "'Accountant'", city: "'Pune'", '"noticeDays"': "365" }));
  for (const bad of [{ years: "-1" }, { years: "60.1" }, { '"noticeDays"': "-1" }, { '"noticeDays"': "366" }] as Record<string, string>[]) await no(prospect("bad", bad), /_check/);
  await no(`UPDATE "Application" SET years = 61 WHERE id = 'home-application'`, /Application_years_check/);
  await no(`UPDATE "Application" SET "noticeDays" = 366 WHERE id = 'home-application'`, /Application_noticeDays_check/);
});

test("without an email or a phone nobody could be reached, and a form sent twice is one person", opts, async () => {
  await no(prospect("nobody", { email: "NULL" }), /Prospect_contact_check/);
  await d.query(prospect("phone", { email: "NULL", phone: "'98765 43210'" }));
  await no(prospect("again", { '"formKey"': "'phone-key'" }), /"formKey"\)=.*already exists/);
  await d.query(prospect("theirs", { '"formKey"': "'phone-key'" }, "other"));
});

test("the other company's are not there, and nothing links to them", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    assert.equal(await app.prospect.count({ where: { id: { in: ["theirs", "other-prospect"] } } }), 0);
    await assert.rejects(app.$executeRawUnsafe(`INSERT INTO "ProspectFile"("prospectId", name, type, size, sha256, data) VALUES ('theirs', 'x', 'pdf', 1, 'x', 'x')`), /not found in this company/);
  } finally { await app.$disconnect(); }
});

test("somebody deleted takes their resume along", opts, async () => {
  await d.query(`INSERT INTO "ProspectFile"("prospectId", name, type, size, sha256, data) VALUES ('full', 'x', 'pdf', 1, 'x', 'x')`);
  await d.query(`DELETE FROM "Prospect" WHERE id = 'full'`);
  assert.equal((await d.query(`SELECT 1 FROM "ProspectFile" WHERE "prospectId" = 'full'`)).length, 0);
});

test("the undo is refused while there is something to lose, and it can be applied again", opts, async () => {
  for (const sql of EMPTY_FORM) await d.query(sql);
  assert.equal(prismaCli(["db", "execute", "--file", "prisma/migrations/9s_apply_form/undo.sql", "--url", d.url], d.url).code, 0, "what release 35 added goes first");
  assert.match(undo().out, /people with no job yet/);
  await d.query(EMPTY_PROSPECTS[0]);
  assert.match(undo().out, /people with no job yet/, "the facts on an application would be lost too");
  await d.query(EMPTY_PROSPECTS[1]);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
  await d.query(prospect("back"));
});
