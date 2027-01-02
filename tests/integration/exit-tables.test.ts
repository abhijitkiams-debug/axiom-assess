// time-and-exit task 12: what the database itself holds about probation and exits, leaving saved inside another save, and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { peopleWrite, setLeavingIn } from "../../src/lib/people/changes";
import { companyRows } from "../fixtures/company-rows";
import { asHome, peopleDb } from "../helpers/people";
import { appUrl, EMPTY_ASSETS, EMPTY_HELP, EMPTY_ATTENDANCE, EMPTY_POLICIES, EMPTY_STORY, hasTestDb, prismaCli, EMPTY_ROLES } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
let app: PrismaClient;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
  app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
});
after(async () => { await app?.$disconnect(); await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);

test("one open exit a person; an ended one makes room for the next", opts, async () => {
  const again = (id: string) => `INSERT INTO "Exit"(id, "periodId", kind, "createdById") VALUES ('${id}', 'home-person-period', 'DISMISSED', 'home-hr')`;
  await no(again("second"), /periodId/);
  const set = (what: string) => `UPDATE "Exit" SET ${what} WHERE id = 'home-exit'`;
  await no(set(`state = 'WITHDRAWN'`), /Exit_ended_check/);
  await d.query(set(`state = 'WITHDRAWN', "endedAt" = now(), "endedById" = 'home-hr'`));
  await d.query(again("second"));
  await no(set(`state = 'ASKED', "endedAt" = NULL, "endedById" = NULL`), /periodId/);
  await d.query(`DELETE FROM "Exit" WHERE id = 'second'`);
  await d.query(set(`state = 'ASKED', "endedAt" = NULL, "endedById" = NULL`));
});

test("an exit says what it is, who confirmed it, and who released its letters", opts, async () => {
  const set = (what: string) => `UPDATE "Exit" SET ${what} WHERE id = 'home-exit'`;
  await no(set(`kind = 'BORED'`), /Exit_kind_check/);
  await no(set(`state = 'GONE'`), /Exit_state_check/);
  await no(set(`state = 'CONFIRMED'`), /Exit_confirmed_check/);
  await no(set(`"lettersReleasedAt" = now()`), /Exit_released_check/);
  await no(`UPDATE "ExitTask" SET "ownerId" = NULL WHERE id = 'home-exit-task'`, /ExitTask_owner_check/);
  await no(`UPDATE "ExitTask" SET "doneAt" = now() WHERE id = 'home-exit-task'`, /ExitTask_done_check/);
});

test("one probation for each time someone works here; a decision says who and when", opts, async () => {
  await no(`INSERT INTO "Probation"(id, "periodId", "endsOn") VALUES ('p2', 'home-person-period', '2027-01-01')`, /periodId/);
  await no(`UPDATE "Probation" SET decision = 'CONFIRMED' WHERE id = 'home-probation'`, /Probation_decision_check/);
  await no(`UPDATE "Probation" SET view = 'MAYBE' WHERE id = 'home-probation'`, /Probation_view_check/);
  await no(`UPDATE "Probation" SET "decidedAt" = now(), "decidedById" = 'home-hr' WHERE id = 'home-probation'`, /Probation_decision_check/);
  await no(`UPDATE "Probation" SET view = NULL WHERE id = 'home-probation'`, /Probation_view_check/);
});

test("templates that were there are offer letters", opts, async () => {
  assert.deepEqual(await d.query(`SELECT purpose FROM "LetterTemplate" WHERE id = 'home-template'`), [{ purpose: "OFFER" }]);
  await no(`UPDATE "LetterTemplate" SET purpose = 'LOVE' WHERE id = 'home-template'`, /LetterTemplate_purpose_check/);
});

test("links stay inside the company, and the other company's exits are not there", opts, async () => {
  await assert.rejects(app.$executeRawUnsafe(`UPDATE "Exit" SET "periodId" = 'other-person-period' WHERE id = 'home-exit'`), /not found in this company/);
  await assert.rejects(app.$executeRawUnsafe(`UPDATE "ExitTask" SET "ownerId" = 'other-boss'`), /not found in this company/);
  await assert.rejects(app.$executeRawUnsafe(`UPDATE "EmployeeFile" SET "employeeId" = 'other-person'`), /not found in this company/);
  assert.deepEqual([await app.exit.count(), await app.exitTask.count(), await app.probation.count(), await app.employeeFile.count()], [1, 1, 1, 3]);
});

test("leaving saved inside another save goes with it, or not at all", opts, async () => {
  const actor = { id: "home-hr", today: "2026-12-25" }, x = { noticeFrom: "2026-12-26", lastDay: "2027-01-31", reason: "Resigned" };
  const row = () => d.query(`SELECT "lastDay"::text AS day, e.version FROM "EmploymentPeriod" p JOIN "Employee" e ON e.id = p."employeeId" WHERE e.id = 'home-next'`);
  const was = await row();
  await assert.rejects(asHome(() => peopleWrite(async (tx) => { await setLeavingIn(tx, actor, "home-next", 1, x); throw new Error("the rest failed"); })), /the rest failed/);
  assert.deepEqual(await row(), was);
  await asHome(() => peopleWrite((tx) => setLeavingIn(tx, actor, "home-next", 1, x)));
  assert.deepEqual(await row(), [{ day: "2027-01-31", version: 2 }]);
});

test("undo is refused while there is an exit, then takes only what this release added, and it can be run again", opts, async () => {
  const sql = (file: string, name = "9c_exit") => prismaCli(["db", "execute", "--file", `prisma/migrations/${name}/${file}.sql`, "--url", d.url], d.url);
  for (const q of EMPTY_STORY) await d.query(q);
  for (const sql of EMPTY_ROLES) await d.query(sql);
  assert.equal(sql("undo", "9q_roles").code, 0, "roles (9q) come after it");
  assert.equal(sql("undo", "9p_story").code, 0, "the timeline (9p) comes after it");
  await d.query(EMPTY_HELP);
  assert.equal(sql("undo", "9h_helpdesk").code, 0, "the helpdesk (9h) comes after it");
  for (const q of EMPTY_ASSETS) await d.query(q);
  assert.equal(sql("undo", "9g_assets").code, 0, "desks and items (9g) come after it");
  for (const q of EMPTY_POLICIES) await d.query(q);
  assert.equal(sql("undo", "9f_policies").code, 0, "policies and letters (9f) come after it");
  assert.match(sql("undo").out, /exits, probations or letters exist/);
  await d.query(EMPTY_ATTENDANCE);
  await d.query(`DELETE FROM "Employee" WHERE id IN ('home-person', 'other-person')`); // takes their exits along
  assert.deepEqual(await d.query(`SELECT 1 FROM "Exit"`), []);
  await d.query(`UPDATE "LetterTemplate" SET purpose = 'LEAVING' WHERE id = 'home-template'`);
  assert.match(sql("undo").out, /letter templates for employees exist/);
  await d.query(`UPDATE "LetterTemplate" SET purpose = 'OFFER' WHERE id = 'home-template'`);
  await d.query(`INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('exit.probation', '{"on":"2026-01-01"}', now(), 'home'), ('exit.terms', '[]', now(), 'home')`);
  const un = sql("undo");
  assert.equal(un.code, 0, un.out);
  await no(`SELECT 1 FROM "Exit"`, /does not exist/);
  assert.deepEqual(await d.query(`SELECT key FROM "Setting" WHERE key LIKE 'exit.%'`), [{ key: "exit.terms" }], "probation doesn't start by itself when this release comes back");
  await no(`SELECT purpose FROM "LetterTemplate"`, /does not exist/);
  assert.equal((await d.query(`SELECT 1 FROM "LetterTemplate"`)).length, 2);
  const again = sql("migration");
  assert.equal(again.code, 0, again.out);
});
