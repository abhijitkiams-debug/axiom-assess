// time-and-exit task 20: what the database itself holds about attendance, whatever the code does, and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_ATTENDANCE, hasTestDb, prismaCli } from "../helpers/test-db";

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

test("the same mark is kept once, and a mark is never changed or taken away", opts, async () => {
  const mark = (id: string, key: string, more = `'IN', 'APP'`) => `INSERT INTO "Mark"(id, "employeeId", at, key, way, source) VALUES ('${id}', 'home-person', '2026-06-02 04:00', '${key}', ${more})`;
  await d.query(mark("m1", "k1"));
  await no(mark("m2", "k1"), /employeeId/);
  await no(mark("m3", "k3", `'UP', 'APP'`), /Mark_way_check/);
  await no(mark("m4", "k4", `NULL, 'APP'`), /Mark_way_check/); // only a file may leave it out
  await no(mark("m5", "k5", `'IN', 'FAX'`), /Mark_source_check/);
  await no(`UPDATE "Mark" SET at = now() WHERE id = 'm1'`, /mark cannot be changed/);
  await no(`UPDATE "Mark" SET "employeeId" = 'home-boss' WHERE id = 'm1'`, /mark cannot be changed/);
  await no(`DELETE FROM "Mark" WHERE id = 'm1'`, /mark cannot be deleted/);
});

test("where a mark was made can go without the mark", opts, async () => {
  assert.ok((await d.query(`DELETE FROM "MarkPlace" WHERE "markId" = 'home-mark' RETURNING id`)).length);
  assert.deepEqual(await d.query(`SELECT place FROM "Mark" WHERE id = 'home-mark'`), [{ place: "SITE" }]);
});

test("a closed sheet takes no change by any route, and no day is added to it later", opts, async () => {
  for (const c of [d, { query: (sql: string) => app.$queryRawUnsafe(sql) }]) {
    await assert.rejects(c.query(`UPDATE "Sheet" SET "closedById" = 'x' WHERE id = 'home-sheet'`), /closed sheet cannot be changed/);
    await assert.rejects(c.query(`DELETE FROM "Sheet" WHERE id = 'home-sheet'`), /closed sheet cannot be changed/);
    await assert.rejects(c.query(`UPDATE "SheetDay" SET present = 0, absent = 100 WHERE "sheetId" = 'home-sheet'`), /closed sheet cannot be changed/);
    await assert.rejects(c.query(`DELETE FROM "SheetDay" WHERE "sheetId" = 'home-sheet'`), /closed sheet cannot be changed/);
    await assert.rejects(c.query(`INSERT INTO "SheetDay"("sheetId", "employeeId", day, state, present) VALUES ('home-sheet', 'home-boss', '2026-05-04', 'PRESENT', 100)`), /closed sheet cannot be changed/);
  }
  await no(`INSERT INTO "Sheet"(id, "entityId", month, "closedById") VALUES ('again', 'home-entity', '2026-05-01', 'x')`, /entityId/);
  await no(`INSERT INTO "Sheet"(id, "entityId", month, "closedById") VALUES ('mid', 'home-entity', '2026-06-02', 'x')`, /Sheet_month_check/);
  const day = (what: string) => `DO $$ BEGIN INSERT INTO "Sheet"(id, "entityId", month, "closedById") VALUES ('new', 'home-entity', '2026-06-01', 'x'); INSERT INTO "SheetDay"("sheetId", "employeeId", day, state, present, absent, "onLeave", off, holiday) VALUES ('new', 'home-person', '2026-06-01', ${what}); END $$`;
  await no(day(`'PRESENT', 50, 0, 0, 0, 0`), /SheetDay_whole_check/); // every day adds up to one
  await no(day(`'NONE', 100, 0, 0, 0, 0`), /SheetDay_whole_check/);
  await no(day(`'INCOMPLETE', 100, 0, 0, 0, 0`), /SheetDay_state_check/);
  await d.query(day(`'HALF', 50, 50, 0, 0, 0`));
});

