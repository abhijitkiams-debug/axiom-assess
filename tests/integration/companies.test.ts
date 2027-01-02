// hrms-foundation release 2: every record is marked as ours, nothing else changes, and it can be undone.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { hasTestDb, prismaCli, run, testDb, type TestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const migrate = (url: string) => run("node", ["scripts/migrate.mjs"], url);
const NUMBERS = readFileSync("scripts/numbers.sql", "utf8");
/** Tables later releases add. Left out while empty, so a before and after comparison still lines up. */
const LATER = ["EmployeeProfile", "EmployeeIdentity", "EmployeePaper", "EmploymentChange", "EmploymentPeriod", "EmployeePrivate", "EmployeeAccess", "Employee", "OrgItem", "PeopleGroup", "ImportMapping", "Offer", "OfferVersion", "OfferFile", "LetterTemplate", "Joining", "JoiningTask", "ImportBatch", "Opening", "FormField", "Application", "ApplicationFile", "Referral",
  "WorkPattern", "PatternFor", "Holiday", "HolidayPick", "LeavePolicy", "LeaveType", "LeaveRule", "LeaveRequest", "LeaveDay", "LeaveEntry", "LeaveFile", "Probation", "Exit", "ExitTask", "EmployeeFile",
  "Shift", "AttendanceRule", "Site", "Mark", "MarkPlace", "DayFix", "Sheet", "SheetDay", "RosterDay", "Swap", "Overtime",
  "LetterCount", "CompanyPolicy", "PolicyVersion", "PolicyAcceptance", "LetterRequest", "Desk", "DeskMember", "AssetKind", "Asset", "AssetEntry", "HelpKind", "HelpQuestion", "HelpEntry", "HelpFile", "EmployeePhoto", "PlanRound", "InterviewProof", "InterviewHours", "Mandate", "FieldItem", "FieldDetail", "FieldException", "OfferPay", "FirstVisit", "Replacement", "FieldIdentity", "Paper", "Pack", "AgentAsk", "AgentMessage", "WorkReminder", "StaffRole", "StaffAccess", "OpeningPerson", "Prospect", "ProspectFile"];
const numbers = async (d: TestDb) => (await d.query<{ table: string; rows: number; elsewhere: number; hash: string }>(NUMBERS)).filter((t) => !LATER.includes(t.table) || t.rows > 0);

/** Release 1's files: its schema, and only its migrations. */
const release1 = mkdtempSync(join(tmpdir(), "axiom-release1-"));
cpSync("prisma/migrations", join(release1, "migrations"), { recursive: true, filter: (p) => !/migrations\/(?![01]_)\d+[a-z]?_/.test(p) });
cpSync("prisma/migrations/0_init/schema.prisma", join(release1, "schema.prisma"));
const startRelease1 = (url: string) => prismaCli(["migrate", "deploy", "--schema", join(release1, "schema.prisma")], url);

const dbs: TestDb[] = [];
after(async () => { for (const d of dbs) await d.drop(); rmSync(release1, { recursive: true }); });

