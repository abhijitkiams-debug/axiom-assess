// hrms-foundation release 3: the database hides every other company's records, whatever the query says (AC-A2, DESIGN section 1).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { appUrl, EMPTY_AGENT, EMPTY_EMPLOYEE_PAPERS, EMPTY_FORM, EMPTY_PROSPECTS, EMPTY_ROLES, EMPTY_ASSETS, EMPTY_CHART, EMPTY_HELP, EMPTY_ATTENDANCE, EMPTY_FIELD_OFFERS, EMPTY_MANDATES, EMPTY_PAPERS, EMPTY_PLAN, EMPTY_POLICIES, EMPTY_STORY, EMPTY_TIMES, hasTestDb, prismaCli, run, testDb, type TestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const NUMBERS = readFileSync("scripts/numbers.sql", "utf8");
const SHARED = ["RateLimit", "PilotRequest", "Company", "_prisma_migrations"];
/** In an order they can be emptied in. */
const EMPLOYEE_TABLES = ["EmploymentChange", "EmploymentPeriod", "EmployeePrivate", "EmployeeAccess", "Employee", "LeaveRule", "LeaveType", "LeavePolicy", "WorkPattern", "Holiday", "OrgItem", "PeopleGroup", "ImportMapping", "ImportBatch"];
const OFFER_TABLES = ["Offer", "OfferVersion", "OfferFile", "LetterTemplate", "Joining", "JoiningTask"];
const LEAVE_TABLES = ["PatternFor", "HolidayPick", "LeaveRequest", "LeaveDay", "LeaveEntry", "LeaveFile"]; // the rest are among the employee ones, for their order
const EXIT_TABLES = ["Probation", "EmployeeFile", "ExitTask", "Exit"];
const ATTENDANCE_TABLES = ["Shift", "AttendanceRule", "Site", "Mark", "MarkPlace", "DayFix", "Sheet", "SheetDay", "RosterDay", "Swap", "Overtime"];
const POLICY_TABLES = ["LetterCount", "CompanyPolicy", "PolicyVersion", "PolicyAcceptance", "LetterRequest"];
const ASSET_TABLES = ["Desk", "DeskMember", "AssetKind", "Asset", "AssetEntry"];
const HELP_TABLES = ["HelpKind", "HelpQuestion", "HelpEntry", "HelpFile"];
const CHART_TABLES = ["EmployeePhoto"];
const PLAN_TABLES = ["PlanRound", "InterviewProof", "InterviewHours"];
const MANDATE_TABLES = ["FieldException", "FieldDetail", "Mandate", "FieldItem"];
const FIELD_OFFER_TABLES = ["OfferPay", "FirstVisit", "Replacement"];
const PAPER_TABLES = ["FieldIdentity", "Paper", "Pack"];
const AGENT_TABLES = ["AgentAsk", "AgentMessage", "WorkReminder"];
const ROLE_TABLES = ["StaffRole", "StaffAccess", "OpeningPerson"];
const PROSPECT_TABLES = ["ProspectFile", "Prospect", "FormField", "EmployeePaper", "EmployeeIdentity", "EmployeeProfile"];
const KEPT = ["AssetEntry", "HelpEntry", "HelpFile", "Mark", "Sheet", "SheetDay", "PolicyVersion", "PolicyAcceptance"];
const OPENING_TABLES = ["Referral", "ApplicationFile", "Application", "Opening"];

let d: TestDb, tables: string[];
const clients = new Map<string, PrismaClient>(); // one per company, shared by the tests
const connect = async (company: string | null, extra?: string) => {
  const key = `${company}|${extra}`;
  if (!clients.has(key)) clients.set(key, new PrismaClient({ datasourceUrl: await appUrl(d, company, extra) }));
  return clients.get(key)!;
};
const count = async (c: PrismaClient, sql: string) => Number((await c.$queryRawUnsafe<{ n: bigint }[]>(sql))[0].n);
const ownerCount = async (sql: string) => Number((await d.query<{ n: bigint }>(sql))[0].n);