test("rules, shifts, sites and corrections hold together", opts, async () => {
  const shift = (from: number, to: number, rest = 0) => `INSERT INTO "Shift"(id, name, "startsAt", "endsAt", "breakMinutes") VALUES ('s${from}${to}', 's${from}${to}', ${from}, ${to}, ${rest})`;
  await d.query(shift(1320, 360, 30)); // 22:00 to 06:00
  await no(shift(540, 540), /Shift_(times|break)_check/);
  await no(shift(540, 1500), /Shift_times_check/);
  await no(shift(540, 600, 60), /Shift_break_check/);
  await no(`INSERT INTO "AttendanceRule"(id, "groupId", way, "startsOn") VALUES ('r', 'home-group', 'EYES', '2026-01-01')`, /AttendanceRule_way_check/);
  await no(`INSERT INTO "AttendanceRule"(id, "groupId", way, "startsOn", "endsOn") VALUES ('r', 'home-group', 'APP', '2026-01-02', '2026-01-01')`, /AttendanceRule_dates_check/);
  await no(`INSERT INTO "Site"(id, name, lat, lng, metres) VALUES ('p', 'p', 91, 0, 100)`, /Site_point_check/);
  const fix = (id: string, more: string, cols = `kind, "inAt", "outAt"`) => `INSERT INTO "DayFix"(id, "employeeId", day, reason, "createdById", ${cols}) VALUES ('${id}', 'home-person', '2026-06-03', 'r', 'x', ${more})`;
  await d.query(fix("f1", `'TIMES', 540, 1080`));
  await no(fix("f2", `'TIMES', 540, 1080`), /employeeId/); // one at a time waits for an answer
  await no(fix("f3", `'TIMES', 540, 500`), /DayFix_what_check/);
  await no(fix("f4", `'TIMES', NULL, NULL`), /DayFix_what_check/);
  await no(fix("f5", `'COUNT', 40`, `kind, amount`), /DayFix_what_check/);
  await no(fix("f6", `'LIEU', 100`, `kind, amount`), /DayFix_what_check/); // names its kind of leave
  await no(`UPDATE "DayFix" SET state = 'DECLINED', "answeredById" = 'x', "answeredAt" = now() WHERE id = 'f1'`, /DayFix_answer_check/);
});

test("links stay inside the company, and the other company's attendance is not there", opts, async () => {
  const count = async (t: string) => Number((await app.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "${t}" WHERE "companyId" = 'other'`))[0].n);
  for (const t of ["AttendanceRule", "Shift", "Site", "Mark", "MarkPlace", "DayFix", "Sheet", "SheetDay"]) assert.equal(await count(t), 0, t);
  await assert.rejects(app.$executeRawUnsafe(`INSERT INTO "Mark"(id, "employeeId", key, way, source, at) VALUES ('x', 'other-person', 'x', 'IN', 'APP', now())`), /not found in this company/);
  await assert.rejects(app.$executeRawUnsafe(`INSERT INTO "Sheet"(id, "entityId", month, "closedById") VALUES ('x', 'other-entity', '2026-01-01', 'x')`), /not found in this company/);
  await assert.rejects(app.$executeRawUnsafe(`UPDATE "AttendanceRule" SET "shiftId" = 'other-shift'`), /not found in this company/);
});

test("undo is refused while there are marks or closed months, then takes only what this release added, and it can be run again", opts, async () => {
  const undo = (name = "9d_attendance") => prismaCli(["db", "execute", "--file", `prisma/migrations/${name}/undo.sql`, "--url", d.url], d.url);
  assert.match(undo().out, /marks, corrections or closed months exist/);
  await d.query(EMPTY_ATTENDANCE);
  assert.equal(undo("9e_rosters").code, 0, "rosters (9e) go first");
  const u = undo();
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT tablename::text AS t FROM pg_tables WHERE tablename IN ('Mark', 'Shift', 'SheetDay')`), []);
  assert.equal((await d.query(`SELECT id FROM "LeaveRule"`)).length, 2, "leave stays");
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
  assert.equal((await d.query(`SELECT id FROM "Mark"`)).length, 0);
});
