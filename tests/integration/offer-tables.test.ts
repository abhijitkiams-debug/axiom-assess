// offer-and-join task 2: what the database itself refuses about offers, whatever the code does (BR-1, BR-2, BR-4, BR-5).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => { if (!hasTestDb) return; d = await peopleDb(); for (const sql of companyRows("home")) await d.query(sql); });
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);

test("one live offer per person; another is fine once the first has ended", opts, async () => {
  const second = `INSERT INTO "Offer"(id, "candidateId", state, "endedAt") VALUES ('second', 'home-student', 'DRAFT', NULL)`;
  await d.query(`INSERT INTO "Offer"(id, "candidateId") VALUES ('first', 'home-student')`);
  await no(second, /already exists/);
  await d.query(`UPDATE "Offer" SET state = 'WITHDRAWN', "endedAt" = now() WHERE id = 'first'`);
  await d.query(second);
  await no(`UPDATE "Offer" SET state = 'NONSENSE' WHERE id = 'second'`, /Offer_state_check/);
  await no(`UPDATE "Offer" SET state = 'DECLINED' WHERE id = 'second'`, /Offer_ended_check/);
});

test("an approved version, its answer and its letter cannot be changed, only what was typed and the bytes cleared", opts, async () => {
  for (const set of [`title = 'x'`, `"joinOn" = '2030-01-01'`, `"letterId" = NULL`, `"editorIds" = '{}'`, `"approvedById" = 'home-viewer'`, `"managerId" = 'home-boss'`, `"letterInput" = 'x'`]) await no(`UPDATE "OfferVersion" SET ${set} WHERE id = 'home-version2'`, /cannot be changed/);
  for (const set of [`"typedName" = 'x'`, `"answeredAt" = now()`, `answer = NULL, "answeredAt" = NULL`, `"signedId" = 'home-letter2'`]) await no(`UPDATE "OfferVersion" SET ${set} WHERE id = 'home-version2'`, /answer to an offer cannot be changed/);
  await no(`DELETE FROM "OfferVersion" WHERE id = 'home-version2'`, /cannot be deleted/);
  await no(`UPDATE "OfferFile" SET data = 'y' WHERE id = 'home-letter2'`, /cannot be changed/);
  await no(`UPDATE "OfferFile" SET sha256 = 'y' WHERE id = 'home-letter2'`, /cannot be changed/);
  await d.query(`UPDATE "OfferVersion" SET "letterInput" = NULL WHERE id = 'home-version2'`);
  await d.query(`UPDATE "OfferFile" SET data = NULL WHERE id = 'home-letter2'`);
  await no(`UPDATE "OfferFile" SET data = 'x' WHERE id = 'home-letter2'`, /cannot be changed/);
  await d.query(`UPDATE "OfferVersion" SET title = 'still a draft' WHERE id = 'home-version'`);
});

test("whoever prepared a version cannot be its approver, and nothing is answered before it is approved", opts, async () => {
  await no(`UPDATE "OfferVersion" SET "approvedById" = 'home-admin', "approvedAt" = now() WHERE id = 'home-version'`, /OfferVersion_approved_check/);
  await no(`UPDATE "OfferVersion" SET answer = 'DECLINED', "answeredAt" = now(), "declineReason" = 'PAY' WHERE id = 'home-version'`, /OfferVersion_answer_check/);
});

test("nobody with a live offer can be deleted; once it has ended, the offer goes with them", opts, async () => {
  await no(`DELETE FROM "User" WHERE id = 'home-hired'`, /offer in progress/);
  await d.query(`UPDATE "Offer" SET state = 'WITHDRAWN', "endedAt" = now() WHERE id = 'home-offer2'`);
  await d.query(`DELETE FROM "User" WHERE id = 'home-hired'`);
  for (const t of ["Offer", "OfferVersion", "OfferFile"]) assert.equal((await d.query(`SELECT 1 FROM "${t}" WHERE id LIKE 'home-%2' OR id = 'home-signed'`)).length, 0, t);
});
