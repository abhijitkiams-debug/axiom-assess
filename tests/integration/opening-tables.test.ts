// openings task 2: what the database itself holds about openings and applications, whatever the code does, and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_AGENT, EMPTY_FORM, EMPTY_PROSPECTS, EMPTY_ROLES, EMPTY_FIELD_OFFERS, EMPTY_MANDATES, EMPTY_PAPERS, hasTestDb, prismaCli } from "../helpers/test-db";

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
const set = (what: string) => `UPDATE "Application" SET ${what} WHERE id = 'home-application'`;

test("a job opens only with a description and a place, and has at least one seat", opts, async () => {
  const opening = (what: string) => `UPDATE "Opening" SET ${what} WHERE id = 'home-opening'`;
  await no(opening(`description = ''`), /Opening_open_check/);
  await no(opening(`"locationId" = NULL`), /Opening_open_check/);
  await no(opening(`state = 'SOMETHING'`), /Opening_state_check/);
  await no(opening(`places = 0`), /Opening_places_check/);
  await no(opening(`"employmentType" = 'OTHER'`), /Opening_type_check/);
  await no(opening(`state = 'CLOSED'`), /Opening_closed_check/); // not when
  await no(`INSERT INTO "Opening"(id, "driveId", "createdById") VALUES ('second', 'home-job-drive', 'admin')`, /driveId/);
});

test("an application has consent, a way to reach the person, and a reason when it is turned down", opts, async () => {
  await no(set(`"consentText" = NULL`), /23502/); // NOT NULL
  await no(set(`email = NULL, phone = NULL`), /Application_contact_check/);
  await no(set(`"stoppedAt" = now(), "stoppedById" = 'admin'`), /Application_stopped_check/);
  await no(set(`"stoppedAt" = now(), "stoppedById" = 'admin', reason = 'RUDE'`), /Application_stopped_check/);
  await no(set(`"userId" = 'home-student2'`), /Application_moved_check/); // an account, but nobody moved them in (BR-1)
  await no(set(`"accountMade" = true`), /Application_moved_check/);
  await no(set(`"sameAsId" = 'home-application'`), /Application_same_check/);
});

test("one person is in an opening once, and links stay inside the company", opts, async () => {
  await d.query(set(`"movedAt" = now(), "movedById" = 'admin', "userId" = 'home-student2'`));
  const again = `INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "movedAt", "movedById", "userId") VALUES ('again', 'home-opening', 'x', 'x@example.test', 'x', 'x', now(), now(), 'admin', 'home-student2')`;
  await no(again, /userId/);
  await assert.rejects(app.$executeRawUnsafe(set(`"userId" = 'other-student2'`)), /not found in this company/);
  await assert.rejects(app.$executeRawUnsafe(`UPDATE "Opening" SET "locationId" = 'other-location' WHERE id = 'home-opening'`), /not found in this company/);
  assert.deepEqual((await app.application.findMany({ select: { companyId: true }, distinct: ["companyId"] })).map((a) => a.companyId), ["home"], "the other company's are not there");
  assert.equal(await app.applicationFile.count(), 1);
  assert.equal(await app.opening.count({ where: { mandate: null } }), 1);
});

test("a drive with an opening cannot go from under it", opts, async () => {
  await no(`DELETE FROM "Drive" WHERE id = 'home-job-drive'`, /Opening_driveId_fkey/);
});

test("a company changes its own name and address, and nothing else about itself or others", opts, async () => {
  assert.equal(await app.$executeRawUnsafe(`UPDATE "Company" SET name = 'Acme', slug = 'acme' WHERE id = 'home'`), 1);
  assert.equal(await app.$executeRawUnsafe(`UPDATE "Company" SET name = 'Mine' WHERE id = 'other'`), 0);
  await assert.rejects(app.$executeRawUnsafe(`UPDATE "Company" SET slug = 'other' WHERE id = 'home'`), /23505/);
  await assert.rejects(app.$executeRawUnsafe(`UPDATE "Company" SET status = 'SUSPENDED' WHERE id = 'home'`), /permission denied/);
});

test("a referral is an employee's of this company, one link each for a job", opts, async () => {
  await no(`INSERT INTO "Referral"(id, "openingId", "employeeId", code) VALUES ('r2', 'home-opening', 'home-boss', 'another')`, /openingId/);
  await no(`INSERT INTO "Referral"(id, "openingId", "employeeId", code) SELECT 'r3', 'home-opening', 'home-person', code FROM "Referral" WHERE id = 'home-referral'`, /code/);
  await assert.rejects(app.$executeRawUnsafe(set(`"referredById" = 'other-boss'`)), /not found in this company/);
  await assert.rejects(app.$executeRawUnsafe(`UPDATE "Referral" SET "employeeId" = 'other-person'`), /not found in this company/);
  assert.equal(await app.referral.count(), 1);
});

test("undoing referrals is refused while someone was referred, then leaves the openings as they were", opts, async () => {
  const sql = (file: string) => prismaCli(["db", "execute", "--file", `prisma/migrations/9a_referrals/${file}.sql`, "--url", d.url], d.url);
  assert.match(sql("undo").out, /people were referred/);
  await d.query(`UPDATE "Application" SET "referredById" = NULL`);
  const n = await d.query(`SELECT count(*)::int AS n FROM "Application"`);
  const un = sql("undo");
  assert.equal(un.code, 0, un.out);
  await no(`SELECT 1 FROM "Referral"`, /does not exist/);
  assert.deepEqual(await d.query(`SELECT count(*)::int AS n FROM "Application"`), n);
  const again = sql("migration");
  assert.equal(again.code, 0, again.out);
});

test("undo is refused while an opening exists, then takes only what this release added, and it can be run again", opts, async () => {
  const sql = (file: string, of = "9_openings") => prismaCli(["db", "execute", "--file", `prisma/migrations/${of}/${file}.sql`, "--url", d.url], d.url);
  assert.match(sql("undo").out, /openings exist/);
  await d.query(`DELETE FROM "Opening"`);
  assert.notEqual(sql("undo").code, 0, "mandates (9l) and referrals (9a) go first");
  await d.query(EMPTY_AGENT);
  for (const sql of EMPTY_FORM) await d.query(sql);
  assert.equal(sql("undo", "9s_apply_form").code, 0);
  for (const sql of EMPTY_PROSPECTS) await d.query(sql);
  assert.equal(sql("undo", "9r_prospects").code, 0);
  for (const sql of EMPTY_ROLES) await d.query(sql);
  assert.equal(sql("undo", "9q_roles").code, 0);
  assert.equal(sql("undo", "9o_agent").code, 0);
  for (const x of EMPTY_PAPERS) await d.query(x);
  assert.equal(sql("undo", "9n_papers").code, 0);
  for (const x of EMPTY_FIELD_OFFERS) await d.query(x);
  assert.equal(sql("undo", "9m_field_offers").code, 0);
  for (const x of EMPTY_MANDATES) await d.query(x);
  assert.equal(sql("undo", "9l_mandates").code, 0);
  assert.equal(sql("undo", "9a_referrals").code, 0);
  const un = sql("undo");
  assert.equal(un.code, 0, un.out);
  await no(`SELECT 1 FROM "Application"`, /does not exist/);
  assert.equal((await d.query(`SELECT 1 FROM "Drive" WHERE id = 'home-drive'`)).length, 1);
  const again = sql("migration");
  assert.equal(again.code, 0, again.out);
  assert.equal((await d.query(`SELECT 1 FROM "Application"`)).length, 0);
});