async function twoCompanies() {
  const x = await testDb();
  const r = run("node", ["scripts/migrate.mjs"], x.url);
  assert.equal(r.code, 0, r.out);
  await x.query(`INSERT INTO "Company"(id, name, slug) VALUES ('other', 'Other', 'other')`);
  for (const sql of [...companyRows("home"), ...companyRows("other")]) await x.query(sql);
  return x;
}
before(async () => {
  if (!hasTestDb) return;
  d = await twoCompanies();
  tables = (await d.query<{ t: string }>(`SELECT tablename::text AS t FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`)).map((x) => x.t).filter((t) => !SHARED.includes(t));
});
after(async () => { for (const c of clients.values()) await c.$disconnect(); await d?.drop(); });

test("the fixture covers every company table", opts, async () => {
  assert.equal(tables.length, 113, "3 for employees' papers, 1 for the application form, 2 for people with no job yet, 27 tables, SupportAccess, 9 for employees, 6 for offers, 4 for openings, 11 for leave, 4 for probation and exit, 8 for attendance, 3 for rosters, 5 for policies and letters, 5 for desks and items, 4 for the helpdesk, 1 for photos 2 for the hiring plan and 1 for interview hours, 4 for mandates, 3 for field offers, 3 for papers, 3 for the agent, 3 for roles");
  for (const t of tables) for (const c of ["home", "other"]) assert.ok(await ownerCount(`SELECT count(*) AS n FROM "${t}" WHERE "companyId" = '${c}'`) > 0, `${t} has a ${c} row`);
});

test("each company sees all of its own rows and none of the other's, in every table", opts, async () => {
  for (const [me, them] of [["home", "other"], ["other", "home"]]) {
    const c = await connect(me);
    for (const t of tables) {
      assert.equal(await count(c, `SELECT count(*) AS n FROM "${t}" WHERE "companyId" = '${them}'`), 0, `${me} reads ${them}'s ${t}`);
      assert.equal(await count(c, `SELECT count(*) AS n FROM "${t}"`), await ownerCount(`SELECT count(*) AS n FROM "${t}" WHERE "companyId" = '${me}'`), `${me} sees all of its own ${t}`);
    }
  }
});

test("with no company known, every table is empty", opts, async () => {
  for (const c of [await connect(null), await connect("")]) for (const t of tables) assert.equal(await count(c, `SELECT count(*) AS n FROM "${t}"`), 0, t);
});

test("another company's rows cannot be changed, deleted or moved, in any table", opts, async () => {
  const before = await d.query(NUMBERS);
  const c = await connect("other");
  for (const t of tables) {
    assert.equal(await c.$executeRawUnsafe(`UPDATE "${t}" SET "companyId" = "companyId" WHERE "companyId" = 'home'`), 0, `update ${t}`);
    assert.equal(await c.$executeRawUnsafe(`DELETE FROM "${t}" WHERE "companyId" = 'home'`), 0, `delete ${t}`);
    await assert.rejects(c.$executeRawUnsafe(`UPDATE "${t}" SET "companyId" = 'home'`), /row-level security|cannot be changed/, `move a ${t} row into another company`);
  }
  assert.deepEqual(await d.query(NUMBERS), before);
});

test("a new row lands in the caller's company, and is refused for another or for none", opts, async () => {
  const c = await connect("other");
  const made = await c.college.create({ data: { name: "New", code: "NEW" } });
  assert.equal(made.companyId, "other");
  await assert.rejects(c.college.create({ data: { name: "New", code: "NEW2", companyId: "home" } }), /row-level security/);
  await assert.rejects((await connect(null)).college.create({ data: { name: "New", code: "NEW3" } }), /row-level security/);
  await c.college.delete({ where: { id: made.id } });
});