/** A release 1 database with linked records. */
async function atRelease1() {
  const d = await testDb();
  dbs.push(d);
  const r = startRelease1(d.url);
  assert.equal(r.code, 0, r.out);
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('c1', 'First', 'ONE'), ('c2', 'Second', 'TWO')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "loginId", "collegeId") VALUES
    ('u1', 'Staff', 'HR', 'x', 'hr@example.test', NULL, NULL), ('u2', 'Student', 'CANDIDATE', 'x', NULL, 'ONE-1', 'c1')`);
  await d.query(`INSERT INTO "Assessment"(id, title, "createdById", "durationMinutes", "questionCount", "categoryMix", "difficultyMix", "startsAt", "endsAt", proctoring, "updatedAt")
    VALUES ('a1', 'Test', 'u1', 30, 10, '{}', '{}', now(), now(), '{}', now())`);
  await d.query(`INSERT INTO "Attempt"(id, "assessmentId", "candidateId", "deadlineAt", items, iq, "certificateCode") VALUES ('t1', 'a1', 'u2', now(), '[]', 110, 'ABC123')`);
  await d.query(`INSERT INTO "Setting"(key, value, "updatedAt") VALUES ('platform', '{}', now())`);
  return d;
}
const undo = (d: TestDb, name = "2_companies") => prismaCli(["db", "execute", "--file", `prisma/migrations/${name}/undo.sql`, "--url", d.url], d.url);
const structure = (d: TestDb) => d.query(`
  SELECT table_name::text AS t, column_name::text AS n, data_type || coalesce(column_default, '') || is_nullable AS def FROM information_schema.columns WHERE table_schema = 'public'
  UNION ALL SELECT tablename::text, indexname::text, indexdef FROM pg_indexes WHERE schemaname = 'public'
  UNION ALL SELECT conrelid::regclass::text, conname::text, pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
  UNION ALL SELECT '', typname::text, '' FROM pg_type WHERE typnamespace = 'public'::regnamespace AND typtype = 'e'
  ORDER BY 1, 2, 3`);

test("the numbers catch a deleted row and a changed score", opts, async () => {
  const d = await atRelease1();
  const before = await numbers(d);
  assert.deepEqual(await numbers(d), before, "stable when nothing changes");
  const changed = async () => { const now = await numbers(d); return before.filter((b, i) => JSON.stringify(b) !== JSON.stringify(now[i])).map((b) => b.table); };
  await d.query(`UPDATE "Attempt" SET iq = 111`);
  assert.deepEqual(await changed(), ["Attempt"]);
  await d.query(`UPDATE "Attempt" SET iq = 110`);
  assert.deepEqual(await changed(), []);
  await d.query(`DELETE FROM "College" WHERE id = 'c2'`);
  assert.deepEqual(await changed(), ["College"]);
  await d.query(`SELECT nextval('dsa_variant_seq')::int`);
  assert.deepEqual(await changed(), ["College", "dsa_variant_seq"]);
});

test("every record becomes ours and nothing else about it changes", opts, async () => {
  const d = await atRelease1();
  const before = await numbers(d);
  assert.equal(before.length, 29, "28 tables (not RateLimit) and the variant sequence");
  const r = migrate(d.url);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(await numbers(d), before);
  assert.ok(before.every((t) => t.elsewhere === 0));
  assert.deepEqual(await d.query(`SELECT id, slug, status::text FROM "Company"`), [{ id: "home", slug: "home", status: "ACTIVE" }]);
  const without = await d.query<{ t: string }>(`SELECT tablename::text AS t FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN
    (SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'companyId' AND is_nullable = 'NO')`);
  assert.deepEqual(without.map((x) => x.t).sort(), ["Company", "PilotRequest", "RateLimit", "_prisma_migrations"]);
  await d.query(`UPDATE "College" SET "companyId" = 'other' WHERE id = 'c2'`);
  assert.deepEqual((await numbers(d)).filter((t) => t.elsewhere > 0).map((t) => [t.table, t.elsewhere]), [["College", 1]], "a record elsewhere is counted");
});

test("the old rules still hold beside the new per-company ones", opts, async () => {
  const d = await atRelease1();
  assert.equal(migrate(d.url).code, 0);
  await assert.rejects(d.query(`INSERT INTO "College"(id, name, code, "companyId") VALUES ('c3', 'x', 'ONE', 'other')`), /unique|already exists/i);
  const keys = await d.query<{ i: string }>(`SELECT indexname::text AS i FROM pg_indexes WHERE schemaname = 'public' AND indexdef LIKE 'CREATE UNIQUE%("companyId", %'`);
  assert.deepEqual(keys.map((k) => k.i).sort(), ["College_companyId_code_key", "JobRole_companyId_name_key", "LeaveType_companyId_name_key", "Question_companyId_code_key", "Setting_companyId_key_key", "Subject_companyId_name_key", "User_companyId_email_key", "User_companyId_loginId_key",
    "Employee_companyId_number_key", "ImportMapping_companyId_name_key", "OrgItem_companyId_kind_name_key", "PeopleGroup_companyId_name_key", "LetterTemplate_companyId_name_key", "Shift_companyId_name_key", "Site_companyId_name_key",
    "CompanyPolicy_companyId_name_key", "EmployeeFile_companyId_number_key", "LetterCount_pkey", "Desk_companyId_name_key", "AssetKind_companyId_name_key", "Asset_tag_key", "FieldItem_name_key", "Mandate_companyId_number_key", "StaffRole_name_key", "Prospect_companyId_formKey_key", "FormField_companyId_openingId_key_key"].sort());
});

test("release 1 starts and writes on the new columns", opts, async () => {
  const d = await atRelease1();
  assert.equal(migrate(d.url).code, 0);
  const back = startRelease1(d.url);
  assert.equal(back.code, 0, back.out);
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('c3', 'By the old version', 'NEW')`);
  assert.deepEqual(await d.query(`SELECT "companyId" AS c FROM "College" WHERE id = 'c3'`), [{ c: "home" }]);
});

