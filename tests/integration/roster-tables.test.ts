// time-and-exit task 28: what the database itself holds about rosters, swaps and overtime, whatever the code does, and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { EMPTY_ATTENDANCE, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const sql of companyRows("home")) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);

test("a roster day is one per person and day, and a day off has no shift", opts, async () => {
  const day = (on: string, work: number, shift = "NULL") => `INSERT INTO "RosterDay"("employeeId", day, work, "shiftId") VALUES ('home-boss', '${on}', ${work}, ${shift})`;
  await d.query(day("2026-07-01", 2, "'home-shift'"));
  await no(day("2026-07-01", 0), /employeeId/);
  await no(day("2026-07-02", 0, "'home-shift'"), /RosterDay_work_check/);
  await no(day("2026-07-02", 3), /RosterDay_work_check/);
});

test("one swap at a time is asked for a day, never with oneself", opts, async () => {
  const swap = (id: string, a: string, b: string, state = "ASKED") => `INSERT INTO "Swap"(id, "fromId", "toId", day, state) VALUES ('${id}', '${a}', '${b}', '2026-07-01', '${state}')`;
  await d.query(swap("w1", "home-boss", "home-person"));
  await no(swap("w2", "home-boss", "home-person"), /fromId/);
  await d.query(swap("w3", "home-boss", "home-person", "CANCELLED"));
  await no(swap("w4", "home-boss", "home-boss", "CANCELLED"), /Swap_two_check/);
  await no(swap("w5", "home-boss", "home-person", "DONE"), /Swap_state_check/);
  await no(`UPDATE "Swap" SET state = 'APPROVED' WHERE id = 'w1'`, /Swap_answer_check/);
});

test("overtime is answered once a day, by someone, and a sheet's is never below zero", opts, async () => {
  const row = (day: string, minutes: number, state = "APPROVED") => `INSERT INTO "Overtime"("employeeId", day, minutes, state, "answeredById") VALUES ('home-boss', '${day}', ${minutes}, '${state}', 'home-admin')`;
  await d.query(row("2026-07-01", 90));
  await no(row("2026-07-01", 60), /employeeId/);
  await no(row("2026-07-02", 0), /Overtime_minutes_check/);
  await no(row("2026-07-02", 60, "WAITING"), /Overtime_state_check/);
  await no(`DO $$ BEGIN INSERT INTO "Sheet"(id, "entityId", month, "closedById") VALUES ('new', 'home-entity', '2026-06-01', 'x'); INSERT INTO "SheetDay"("sheetId", "employeeId", day, state, present, overtime) VALUES ('new', 'home-person', '2026-06-01', 'PRESENT', 100, -1); END $$`, /SheetDay_overtime_check/);
});

test("the way back is refused while there is something to lose, takes only what this release added, and it can be run again", opts, async () => {
  const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9e_rosters/undo.sql", "--url", d.url], d.url);
  assert.match(undo().out, /published rosters, swaps or overtime exist/);
  await d.query(EMPTY_ATTENDANCE);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT tablename::text AS t FROM pg_tables WHERE tablename IN ('RosterDay', 'Swap', 'Overtime')`), []);
  assert.deepEqual(await d.query(`SELECT column_name::text AS c FROM information_schema.columns WHERE table_name = 'SheetDay' AND column_name = 'overtime'`), []);
  assert.equal((await d.query(`SELECT id FROM "Shift"`)).length, 1, "shifts stay");
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