test("every link to another company's record is refused, and the same link inside the company works", opts, async () => {
  const links = await d.query<{ child: string; col: string; parent: string; key: string }>(`
    SELECT ch.relname::text AS child, a.attname::text AS col, p.relname::text AS parent, k.attname::text AS key FROM pg_constraint c
    JOIN pg_class ch ON ch.oid = c.conrelid JOIN pg_class p ON p.oid = c.confrelid
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1] JOIN pg_attribute k ON k.attrelid = c.confrelid AND k.attnum = c.confkey[1]
    WHERE c.contype = 'f' AND ch.relname <> 'SupportAccess'`);
  assert.equal(links.length, 189, "3 for employees' papers, 1 for the application form, 1 for a resume of somebody with no job yet, 37, 11 for employees, 19 for offers, 12 for openings, 20 for leave, 6 for exits, 11 for attendance, 5 for rosters, 8 for policies and letters, 12 for desks and items, 9 for the helpdesk, 2 for the organisation chart 3 for the hiring plan and 1 for interview hours, 11 for mandates, 7 for field offers, 2 for papers, 4 for the agent, 4 for roles");
  const c = await connect("home");
  for (const l of links) {
    const [theirs] = await d.query<{ k: string }>(`SELECT "${l.key}" AS k FROM "${l.parent}" WHERE "companyId" = 'other' LIMIT 1`);
    await assert.rejects(c.$executeRawUnsafe(`UPDATE "${l.child}" SET "${l.col}" = '${theirs.k}'`), /not found in this company|cannot be changed/, `${l.child}.${l.col}`);
    if (KEPT.includes(l.child)) continue; // nothing may change these; their links on insert are in attendance-, policy-, asset- and help-tables.test.ts
    assert.ok(await c.$executeRawUnsafe(`UPDATE "${l.child}" SET "${l.col}" = "${l.col}"`) > 0, `${l.child}.${l.col} to its own record`);
  }
  await assert.rejects(c.user.create({ data: { name: "x", role: "CANDIDATE", passwordHash: "x", collegeId: "other-college" } }), { code: "P2003" }, "on insert too: the plain link would let it through");
});

test("a temporary table cannot stand in for a real one to pass another company's record", opts, async () => {
  const c = await connect("home");
  await assert.rejects(c.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`CREATE TEMP TABLE "College" (id text) ON COMMIT DROP`);
    await tx.$executeRawUnsafe(`INSERT INTO pg_temp."College" VALUES ('other-college')`);
    await tx.$executeRawUnsafe(`UPDATE public."User" SET "collegeId" = 'other-college' WHERE id = 'home-student'`);
  }), /not found in this company/);
});

test("a read-only connection reads and cannot write", opts, async () => {
  const c = await connect("home", "-c default_transaction_read_only=on");
  assert.ok(await c.user.count() > 0);
  await assert.rejects(c.college.create({ data: { name: "New", code: "NEW4" } }), /read-only transaction/);
});

test("the company list: a company sees itself, a connection without one sees all, nobody can write", opts, async () => {
  assert.deepEqual((await (await connect("other")).company.findMany()).map((x) => x.id), ["other"]);
  const sys = await connect(null);
  assert.deepEqual((await sys.company.findMany({ orderBy: { id: "asc" } })).map((x) => x.id), ["home", "other"]);
  for (const c of [sys, await connect("other")]) {
    await assert.rejects(c.$executeRawUnsafe(`UPDATE "Company" SET status = 'ACTIVE'`), /permission denied/);
    await assert.rejects(c.$executeRawUnsafe(`INSERT INTO "Company"(id, name, slug) VALUES ('x', 'x', 'x')`), /permission denied/);
  }
});

test("anyone may leave a pilot request; only our company can read them", opts, async () => {
  const sys = await connect(null);
  await sys.pilotRequest.createMany({ data: { name: "A", email: "a@example.test", organisation: "Org", orgType: "COMPANY" } });
  assert.equal(await sys.pilotRequest.count(), 0);
  assert.equal(await (await connect("other")).pilotRequest.count(), 0);
  assert.equal(await (await connect("home")).pilotRequest.count(), 1);
});