test("undo restores release 1 exactly, and it can be applied again", opts, async () => {
  const d = await atRelease1();
  const [before, shape] = [await numbers(d), await structure(d)];
  assert.equal(migrate(d.url).code, 0);
  assert.notEqual(undo(d).code, 0, "the lock (3) has to be undone first");
  assert.notEqual(undo(d, "3_lock").code, 0, "and the employee tables (4) before it");
  assert.equal(undo(d, "9t_employee_profile").code, 0);
  assert.equal(undo(d, "9s_apply_form").code, 0);
  assert.equal(undo(d, "9r_prospects").code, 0);
  assert.equal(undo(d, "9q_roles").code, 0);
  assert.equal(undo(d, "9o_agent").code, 0);
  assert.equal(undo(d, "9n_papers").code, 0);
  assert.equal(undo(d, "9m_field_offers").code, 0);
  assert.equal(undo(d, "9l_mandates").code, 0);
  assert.equal(undo(d, "9k_interview_times").code, 0);
  assert.equal(undo(d, "9j_hiring_plan").code, 0);
  assert.equal(undo(d, "9i_org_chart").code, 0);
  assert.equal(undo(d, "9h_helpdesk").code, 0);
  assert.equal(undo(d, "9g_assets").code, 0);
  assert.equal(undo(d, "9f_policies").code, 0);
  assert.equal(undo(d, "9e_rosters").code, 0);
  assert.equal(undo(d, "9d_attendance").code, 0);
  assert.equal(undo(d, "9c_exit").code, 0);
  assert.equal(undo(d, "9b_leave").code, 0);
  assert.equal(undo(d, "9a_referrals").code, 0);
  assert.equal(undo(d, "9_openings").code, 0);
  assert.equal(undo(d, "8_joining").code, 0);
  assert.equal(undo(d, "7_offers").code, 0);
  assert.equal(undo(d, "6_everyone").code, 0);
  assert.equal(undo(d, "5_moving_in").code, 0);
  assert.equal(undo(d, "4_people").code, 0);
  assert.equal(undo(d, "3_lock").code, 0);
  const u = undo(d);
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await structure(d), shape);
  assert.deepEqual(await numbers(d), before);
  assert.equal(startRelease1(d.url).code, 0, "release 1 starts after the undo");
  assert.equal(migrate(d.url).code, 0, "and forward again");
  assert.deepEqual(await numbers(d), before);
});

