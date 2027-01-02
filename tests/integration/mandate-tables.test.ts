// field-hiring task 1 (AC-5, AC-7, AC-10): what the database itself refuses about mandates, and the way back to release 22.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_AGENT, EMPTY_ROLES, EMPTY_FIELD_OFFERS, EMPTY_MANDATES, EMPTY_PAPERS, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const file = (name: string, of = "9l_mandates") => prismaCli(["db", "execute", "--file", `prisma/migrations/${of}/${name}`, "--url", d.url], d.url);
const ask = (id: string, rule: string, by = "home-recruiter") => `INSERT INTO "FieldException"(id, "applicationId", rule, why, "askedById") VALUES ('${id}', 'home-field-application', '${rule}', 'x', '${by}')`;

test("one mandate for an opening, one number in a company, and every choice from its list", opts, async () => {
  const copy = (set: string) => `INSERT INTO "Mandate" SELECT (jsonb_populate_record(m, '${set}')).* FROM "Mandate" m WHERE id = 'home-mandate'`;
  await no(copy(`{"id":"x","number":99}`), /\("openingId"\)=.*already exists/);
  await no(copy(`{"id":"x","openingId":"home-opening"}`), /\("companyId", number\)=.*already exists/);
  await no(`UPDATE "Mandate" SET kind = 'OFFICE' WHERE id = 'home-mandate'`, /Mandate_kind_check/);
  await no(`UPDATE "Mandate" SET priority = 'SOON' WHERE id = 'home-mandate'`, /Mandate_priority_check/);
});

test("a city is in a state, and a name is on a list once, however it is typed", opts, async () => {
  await no(`INSERT INTO "FieldItem"(id, kind, name) VALUES ('x', 'CITY', 'Nowhere')`, /FieldItem_parent_check/);
  await no(`INSERT INTO "FieldItem"(id, kind, name, "parentId") VALUES ('x', 'LENDER', 'Y', 'home-state')`, /FieldItem_parent_check/);
  await no(`INSERT INTO "FieldItem"(id, kind, name) SELECT 'x', 'LENDER', upper(name) FROM "FieldItem" WHERE id = 'home-lender'`, /lower\(name\)\)=.*already exists/);
  await no(`DELETE FROM "FieldItem" WHERE id = 'home-lender'`, /Mandate_lenderId_fkey/);
});

test("nobody answers their own request, a yes has a last day, and the same thing is asked once at a time", opts, async () => {
  await d.query(ask("e1", "TIME:SOURCING"));
  await no(ask("e2", "TIME:SOURCING"), /\("applicationId", rule\)=.*already exists/);
  await no(`UPDATE "FieldException" SET yes = true, "answeredById" = 'home-recruiter', "answeredAt" = now(), until = current_date WHERE id = 'e1'`, /FieldException_own_check/);
  await no(`UPDATE "FieldException" SET yes = true, "answeredById" = 'home-hr', "answeredAt" = now() WHERE id = 'e1'`, /FieldException_answer_check/);
  await d.query(`UPDATE "FieldException" SET yes = true, "answeredById" = 'home-hr', "answeredAt" = now(), until = current_date WHERE id = 'e1'`);
  await d.query(ask("e2", "TIME:SOURCING"));
});

test("a mandate stays inside its company, and the other company's are not there", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    for (const [column, id] of [["lenderId", "other-lender"], ["cityId", "other-city"], ["assigneeId", "other-recruiter"]]) await assert.rejects(app.$executeRawUnsafe(`UPDATE "Mandate" SET "${column}" = '${id}' WHERE id = 'home-mandate'`), /not found in this company/);
    const theirs = { where: { companyId: "other" } };
    assert.deepEqual(await Promise.all([app.mandate.count(theirs), app.fieldItem.count(theirs), app.fieldDetail.count(theirs), app.fieldException.count(theirs)]), [0, 0, 0, 0]);
  } finally { await app.$disconnect(); }
});

test("someone deleted takes their details and exceptions with them", opts, async () => {
  await d.query(`INSERT INTO "Application"(id, "openingId", name, phone, source, "consentText", "consentAt") VALUES ('gone', 'home-field-opening', 'x', '9', 'x', 'x', now())`);
  await d.query(`INSERT INTO "FieldDetail"("applicationId", salary) VALUES ('gone', 'sealed')`);
  await d.query(`INSERT INTO "FieldException"(id, "applicationId", rule, why, "askedById") VALUES ('gone', 'gone', 'TIME:SOURCING', 'x', 'x')`);
  await d.query(`DELETE FROM "Application" WHERE id = 'gone'`);
  assert.deepEqual(await d.query(`SELECT 1 FROM "FieldDetail" WHERE "applicationId" = 'gone' UNION ALL SELECT 1 FROM "FieldException" WHERE id = 'gone'`), []);
});

test("going back: recruiters are switched off, mandates leave the public page; the undo is refused while there is something to lose, and can be run again", opts, async () => {
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('both', 'Both', 'RECRUITER', 'x')`);
  await d.query(`UPDATE "Employee" SET "userId" = 'both' WHERE id = 'home-boss'`);
  assert.match(file("undo.sql").out, /recruiters, mandates or their lists exist/);
  for (let i = 0; i < 2; i++) { const back = file("before-release-22.sql"); assert.equal(back.code, 0, back.out); }
  assert.deepEqual(await d.query(`SELECT role::text, active FROM "User" WHERE id = 'home-recruiter'`), [{ role: "VIEWER", active: false }]);
  assert.deepEqual(await d.query(`SELECT role::text, active FROM "User" WHERE id = 'both'`), [{ role: "EMPLOYEE", active: true }], "an employee keeps their own record");
  assert.deepEqual(await d.query(`SELECT state FROM "Opening" WHERE id IN ('home-field-opening', 'other-field-opening')`), [{ state: "PAUSED" }, { state: "PAUSED" }]);
  assert.deepEqual(await d.query(`SELECT jsonb_array_length(holds) AS n, holds->0->'to' AS open FROM "Mandate" WHERE id = 'home-mandate'`), [{ n: 1, open: null }]);
  assert.equal((await d.query(`SELECT 1 FROM "User" WHERE role::text = 'RECRUITER'`)).length, 0);
  await d.query(EMPTY_AGENT);
  for (const sql of EMPTY_ROLES) await d.query(sql);
  assert.equal(file("undo.sql", "9q_roles").code, 0);
  assert.equal(file("undo.sql", "9o_agent").code, 0);
  for (const sql of EMPTY_PAPERS) await d.query(sql);
  assert.equal(file("undo.sql", "9n_papers").code, 0);
  for (const sql of EMPTY_FIELD_OFFERS) await d.query(sql);
  assert.equal(file("undo.sql", "9m_field_offers").code, 0);
  for (const sql of EMPTY_MANDATES) await d.query(sql);
  const everyone = `SELECT id, role::text, active FROM "User" ORDER BY id`, people = await d.query(everyone), u = file("undo.sql");
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(everyone), people);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
