/** A throwaway Postgres database per test. TEST_DATABASE_URL must be a server used only for tests, with rights to create databases. */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const admin = process.env.TEST_DATABASE_URL;
export const hasTestDb = !!admin;

export type TestDb = { url: string; query: <T = Record<string, unknown>>(sql: string) => Promise<T[]>; drop: () => Promise<void> };

async function onServer(sql: string) {
  const c = new PrismaClient({ datasourceUrl: admin });
  try { await c.$executeRawUnsafe(sql); } finally { await c.$disconnect(); }
}

export async function testDb(): Promise<TestDb> {
  if (!admin) throw new Error("TEST_DATABASE_URL is not set");
  const name = `axiom_test_${randomBytes(6).toString("hex")}`;
  await onServer(`CREATE DATABASE "${name}"`);
  const u = new URL(admin);
  u.pathname = `/${name}`;
  const db = new PrismaClient({ datasourceUrl: u.toString() });
  return {
    url: u.toString(),
    query: <T,>(sql: string) => db.$queryRawUnsafe<T[]>(sql),
    drop: async () => { await db.$disconnect(); await onServer(`DROP DATABASE "${name}" WITH (FORCE)`); },
  };
}

export const APP_PASSWORD = "test-only-app-password-0123456789";

/** Logins are shared by the whole server and test files run side by side, so changes to one take turns. */
export async function loginTurn<T>(fn: () => T | Promise<T>): Promise<T> {
  const c = new PrismaClient({ datasourceUrl: admin });
  try {
    return await c.$transaction(async (tx) => { await tx.$executeRaw`SELECT pg_advisory_xact_lock(420001)`; return fn(); }, { timeout: 60_000, maxWait: 30_000 });
  } finally { await c.$disconnect(); }
}

let passwordSet: Promise<void> | undefined;

/** The app's own limited login on a migrated test database, as `company` (null: no company known). */
export async function appUrl(d: TestDb, company: string | null, extra = "") {
  await (passwordSet ??= loginTurn(() => onServer(`ALTER ROLE axiom_app LOGIN PASSWORD '${APP_PASSWORD}'`)));
  const u = new URL(d.url);
  u.username = "axiom_app";
  u.password = APP_PASSWORD;
  if (company !== null || extra) u.searchParams.set("options", `${company === null ? "" : `-c app.company=${company}`} ${extra}`.trim());
  return u.toString();
}

