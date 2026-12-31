// field-hiring task 11 (D7, D10, BR-1, AC-10): what the database itself refuses about pay, off-role people and first visits, and the way back to release 24.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_FIELD_OFFERS, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9m_field_offers/undo.sql", "--url", d.url], d.url);

test("everyone of before reads as employed by us: empty is the only default", opts, async () => {
  assert.deepEqual(await d.query(`SELECT table_name::text AS t, is_nullable::text AS n, column_default AS d FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'employerId' ORDER BY 1`),
    [{ t: "EmploymentPeriod", n: "YES", d: null }, { t: "OfferVersion", n: "YES", d: null }]);
});

test("what was approved stays: neither the pay nor the employer can be changed after it", opts, async () => {
  await no(`UPDATE "OfferPay" SET terms = 'more' WHERE "versionId" = 'home-version2'`, /approved offer version cannot be changed/);
  await no(`UPDATE "OfferPay" SET "savedAt" = now() + interval '1 day' WHERE "versionId" = 'home-version2'`, /approved offer version cannot be changed/); // or it would read as recorded late
  await no(`UPDATE "OfferVersion" SET "employerId" = 'home-agency' WHERE id = 'home-version2'`, /approved offer version cannot be changed/);
  await d.query(`UPDATE "OfferVersion" SET "employerId" = 'home-agency' WHERE id = 'home-version'`); // still waiting
  // Recorded only after the approval, so nobody approved it: a typing mistake can be put right.
  await d.query(`DELETE FROM "OfferPay" WHERE "versionId" = 'home-version2'`);
  await d.query(`INSERT INTO "OfferPay"("versionId", terms, apart) VALUES ('home-version2', 'late', 'x')`);
  await d.query(`UPDATE "OfferPay" SET terms = 'put right' WHERE "versionId" = 'home-version2'`);
});

test("one first visit and one replacement for an offer, each with what it needs", opts, async () => {
  await no(`INSERT INTO "FirstVisit"("offerId", "mandateId", "on", "caseNumber", "recordedById") VALUES ('home-offer2', 'home-mandate', current_date, 'again', 'x')`, /\("offerId"\)=.*already exists/);
  await no(`UPDATE "FirstVisit" SET "caseNumber" = ' ' WHERE "offerId" = 'home-offer2'`, /FirstVisit_caseNumber_check/);
  await no(`INSERT INTO "Replacement"(id, "mandateId", "offerId", "byId") VALUES ('x', 'home-mandate', 'home-offer2', 'x')`, /\("offerId"\)=.*already exists/);
  await no(`UPDATE "EmploymentPeriod" SET "employerId" = 'nobody' WHERE id = 'home-boss-period'`, /not found in this company|EmploymentPeriod_employerId_fkey/);
  await no(`DELETE FROM "FieldItem" WHERE id = 'home-agency'`, /_employerId_fkey|_agencyId_fkey/);
});

test("each stays inside its company, and the other company's are not there", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    for (const [table, column, id] of [["EmploymentPeriod", "employerId", "other-agency"], ["FirstVisit", "mandateId", "other-mandate"], ["Replacement", "mandateId", "other-mandate"]]) {
      await assert.rejects(app.$executeRawUnsafe(`UPDATE "${table}" SET "${column}" = '${id}'`), /not found in this company/);
    }
    const theirs = { where: { companyId: "other" } };
    assert.deepEqual(await Promise.all([app.offerPay.count(theirs), app.firstVisit.count(theirs), app.replacement.count(theirs)]), [0, 0, 0]);
  } finally { await app.$disconnect(); }
});

test("an offer that is cleared away takes its pay with it, and the place stays counted as replaced", opts, async () => {
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('gone-u', 'Gone', 'CANDIDATE', 'x')`);
  await d.query(`INSERT INTO "Offer"(id, "candidateId", state, "endedAt") VALUES ('gone', 'gone-u', 'WITHDRAWN', now())`);
  await d.query(`INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "editorIds") VALUES ('gone-v', 'gone', 1, 'x', 'x', 'home-entity', 'home-location', '{}')`);
  await d.query(`INSERT INTO "OfferPay"("versionId", terms, apart) VALUES ('gone-v', 'x', 'x')`);
  await d.query(`INSERT INTO "Replacement"(id, "mandateId", "offerId", "byId") VALUES ('gone-r', 'home-mandate', 'gone', 'home-hr')`);
  await d.query(`DELETE FROM "Offer" WHERE id = 'gone'`);
  assert.deepEqual(await d.query(`SELECT 1 FROM "OfferPay" WHERE "versionId" = 'gone-v'`), []);
  assert.deepEqual(await d.query(`SELECT "offerId" FROM "Replacement" WHERE id = 'gone-r'`), [{ offerId: null }]);
});

test("the undo is refused while there is something to lose, and can be run again", opts, async () => {
  assert.match(undo().out, /salaries offered, off-role people, first visits or replacements exist/);
  for (const sql of EMPTY_FIELD_OFFERS) await d.query(sql);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'employerId'`), []);
  assert.deepEqual(await d.query(`SELECT proname::text FROM pg_proc WHERE proname LIKE 'field_keep%'`), []);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