test("a certificate code or share token gives its company and nothing else", opts, async () => {
  const sys = await connect(null);
  const ask = async (fn: string, v: string) => (await sys.$queryRawUnsafe<{ c: string | null }[]>(`SELECT ${fn}($1) AS c`, v))[0].c;
  assert.equal(await ask("app_company_of_certificate", "BBBB2222"), "other");
  assert.equal(await ask("app_company_of_certificate", "AAAA1111"), "home");
  assert.equal(await ask("app_company_of_certificate", "NOPE"), null);
  assert.equal(await ask("app_company_of_share", "other-share-token-000000000000"), "other");
  assert.equal(await ask("app_company_of_share", ""), null);
});

test("the app's login cannot switch the lock off or change the structure", opts, async () => {
  const c = await connect("home");
  for (const sql of [`ALTER TABLE "User" DISABLE ROW LEVEL SECURITY`, `DROP POLICY company ON "User"`, `ALTER TABLE "User" DISABLE TRIGGER ALL`, `TRUNCATE "User"`, `CREATE TABLE x (id int)`, `SELECT * FROM _prisma_migrations`, `SET ROLE postgres`, `SET session_replication_role = 'replica'`]) {
    await assert.rejects(c.$executeRawUnsafe(sql), /permission denied|must be owner/, sql);
  }
  assert.ok(await count(c, `SELECT nextval('dsa_variant_seq') AS n`) > 0, "it can still take the next variant");
});

test("release 2 keeps working on the locked database with its old login, and rows it writes are ours", opts, async () => {
  const x = await testDb();
  try {
    assert.equal(run("node", ["scripts/migrate.mjs"], x.url).code, 0);
    const dir = mkdtempSync(join(tmpdir(), "axiom-release2-"));
    cpSync("prisma/migrations", join(dir, "migrations"), { recursive: true, filter: (p) => !/migrations\/(?![0-2]_)\d+[a-z]?_/.test(p) });
    cpSync("prisma/migrations/0_init/schema.prisma", join(dir, "schema.prisma"));
    const back = prismaCli(["migrate", "deploy", "--schema", join(dir, "schema.prisma")], x.url);
    rmSync(dir, { recursive: true });
    assert.equal(back.code, 0, back.out);
    for (const sql of companyRows("home")) await x.query(sql);
    // Its one raw INSERT that names no company (src/lib/engine/dsa-server.ts).
    await x.query(`INSERT INTO "CandidateVariant"(id, "userId", variant, source) VALUES ('v2', 'home-student2', 2, 'AUTO')`);
    assert.deepEqual(await x.query(`SELECT "companyId" AS c FROM "CandidateVariant" WHERE id = 'v2'`), [{ c: "home" }]);
  } finally { await x.drop(); }
});