/** Runs a command against `url`; returns its exit code and combined output. */
export function run(cmd: string, args: string[], url: string) {
  const r = spawnSync(cmd, args, { env: { ...process.env, DATABASE_URL: url }, encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
export const prismaCli = (args: string[], url: string) => run("node_modules/.bin/prisma", args, url);

/** Empties what a release-14 database refuses to delete row by row (closed sheets), so that a test can go on to an undo. Test databases only. */
export const EMPTY_ATTENDANCE = `TRUNCATE "Mark", "MarkPlace", "DayFix", "Sheet", "SheetDay", "RosterDay", "Swap", "Overtime"`;
/** Empties what a release-16 database refuses to delete row by row (published policies, acceptances), so that a test can go on to an undo. */
export const EMPTY_POLICIES = [`TRUNCATE "PolicyAcceptance", "PolicyVersion", "CompanyPolicy", "LetterRequest", "LetterCount"`, `DELETE FROM "EmployeeFile" WHERE purpose = 'GENERAL'`, `UPDATE "EmployeeFile" SET number = NULL`, `DELETE FROM "LetterTemplate" WHERE purpose = 'GENERAL'`];
/** Empties what a release-18 database refuses to delete while it is open (questions), so that a test can go on to an undo. Test databases only. */
export const EMPTY_HELP = `TRUNCATE "HelpFile", "HelpEntry", "HelpQuestion"`;
/** Empties what a release-20 database refuses to lose (photos, heads of departments), so that a test can go on to an undo. Test databases only. */
export const EMPTY_CHART = [`TRUNCATE "EmployeePhoto"`, `UPDATE "OrgItem" SET "headId" = NULL`];
/** Empties what a release-21 database refuses to lose (plans, moves by the plan, kept details, interview pictures), so that a test can go on to an undo. Test databases only. */
export const EMPTY_PLAN = [`TRUNCATE "PlanRound", "InterviewProof"`, `UPDATE "DriveRound" SET moves = NULL`, `UPDATE "RoundDecision" SET rule = NULL`, `UPDATE "Application" SET "keepAt" = NULL, "keepText" = NULL`];
/** Empties what a release-22 database refuses to lose (hours, held times, arranged interviews), so that a test can go on to an undo. Test databases only. */
export const EMPTY_TIMES = [`TRUNCATE "InterviewHours"`, `UPDATE "InterviewBooking" SET status = 'CANCELLED' WHERE status = 'HELD'`, `UPDATE "InterviewBooking" SET "askedAt" = NULL, why = NULL`];
/** Empties what a release-24 database refuses to lose (mandates, their lists, recruiters), so that a test can go on to an undo. Test databases only. */
export const EMPTY_MANDATES = [`TRUNCATE "Mandate", "FieldItem", "FieldDetail", "FieldException"`, `UPDATE "User" SET role = 'VIEWER' WHERE role::text = 'RECRUITER'`];
/** Empties what a release-25 database refuses to lose (salaries offered, off-role people, first visits, replacements), so that a test can go on to an undo. Test databases only. */
export const EMPTY_FIELD_OFFERS = [`TRUNCATE "OfferPay", "FirstVisit", "Replacement"`, `ALTER TABLE "OfferVersion" DISABLE TRIGGER field_keep_employer`, `UPDATE "OfferVersion" SET "employerId" = NULL`, `ALTER TABLE "OfferVersion" ENABLE TRIGGER field_keep_employer`, `UPDATE "EmploymentPeriod" SET "employerId" = NULL`];
/** Empties what a release-26 database refuses to lose (consents, papers, packs), so that a test can go on to an undo. Test databases only. */
export const EMPTY_PAPERS = [`TRUNCATE "FieldIdentity", "Paper", "Pack"`, `UPDATE "Mandate" SET verification = false WHERE verification`];
/** Empties the agent's records (release 30), so that a test can go on to an undo. Test databases only. */
export const EMPTY_AGENT = `TRUNCATE "AgentAsk", "AgentMessage", "WorkReminder"`;
/** Empties a company's own roles (release 33), so that a test can go on to an undo. Test databases only. */
export const EMPTY_ROLES = [`DELETE FROM "OpeningPerson"`, `DELETE FROM "StaffAccess"`, `DELETE FROM "StaffRole"`, `UPDATE "User" SET role = 'VIEWER' WHERE role::text = 'STAFF'`];
/** Empties what a release-34 database refuses to lose (people with no job yet, facts about applicants), so that a test can go on to an undo. Test databases only. */
export const EMPTY_PROSPECTS = [`TRUNCATE "Prospect", "ProspectFile"`, `UPDATE "Application" SET years = NULL, company = NULL, "jobTitle" = NULL, city = NULL, "noticeDays" = NULL`];
/** Empties what a release-35 database refuses to lose (the form, its answers, facts about jobs), so that a test can go on to an undo. Test databases only. */
export const EMPTY_FORM = [`TRUNCATE "FormField"`, `UPDATE "Application" SET kind = NULL, profile = NULL, answers = NULL, "expectedPay" = NULL`, `UPDATE "Prospect" SET kind = NULL, profile = NULL, answers = NULL, "expectedPay" = NULL, "statusHash" = NULL`,
  `UPDATE "Opening" SET takes = NULL, "yearsFrom" = NULL, "yearsTo" = NULL, "workMode" = NULL, skills = '{}', education = NULL, "payShown" = NULL`];
/** Empties what a release-36 database refuses to lose (employees' About, identity, papers and further details), so that a test can go on to an undo. Test databases only. */
export const EMPTY_EMPLOYEE_PAPERS = [`TRUNCATE "EmployeeProfile"`, `TRUNCATE "EmployeeIdentity", "EmployeePaper"`, `UPDATE "EmployeePrivate" SET more = NULL`];
/** Empties what a release-31 database refuses to lose (promotions, added documents, promotion letters), so that a test can go on to an undo. Test databases only. */
export const EMPTY_STORY = [`UPDATE "EmploymentChange" SET promotion = false WHERE promotion`, `DELETE FROM "EmployeeFile" WHERE added OR purpose = 'PROMOTION'`, `DELETE FROM "LetterTemplate" WHERE purpose = 'PROMOTION'`];
/** Empties what a release-17 database refuses to delete row by row (the history of items), so that a test can go on to an undo. */
export const EMPTY_ASSETS = [`DELETE FROM "JoiningTask" WHERE owner = 'DESK'`, `DELETE FROM "ExitTask" WHERE owner = 'DESK'`, `TRUNCATE "AssetEntry", "Asset"`];
