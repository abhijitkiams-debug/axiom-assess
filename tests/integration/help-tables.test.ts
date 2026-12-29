// run-the-day task 14: what the database itself holds about the helpdesk, whatever the code does, and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_HELP, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const entry = (id: string, seq: number, step: string, text: string | null, desk: string | null = null) =>
  `INSERT INTO "HelpEntry"(id, "questionId", seq, step, text, "deskId", "on", "createdById") VALUES ('${id}', 'home-help', ${seq}, '${step}', ${text ? `'${text}'` : "NULL"}, ${desk ? `'${desk}'` : "NULL"}, '2026-03-03', 'home-hr')`;

test("a kind of question belongs to a desk, has one to thirty days, and a name once at its desk", opts, async () => {
  const kind = (id: string, name: string, days: number, desk = "home-desk") => `INSERT INTO "HelpKind"(id, "deskId", name, days) VALUES ('${id}', '${desk}', '${name}', ${days})`;
  await no(kind("k1", "A", 0), /HelpKind_days_check/);
  await no(kind("k1", "A", 31), /HelpKind_days_check/);
  await no(kind("k1", "homemark PAY question", 1), /HelpKind_name_key|name/);
  await no(kind("k1", "A", 1, "nowhere"), /not found in this company|foreign key/);
  await no(`DELETE FROM "HelpKind" WHERE id = 'home-help-kind'`, /foreign key/);
  await no(`DELETE FROM "Desk" WHERE id = 'home-desk'`, /foreign key/);
});

test("what was said stays as it was said, in its order", opts, async () => {
  await no(`UPDATE "HelpEntry" SET text = 'changed' WHERE id = 'home-help-asked'`, /cannot be changed/);
  await no(`UPDATE "HelpEntry" SET step = 'REPLY', "deskId" = NULL WHERE id = 'home-help-note'`, /cannot be changed/);
  await no(`DELETE FROM "HelpEntry" WHERE id = 'home-help-note'`, /cannot be changed/);
  await no(`UPDATE "HelpFile" SET data = 'x' WHERE id = 'home-help-file'`, /cannot be changed/);
  await no(`DELETE FROM "HelpFile" WHERE id = 'home-help-file'`, /cannot be changed/);
  await no(entry("e", 3, "SAID", "x"), /questionId|unique/);
  await no(entry("e", 5, "SAID", "x"), /next in its question/);
  await no(entry("e", 4, "SHOUTED", "x"), /HelpEntry_step_check/);
  await no(entry("e", 4, "SAID", null), /HelpEntry_text_check/);
  await no(entry("e", 4, "NOTE", "x"), /HelpEntry_deskId_check/);
  await no(entry("e", 4, "REPLY", "x", "home-desk"), /HelpEntry_deskId_check/);
  await d.query(entry("e", 4, "SAID", "x"));
});

test("closed says when, how long it took and whether it was late; open says none of it", opts, async () => {
  await no(`UPDATE "HelpQuestion" SET state = 'CLOSED' WHERE id = 'home-help'`, /HelpQuestion_closed_check/);
  await no(`UPDATE "HelpQuestion" SET late = true WHERE id = 'home-help'`, /HelpQuestion_closed_check/);
  await no(`UPDATE "HelpQuestion" SET state = 'LOST' WHERE id = 'home-help'`, /HelpQuestion_(state|closed)_check/);
});

test("the same form sent twice is one question, and who asked or answers can't be deleted", opts, async () => {
  await no(`INSERT INTO "HelpQuestion"(id, "askerId", "kindId", subject, "askedOn", days, "formKey") VALUES ('q2', 'home-person', 'home-help-kind', 'x', '2026-03-02', 2, 'home-key')`, /formKey/);
  for (const who of ["person", "boss"]) await no(`DELETE FROM "Employee" WHERE id = 'home-${who}'`, /foreign key|violates/);
});

test("only a closed question goes, and everything said goes with it", opts, async () => {
  await no(`DELETE FROM "HelpQuestion" WHERE id = 'home-help'`, /still open/);
  await d.query(`UPDATE "HelpQuestion" SET state = 'CLOSED', "closedOn" = '2026-03-03', took = 1, late = false WHERE id = 'home-help'`);
  await d.query(`DELETE FROM "HelpQuestion" WHERE id = 'home-help'`);
  assert.deepEqual(await d.query(`SELECT id FROM "HelpEntry" WHERE "questionId" = 'home-help' UNION ALL SELECT id FROM "HelpFile" WHERE "entryId" = 'home-help-asked'`), []);
});

test("links stay inside the company, and the other company's questions are not there", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    const refused = (sql: string) => assert.rejects(app.$executeRawUnsafe(sql), /not found in this company/, sql);
    await refused(`INSERT INTO "HelpKind"(id, "deskId", name, days) VALUES ('x', 'other-desk', 'x', 1)`);
    await refused(`INSERT INTO "HelpKind"(id, "deskId", name, days, "firstId") VALUES ('x', 'home-desk', 'x', 1, 'other-boss')`);
    await refused(`INSERT INTO "HelpQuestion"(id, "askerId", "kindId", subject, "askedOn", days, "formKey") VALUES ('x', 'other-person', 'home-help-kind', 'x', '2026-03-02', 2, 'x')`);
    await refused(`INSERT INTO "HelpQuestion"(id, "askerId", "kindId", subject, "askedOn", days, "formKey") VALUES ('x', 'home-person', 'other-help-kind', 'x', '2026-03-02', 2, 'x')`);
    await refused(`INSERT INTO "HelpEntry"(id, "questionId", seq, step, text, "on", "createdById") VALUES ('x', 'other-help', 4, 'SAID', 'x', '2026-03-03', 'home-hr')`);
    await refused(`INSERT INTO "HelpFile"(id, "entryId", n, name, type, size, data) VALUES ('x', 'other-help-asked', 2, 'x', 'pdf', 1, 'x')`);
    assert.deepEqual([await app.helpKind.count(), await app.helpQuestion.count(), await app.helpEntry.count(), await app.helpFile.count()], [1, 0, 0, 0]);
  } finally { await app.$disconnect(); }
});

test("the way back is refused while there are questions, takes only what this release added, and it can be run again", opts, async () => {
  const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9h_helpdesk/undo.sql", "--url", d.url], d.url);
  assert.match(undo().out, /questions for a desk exist/, "the other company still has one");
  await d.query(EMPTY_HELP);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT tablename::text AS t FROM pg_tables WHERE tablename LIKE 'Help%'`), []);
  assert.equal((await d.query(`SELECT id FROM "Desk" WHERE id = 'home-desk'`)).length, 1, "desks stay");
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