test("undo refuses once another company exists", opts, async () => {
  const d = await atRelease1();
  assert.equal(migrate(d.url).code, 0);
  await d.query(`INSERT INTO "Company"(id, name, slug) VALUES ('other', 'Other', 'other')`);
  const u = undo(d);
  assert.notEqual(u.code, 0);
  assert.match(u.out, /another company/i);
  assert.equal((await d.query(`SELECT "companyId" FROM "College"`)).length, 2, "the column is still there");
});

/** What Prisma leaves when the process dies after starting a migration and before recording that it finished. */
const markStarted = (d: TestDb) => d.query(`INSERT INTO _prisma_migrations(id, checksum, migration_name) VALUES ('m2', 'x', '2_companies')`);

test("killed before the change was saved: the next starts recover", opts, async () => {
  const d = await atRelease1();
  await markStarted(d);
  assert.notEqual(migrate(d.url).code, 0, "this start only clears the mark");
  assert.equal(startRelease1(d.url).code, 0, "release 1 starts");
  const r = migrate(d.url);
  assert.equal(r.code, 0, r.out);
});

test("killed after the change was saved: it counts as done, so no start applies it twice", opts, async () => {
  const d = await atRelease1();
  await markStarted(d);
  const sql = prismaCli(["db", "execute", "--file", "prisma/migrations/2_companies/migration.sql", "--url", d.url], d.url);
  assert.equal(sql.code, 0, sql.out);
  assert.equal(startRelease1(d.url).code, 0, "release 1 starts");
  const r = migrate(d.url);
  assert.equal(r.code, 0, r.out);
});

test("every migration from 2 on records itself inside its own transaction", () => {
  for (const name of readdirSync("prisma/migrations").filter((n) => /^\d+[a-z]?_/.test(n) && parseInt(n) >= 2)) {
    const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8").replace(/--.*$/gm, "");
    assert.match(sql, new RegExp(`UPDATE "_prisma_migrations" SET "finished_at" = now\\(\\)[^;]*'${name}'`), `${name} must mark itself finished`);
    assert.doesNotMatch(sql, /\b(COMMIT|ROLLBACK)\b|CONCURRENTLY/i, `${name} must stay one transaction`);
  }
});

test("busy tables stop the release within seconds in total, change nothing, and block no later start", opts, async () => {
  const d = await atRelease1();
  const [before, shape] = [await numbers(d), await structure(d)];
  // Two tables, freed one after the other, so a limit per table would add up. The server holds the locks: migrate() blocks this process.
  // The time counts from when the release starts to wait, however long the tool takes to start.
  const waits = `EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND relation IN ('"Assessment"'::regclass, '"Retest"'::regclass))`;
  const hold = (table: string, seconds: number) => {
    const c = new PrismaClient({ datasourceUrl: d.url });
    return c.$transaction([c.$executeRawUnsafe(`LOCK TABLE "${table}" IN ACCESS SHARE MODE`), c.$executeRawUnsafe(`DO $$ BEGIN FOR i IN 1..600 LOOP EXIT WHEN ${waits}; PERFORM pg_sleep(0.05); END LOOP; PERFORM pg_sleep(${seconds}); END $$`)]).finally(() => c.$disconnect());
  };
  const held = [hold("Assessment", 4), hold("Retest", 8)];
  while ((await d.query(`SELECT 1 FROM pg_locks WHERE relation IN ('"Assessment"'::regclass, '"Retest"'::regclass) AND mode = 'AccessShareLock' AND granted`)).length < 2) await new Promise((r) => setTimeout(r, 50));
  const r = migrate(d.url);
  assert.notEqual(r.code, 0, "4 s + 4 s of waiting is over the 5 s total");
  assert.match(r.out, /timeout/i);
  await Promise.all(held);
  assert.deepEqual(await structure(d), shape);
  assert.deepEqual(await numbers(d), before);
  const old = startRelease1(d.url);
  assert.equal(old.code, 0, `release 1 must still start: ${old.out}`);
  const again = migrate(d.url);
  assert.equal(again.code, 0, again.out);
});
