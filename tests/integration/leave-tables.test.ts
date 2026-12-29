// time-and-exit task 1: what the database itself holds about leave, whatever the code does, and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_ASSETS, EMPTY_HELP, EMPTY_ATTENDANCE, hasTestDb, prismaCli } from "../helpers/test-db";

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
const entry = (id: string, more: { amount?: number; kind?: string; key?: string } = {}) =>
  `INSERT INTO "LeaveEntry"(id, "employeeId", "typeId", year, amount, kind, "on", key) VALUES ('${id}', 'home-person', 'home-leave-type', '2026-01-01', ${more.amount ?? 100}, '${more.kind ?? "EARNED"}', '2026-01-01', ${more.key ? `'${more.key}'` : "NULL"})`;

test("half a day is on one leave only; the other half may be on another", opts, async () => {
  const half = (id: string, part: number) => `INSERT INTO "LeaveDay"(id, "requestId", "employeeId", "typeId", day, part) VALUES ('${id}', 'home-leave', 'home-person', 'home-leave-type', '2026-06-01', ${part})`;
  await no(half("again", 1), /employeeId/);
  await no(half("third", 3), /LeaveDay_part_check/);
  await d.query(half("second-half", 2));
});

test("the same grant counts once, and an entry is never edited or taken away", opts, async () => {
  await d.query(entry("grant", { key: "2026" }));
  await no(entry("grant2", { key: "2026" }), /key/);
  await no(entry("nothing", { amount: 0 }), /LeaveEntry_amount_check/);
  await no(entry("odd", { kind: "BONUS" }), /LeaveEntry_kind_check/);
  await no(`UPDATE "LeaveEntry" SET amount = 500 WHERE id = 'grant'`, /leave entry cannot be changed/);
  await no(`DELETE FROM "LeaveEntry" WHERE id = 'grant'`, /leave entry cannot be deleted/);
});

test("an answered request says who answered; a refusal says why", opts, async () => {
  const set = (what: string) => `UPDATE "LeaveRequest" SET ${what} WHERE id = 'home-leave'`;
  await no(set(`state = 'APPROVED'`), /LeaveRequest_answer_check/);
  await no(set(`state = 'DECLINED', "answeredById" = 'admin', "answeredAt" = now()`), /LeaveRequest_answer_check/);
  await no(set(`"toDay" = "fromDay" - 1`), /LeaveRequest_dates_check/);
  await no(set(`state = 'MAYBE'`), /LeaveRequest_state_check/);
});

test("a work pattern is one to six whole weeks that start on a Monday; one covers everyone", opts, async () => {
  const pattern = (id: string, days: string, on = "2026-01-05", all = false) => `INSERT INTO "WorkPattern"(id, name, "startsOn", days, "forAll") VALUES ('${id}', '${id}', '${on}', '{${days}}', ${all})`;
  await no(pattern("short", "2,2,2"), /WorkPattern_days_check/);
  await no(pattern("odd", "2,2,2,2,2,0,3"), /WorkPattern_days_check/);
  await no(pattern("long", Array(49).fill(2).join()), /WorkPattern_days_check/);
  await no(pattern("tuesday", "2,2,2,2,2,0,0", "2026-01-06"), /WorkPattern_start_check/);
  await d.query(pattern("all", "2,2,2,2,2,0,0", "2026-01-05", true));
  await no(pattern("all2", "2,2,2,2,2,0,0", "2026-01-05", true), /companyId/);
});

test("links stay inside the company, and the other company's leave is not there", opts, async () => {
  await assert.rejects(app.$executeRawUnsafe(`UPDATE "LeaveRequest" SET "employeeId" = 'other-person' WHERE id = 'home-leave'`), /not found in this company/);
  await assert.rejects(app.$executeRawUnsafe(`UPDATE "Holiday" SET "locationId" = 'other-location'`), /not found in this company/);
  assert.equal(await app.leaveRequest.count(), 1);
  assert.equal(await app.leaveFile.count(), 1);
});

test("undo is refused while there is leave, then takes only what this release added, and it can be run again", opts, async () => {
  const sql = (file: string) => prismaCli(["db", "execute", "--file", `prisma/migrations/9b_leave/${file}.sql`, "--url", d.url], d.url);
  assert.match(sql("undo").out, /leave has been recorded/);
  await d.query(EMPTY_ATTENDANCE);
  await d.query(EMPTY_HELP);
  for (const q of EMPTY_ASSETS) await d.query(q); // their history keeps its person
  for (const later of ["9e_rosters", "9d_attendance"]) assert.equal(prismaCli(["db", "execute", "--file", `prisma/migrations/${later}/undo.sql`, "--url", d.url], d.url).code, 0, `${later} goes first`);
  await d.query(`DELETE FROM "Employee" WHERE id IN ('home-person', 'other-person')`); // takes their leave along
  assert.deepEqual(await d.query(`SELECT 1 FROM "LeaveEntry"`), []);
  const people = await d.query(`SELECT count(*)::int AS n FROM "Employee"`);
  const un = sql("undo");
  assert.equal(un.code, 0, un.out);
  await no(`SELECT 1 FROM "LeaveType"`, /does not exist/);
  assert.deepEqual(await d.query(`SELECT count(*)::int AS n FROM "Employee"`), people);
  const again = sql("migration");
  assert.equal(again.code, 0, again.out);
});
