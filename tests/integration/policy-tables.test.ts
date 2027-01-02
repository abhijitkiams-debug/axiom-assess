// run-the-day task 1: what the database itself holds about company policies, acceptances and letters, whatever the code does, and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_POLICIES, EMPTY_STORY, hasTestDb, prismaCli, EMPTY_ROLES } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const version = (id: string, number: number, more = "", values = "") =>
  `INSERT INTO "PolicyVersion"(id, "policyId", number, body, sha256, "startsOn", "createdById", "updatedAt"${more}) VALUES ('${id}', 'home-company-policy', ${number}, 'Text', 'abc', '2026-01-01', 'home-hr', now()${values})`;

test("a policy has one draft at a time, and is never empty", opts, async () => {
  await d.query(version("v2", 2));
  await no(version("v3", 3), /policyId/);
  await no(version("v1", 1, `, "publishedAt", "publishedById"`, ", now(), 'home-hr'"), /number/);
  await no(`UPDATE "PolicyVersion" SET body = '' WHERE id = 'v2'`, /PolicyVersion_holds_check/);
  await no(`UPDATE "PolicyVersion" SET "fileName" = 'a.pdf' WHERE id = 'v2'`, /PolicyVersion_holds_check/);
  await no(`UPDATE "PolicyVersion" SET days = 0 WHERE id = 'v2'`, /PolicyVersion_days_check/);
  await no(`UPDATE "PolicyVersion" SET "publishedAt" = now() WHERE id = 'v2'`, /PolicyVersion_published_check/);
  await d.query(`UPDATE "PolicyVersion" SET body = 'Better' WHERE id = 'v2'`);
});

test("a published version can't be changed or deleted, nor its policy", opts, async () => {
  await no(`UPDATE "PolicyVersion" SET body = 'Other' WHERE id = 'home-policy-version'`, /published policy cannot be changed/);
  await no(`UPDATE "PolicyVersion" SET "publishedAt" = NULL, "publishedById" = NULL WHERE id = 'home-policy-version'`, /published policy cannot be changed/);
  await no(`DELETE FROM "PolicyVersion" WHERE id = 'home-policy-version'`, /published policy cannot be changed/);
  await no(`DELETE FROM "CompanyPolicy" WHERE id = 'home-company-policy'`, /published policy cannot be changed|violates foreign key|PolicyVersion/);
});

test("an acceptance is of a published version, of exactly its text, once each time someone works here, and stays as it is", opts, async () => {
  const accept = (id: string, v: string, sha: string, who = "person", period = "person-period") =>
    `INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way) VALUES ('${id}', '${v}', 'home-${who}', 'home-${period}', '${sha}', '2026-02-01', 'SIGNED_IN')`;
  await no(accept("a1", "home-policy-version", "home-sha"), /versionId/);
  await no(accept("a2", "v2", "abc"), /not the published text/);
  await no(accept("a3", "home-policy-version", "other", "boss", "boss-period"), /not the published text/);
  await no(accept("a4", "home-policy-version", "home-sha", "boss"), /not their time here/);
  await no(`UPDATE "PolicyAcceptance" SET "acceptedOn" = '2020-01-01'`, /acceptance cannot be changed/);
  await no(`DELETE FROM "PolicyAcceptance"`, /acceptance cannot be deleted/);
  await no(`INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way) VALUES ('a6', 'home-policy-version', 'home-boss', 'home-boss-period', 'home-sha', '2026-02-01', 'PAPER')`, /PolicyAcceptance_paper_check/);
});

test("links stay inside the company, and the other company's policies are not there", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    const accept = (v: string, who: string, period: string) => app.$executeRawUnsafe(`INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way) VALUES ('x', '${v}', '${who}', '${period}', 'home-sha', '2026-02-01', 'SIGNED_IN')`);
    await assert.rejects(accept("other-policy-version", "home-boss", "home-boss-period"), /not found in this company/);
    await assert.rejects(accept("home-policy-version", "other-boss", "home-boss-period"), /not found in this company/);
    await assert.rejects(accept("home-policy-version", "home-boss", "other-boss-period"), /not found in this company/);
    await assert.rejects(app.$executeRawUnsafe(version("x", 9).replace("home-company-policy", "other-company-policy")), /not found in this company/);
    assert.deepEqual([await app.companyPolicy.count(), await app.policyAcceptance.count(), await app.letterRequest.count(), await app.letterCount.count()], [1, 1, 1, 1]);
  } finally { await app.$disconnect(); }
});

test("one open request for each kind of letter, one person's number for a letter, and only letters on request can be asked for", opts, async () => {
  const ask = (id: string, state = "WAITING") => `INSERT INTO "LetterRequest"(id, "employeeId", "templateId", state) VALUES ('${id}', 'home-person', 'home-general-template', '${state}')`;
  await no(ask("r2"), /employeeId/);
  await no(ask("r3", "DONE"), /LetterRequest_answer_check/);
  await no(`UPDATE "LetterTemplate" SET askable = true WHERE id = 'home-template'`, /LetterTemplate_askable_check/);
  await no(`UPDATE "EmployeeFile" SET number = '2026-00001' WHERE id = 'home-employee-file'`, /number/);
  await no(`UPDATE "EmployeeFile" SET purpose = 'GENERAL', "exitId" = 'home-exit' WHERE id = 'home-employee-file'`, /EmployeeFile_purpose_check/);
  assert.equal((await d.query(`SELECT id FROM "EmployeeFile" WHERE number = '2026-00001'`)).length, 2, "each company counts for itself");
});

test("the way back is refused while there is something to lose, takes only what this release added, and it can be run again", opts, async () => {
  const undo = (name = "9f_policies") => prismaCli(["db", "execute", "--file", `prisma/migrations/${name}/undo.sql`, "--url", d.url], d.url);
  for (const sql of EMPTY_STORY) await d.query(sql);
  for (const sql of EMPTY_ROLES) await d.query(sql);
  assert.equal(undo("9q_roles").code, 0, "roles (9q) come after it");
  assert.equal(undo("9p_story").code, 0, "the timeline (9p) comes after it");
  assert.match(undo().out, /published policies, letters or requests for one exist/);
  for (const sql of EMPTY_POLICIES) await d.query(sql);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT tablename::text AS t FROM pg_tables WHERE tablename IN ('CompanyPolicy', 'PolicyVersion', 'PolicyAcceptance', 'LetterRequest', 'LetterCount')`), []);
  assert.deepEqual(await d.query(`SELECT column_name::text AS c FROM information_schema.columns WHERE (table_name, column_name) IN (('EmployeeFile', 'number'), ('LetterTemplate', 'askable'))`), []);
  assert.equal((await d.query(`SELECT id FROM "EmployeeFile" WHERE id = 'home-employee-file'`)).length, 1, "letters stay");
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
