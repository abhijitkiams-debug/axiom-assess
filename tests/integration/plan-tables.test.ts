// hiring-plan task 1: what the database itself holds about plans, moves and interview pictures, whatever the code does, and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_PLAN, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const round = (set: string) => `UPDATE "DriveRound" SET ${set} WHERE id = 'home-round'`;
const plan = (id: string, role: string, order: number, test: string | null = null) =>
  `INSERT INTO "PlanRound"(id, "roleId", "order", title, kind, "assessmentId") VALUES ('${id}', '${role}', ${order}, 'x', 'TEST', ${test ? `'${test}'` : "NULL"})`;
const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9j_hiring_plan/undo.sql", "--url", d.url], d.url);

test("a round from before the plan is decided by HR, and nobody is paused", opts, async () => {
  assert.deepEqual(await d.query(`SELECT moves, mark, minutes, days, proof, "interviewerIds" AS who FROM "DriveRound" WHERE id = 'home-job-round'`), [{ moves: null, mark: null, minutes: null, days: null, proof: null, who: null }]);
  assert.deepEqual(await d.query(`SELECT "movesPausedAt" AS p FROM "Drive" WHERE id = 'home-drive'`), [{ p: null }]);
  assert.deepEqual(await d.query(`SELECT "movesPausedAt" AS p, "keepAt" AS k, "linkById" AS l FROM "Application" WHERE id = 'home-application'`), [{ p: null, k: null, l: null }]);
});

test("a test that moves people by itself has a pass mark; the other settings stay in their range", opts, async () => {
  await no(round(`moves = 'PLAN'`), /DriveRound_moves_mark_check/);
  await no(round(`moves = 'SOMEONE'`), /DriveRound_moves_check/);
  await no(round(`mark = -1`), /DriveRound_mark_check/);
  await no(round(`days = 0`), /DriveRound_days_check/);
  await no(round(`minutes = 0`), /DriveRound_minutes_check/);
  await d.query(round(`moves = 'PLAN', mark = 60, days = 3`));
  await no(`UPDATE "PlanRound" SET moves = 'PLAN', mark = NULL WHERE id = 'home-plan-round'`, /PlanRound_moves_mark_check/);
  await no(plan("twice", "home-role", 1), /PlanRound_roleId_order_key|already exists/);
  await no(`UPDATE "Application" SET "keepAt" = now(), "keepText" = NULL WHERE id = 'home-application'`, /Application_keep_check/);
});

test("a deleted test leaves the plan with a round to fix; a deleted interview takes its picture along", opts, async () => {
  await d.query(`INSERT INTO "Assessment"(id, title, "createdById", "durationMinutes", "questionCount", "categoryMix", "difficultyMix", "startsAt", "endsAt", proctoring, "updatedAt") VALUES ('gone', 'x', 'home-admin', 30, 1, '{}', '{}', now(), now(), '{}', now())`);
  await d.query(plan("orphan", "home-role", 2, "gone"));
  await d.query(`DELETE FROM "Assessment" WHERE id = 'gone'`);
  assert.deepEqual(await d.query(`SELECT "assessmentId" AS a FROM "PlanRound" WHERE id = 'orphan'`), [{ a: null }]);
  await no(`INSERT INTO "InterviewProof"("bookingId", type, size, data) VALUES ('home-booking', 'jpg', 1, 'x')`, /InterviewProof_pkey|already exists/);
  await no(`UPDATE "InterviewProof" SET type = 'png' WHERE "bookingId" = 'home-booking'`, /InterviewProof_type_check/);
  await no(`UPDATE "InterviewProof" SET size = 1048577 WHERE "bookingId" = 'home-booking'`, /InterviewProof_size_check/);
  await d.query(`DELETE FROM "InterviewBooking" WHERE id = 'home-booking'`);
  assert.deepEqual(await d.query(`SELECT "bookingId" FROM "InterviewProof" ORDER BY 1`), [{ bookingId: "other-booking" }]);
});

test("links stay inside the company, and the other company's plans and pictures are not there", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    for (const sql of [plan("a", "other-role", 5), plan("b", "home-role", 5, "other-test"), `INSERT INTO "InterviewProof"("bookingId", type, size, data) VALUES ('other-booking', 'jpg', 1, 'x')`])
      await assert.rejects(app.$executeRawUnsafe(sql), /not found in this company/, sql);
    assert.equal(await app.planRound.count({ where: { companyId: "other" } }), 0);
    assert.equal(await app.interviewProof.count(), 0);
  } finally { await app.$disconnect(); }
});

test("the way back is refused while there is something to lose, takes only what this release added, and can be run again; links HR made before are marked", opts, async () => {
  assert.match(undo().out, /plans, moves by the plan, kept details or interview pictures exist/);
  await d.query(`DELETE FROM "PlanRound"`);
  await d.query(`DELETE FROM "InterviewProof"`);
  assert.match(undo().out, /plans, moves by the plan/, "a round that moves people is enough");
  for (const sql of EMPTY_PLAN) await d.query(sql);
  const before = await d.query(`SELECT count(*)::int AS n FROM "DriveRound"`);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT 1 FROM information_schema.columns WHERE table_name IN ('PlanRound', 'InterviewProof') OR (table_schema = 'public' AND column_name IN ('moves', 'movesPausedAt', 'rule', 'mark', 'keepAt', 'keepText', 'linkById', 'proof', 'interviewerIds') AND table_name NOT IN ('FieldException', 'FormField'))`), []); // their "rule" came with releases 24 and 35
  assert.deepEqual(await d.query(`SELECT count(*)::int AS n FROM "DriveRound"`), before);
  await d.query(`INSERT INTO "AuditLog"(id, "actorId", action, entity, "entityId") VALUES ('relinked', 'home-hr', 'application.link', 'application', 'home-application')`);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
  assert.deepEqual(await d.query(`SELECT id, "linkById" AS l FROM "Application" WHERE "linkById" IS NOT NULL`), [{ id: "home-application", l: "home-hr" }]);
});