test("undo removes the lock, changes no data, and it can be applied again", opts, async () => {
  const x = await twoCompanies();
  const undo = (name = "3_lock") => prismaCli(["db", "execute", "--file", `prisma/migrations/${name}/undo.sql`, "--url", x.url], x.url);
  try {
    assert.match(undo("9t_employee_profile").out, /of 2 employees/, "refused while there is somebody's paper");
    for (const sql of EMPTY_EMPLOYEE_PAPERS) await x.query(sql);
    assert.equal(undo("9t_employee_profile").code, 0);
    assert.match(undo("9s_apply_form").out, /answers to the form/, "refused while there are answers");
    for (const sql of EMPTY_FORM) await x.query(sql);
    assert.equal(undo("9s_apply_form").code, 0);
    assert.match(undo("9r_prospects").out, /people with no job yet/, "refused while there is one");
    for (const sql of EMPTY_PROSPECTS) await x.query(sql);
    assert.equal(undo("9r_prospects").code, 0);
    assert.match(undo("9q_roles").out, /company's own roles exist/, "refused while there is a role");
    for (const sql of EMPTY_ROLES) await x.query(sql);
    assert.equal(undo("9q_roles").code, 0);
    assert.match(undo("9p_story").out, /promotions or added documents exist/, "refused while there is a promotion");
    for (const sql of EMPTY_STORY) await x.query(sql);
    assert.equal(undo("9p_story").code, 0);
    assert.match(undo("9o_agent").out, /the agent's records or work numbers exist/, "refused while there is a message");
    await x.query(EMPTY_AGENT);
    assert.equal(undo("9o_agent").code, 0);
    assert.match(undo("9n_papers").out, /consents, papers, packs or mandates/, "refused while there is a paper");
    for (const sql of EMPTY_PAPERS) await x.query(sql);
    assert.equal(undo("9n_papers").code, 0);
    assert.match(undo("9m_field_offers").out, /salaries offered, off-role people, first visits or replacements exist/, "refused while there is pay");
    for (const sql of EMPTY_FIELD_OFFERS) await x.query(sql);
    assert.equal(undo("9m_field_offers").code, 0);
    assert.match(undo("9l_mandates").out, /recruiters, mandates or their lists exist/, "refused while there is a mandate");
    for (const sql of EMPTY_MANDATES) await x.query(sql);
    assert.equal(undo("9l_mandates").code, 0);
    assert.match(undo("9k_interview_times").out, /held times, interviewers' hours or arranged interviews exist/, "refused while there are hours");
    for (const sql of EMPTY_TIMES) await x.query(sql);
    assert.equal(undo("9k_interview_times").code, 0);
    assert.match(undo("9j_hiring_plan").out, /plans, moves by the plan, kept details or interview pictures exist/, "refused while there is a plan");
    for (const sql of EMPTY_PLAN) await x.query(sql);
    assert.equal(undo("9j_hiring_plan").code, 0);
    assert.match(undo("9i_org_chart").out, /photos or heads of departments exist/, "refused while there is a photo");
    for (const sql of EMPTY_CHART) await x.query(sql);
    assert.equal(undo("9i_org_chart").code, 0);
    assert.match(undo("9h_helpdesk").out, /questions for a desk exist/, "refused while there are questions");
    await x.query(EMPTY_HELP);
    assert.equal(undo("9h_helpdesk").code, 0);
    assert.match(undo("9g_assets").out, /items, or tasks for a desk, exist/, "refused while there are items");
    for (const sql of EMPTY_ASSETS) await x.query(sql);
    assert.equal(undo("9g_assets").code, 0);
    assert.match(undo("9f_policies").out, /published policies, letters or requests for one exist/, "refused while there are policies");
    for (const sql of EMPTY_POLICIES) await x.query(sql);
    assert.equal(undo("9f_policies").code, 0);
    assert.match(undo("9e_rosters").out, /published rosters, swaps or overtime exist/, "refused while there are rosters");
    assert.match(undo("9d_attendance").out, /marks, corrections or closed months exist/, "refused while there are marks");
    await x.query(EMPTY_ATTENDANCE);
    assert.notEqual(undo("9d_attendance").code, 0, "rosters (9e) have to be undone first");
    assert.equal(undo("9e_rosters").code, 0);
    assert.equal(undo("9d_attendance").code, 0);
    assert.match(undo("9c_exit").out, /exits, probations or letters exist/, "refused while there are exits");
    for (const t of EXIT_TABLES) await x.query(`DELETE FROM "${t}"`);
    assert.equal(undo("9c_exit").code, 0);
    assert.match(undo("7_offers").out, /offers or letter templates exist/, "refused while there are offers");
    assert.match(undo("8_joining").out, /joining details, documents or tasks exist/, "and while someone is joining");
    await x.query(`UPDATE "Offer" SET state = 'WITHDRAWN', "endedAt" = now()`);
    for (const t of ["Offer", "LetterTemplate"]) await x.query(`DELETE FROM "${t}"`);
    assert.notEqual(undo("7_offers").code, 0, "joining (8) has to be undone first");
    assert.equal(undo("8_joining").code, 0);
    assert.equal(undo("7_offers").code, 0);
    const people = undo("4_people");
    assert.notEqual(people.code, 0, "refused while there are employees");
    assert.match(people.out, /employee records exist/);
    assert.match(undo("5_moving_in").out, /imports exist/, "the same for imports");
    assert.match(undo("6_everyone").out, /employee sign-ins exist/, "and for employees who sign in");
    assert.match(undo("9_openings").out, /openings exist/, "and for openings");
    assert.match(undo("9a_referrals").out, /people were referred/, "and for referrals");
    assert.match(undo("9b_leave").out, /leave has been recorded/, "and for leave");
    for (const t of OPENING_TABLES) await x.query(`DELETE FROM "${t}"`);
    assert.notEqual(undo("9_openings").code, 0, "referrals (9a) have to be undone first");
    assert.equal(undo("9a_referrals").code, 0);
    assert.equal(undo("9_openings").code, 0);
    for (const t of EMPLOYEE_TABLES) await x.query(`DELETE FROM "${t}"`);
    assert.equal(undo("9b_leave").code, 0, "nobody's leave is left");
    await x.query(`DELETE FROM "User" WHERE role = 'EMPLOYEE'`);
    assert.equal(undo("6_everyone").code, 0);
    assert.match(undo("4_people").out, /undo 5_moving_in first/);
    assert.equal(undo("5_moving_in").code, 0);
    assert.equal(undo("4_people").code, 0);
    const u = undo();
    assert.notEqual(u.code, 0, "refused while another company exists");
    assert.match(u.out, /another company/i);
    for (const t of ["Assessment", "Drive", "Question", "Subject", "User", "College", "JobRole", "EmailLog", "AuditLog", "Setting", "SupportAccess"]) await x.query(`DELETE FROM "${t}" WHERE "companyId" = 'other'`);
    await x.query(`DELETE FROM "Company" WHERE id = 'other'`);
    const ours = await x.query(NUMBERS);
    const again = undo();
    assert.equal(again.code, 0, again.out);
    assert.deepEqual(await x.query(NUMBERS), ours);
    assert.deepEqual(await x.query(`SELECT policyname::text FROM pg_policies UNION ALL SELECT tgname::text FROM pg_trigger WHERE NOT tgisinternal UNION ALL SELECT proname::text FROM pg_proc WHERE pronamespace = 'public'::regnamespace`), []);
    assert.deepEqual(await x.query(`SELECT DISTINCT column_default::text AS d FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'companyId' AND table_name <> 'SupportAccess'`), [{ d: "'home'::text" }]);
    const r = run("node", ["scripts/migrate.mjs"], x.url);
    assert.equal(r.code, 0, r.out);
    const now = await x.query<{ table: string; rows: number }>(NUMBERS);
    assert.deepEqual(now.filter((t) => ![...EMPLOYEE_TABLES, ...OFFER_TABLES, ...OPENING_TABLES, ...LEAVE_TABLES, ...EXIT_TABLES, ...ATTENDANCE_TABLES, ...POLICY_TABLES, ...ASSET_TABLES, ...HELP_TABLES, ...CHART_TABLES, ...PLAN_TABLES, ...MANDATE_TABLES, ...FIELD_OFFER_TABLES, ...PAPER_TABLES, ...AGENT_TABLES, ...ROLE_TABLES, ...PROSPECT_TABLES].includes(t.table)), ours);
    assert.ok(now.filter((t) => [...EMPLOYEE_TABLES, ...OFFER_TABLES, ...OPENING_TABLES, ...LEAVE_TABLES, ...EXIT_TABLES, ...ATTENDANCE_TABLES, ...POLICY_TABLES, ...ASSET_TABLES, ...HELP_TABLES, ...CHART_TABLES, ...PLAN_TABLES, ...MANDATE_TABLES, ...FIELD_OFFER_TABLES, ...PAPER_TABLES, ...AGENT_TABLES, ...ROLE_TABLES, ...PROSPECT_TABLES].includes(t.table)).every((t) => t.rows === 0));
  } finally { await x.drop(); }
});
