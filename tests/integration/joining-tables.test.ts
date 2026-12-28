// offer-and-join task 12: what the database itself holds about joining, whatever the code does (BR-3, BR-4), and the way back.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => { if (!hasTestDb) return; d = await peopleDb(); for (const sql of companyRows("home")) await d.query(sql); });
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const file = (id: string, kind: string, more = "", values = "") => `INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById"${more}) VALUES ('${id}', 'home-offer2', '${kind}', 'x.pdf', 'pdf', 1, 'x', 'x', 'home-hired'${values})`;

test("nobody has joined without an employee record, and no record hangs on an offer that led to none (BR-3)", opts, async () => {
  await no(`UPDATE "Offer" SET state = 'JOINED', "endedAt" = now() WHERE id = 'home-offer2'`, /Offer_joined_check/);
  await no(`UPDATE "Offer" SET "employeeId" = 'home-next' WHERE id = 'home-offer2'`, /Offer_joined_check/);
});

test("a document says what it was asked for and how it stands; nothing else does", opts, async () => {
  await no(file("d1", "DOCUMENT"), /OfferFile_document_check/);
  await no(file("d1", "LETTER", `, "documentId", review`, `, 'photo-id', 'WAITING'`), /OfferFile_document_check/);
  await no(file("d1", "DOCUMENT", `, "documentId", review`, `, 'photo-id', 'AGAIN'`), /OfferFile_document_check/); // asked again, but not why
  await d.query(file("d1", "DOCUMENT", `, "documentId", review`, `, 'photo-id', 'WAITING'`));
  await d.query(`UPDATE "OfferFile" SET review = 'AGAIN', "reviewReason" = 'Blurred' WHERE id = 'd1'`);
  await no(`UPDATE "OfferFile" SET "documentId" = 'address-proof' WHERE id = 'd1'`, /cannot be changed/);
});

test("a task has a person when it is a person's, and a signed appointment letter stays as it was signed", opts, async () => {
  await no(`INSERT INTO "JoiningTask"(id, "joiningId", name, owner, days) VALUES ('t1', 'home-joining', 'Laptop', 'PERSON', -3)`, /JoiningTask_owner_check/);
  await no(`INSERT INTO "JoiningTask"(id, "joiningId", name, owner, days) VALUES ('t1', 'home-joining', 'Laptop', 'SOMEONE', -3)`, /JoiningTask_owner_check/);
  await d.query(file("a1", "APPOINTMENT")); await d.query(file("a2", "APPOINTMENT_SIGNED"));
  await no(`UPDATE "Joining" SET "signedId" = 'a2' WHERE id = 'home-joining'`, /Joining_signed_check/);
  await d.query(`UPDATE "Joining" SET "letterId" = 'a1', "signedId" = 'a2', "signedAt" = now(), "signedName" = 'x', "letterSha" = 'x' WHERE id = 'home-joining'`);
  await no(`UPDATE "Joining" SET "signedName" = 'y' WHERE id = 'home-joining'`, /cannot be changed/);
  await no(`UPDATE "Joining" SET "letterId" = NULL WHERE id = 'home-joining'`, /cannot be changed|signed_check/);
});

test("undo is refused while anything of a joiner would be lost, and then takes only what this release added", opts, async () => {
  const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/8_joining/undo.sql", "--url", d.url], d.url);
  assert.match(undo().out, /joining details, documents or tasks exist/);
  await d.query(`DELETE FROM "Joining"`);
  await d.query(`DELETE FROM "OfferFile" WHERE kind NOT IN ('LETTER', 'SIGNED')`);
  assert.equal(undo().code, 0);
  assert.equal((await d.query(`SELECT 1 FROM "Offer"`)).length, 2);
  await no(file("d9", "DOCUMENT"), /OfferFile_kind_check/);
});

test("someone who accepted before this release gets their joining with it", opts, async () => {
  const r = prismaCli(["db", "execute", "--file", "prisma/migrations/8_joining/migration.sql", "--url", d.url], d.url);
  assert.equal(r.code, 0, r.out);
  const rows = await d.query<{ offerId: string; same: boolean; documents: { name: string; required: boolean }[] }>(`SELECT j."offerId", j."joinOn" = v."joinOn" AS same, j.documents FROM "Joining" j JOIN "OfferVersion" v ON v."offerId" = j."offerId"`);
  assert.deepEqual(rows.map((x) => [x.offerId, x.same]), [["home-offer2", true]], "the accepted one, not the one waiting");
  assert.deepEqual(rows[0].documents.map((x) => [x.name, x.required]), [["Photo ID", true], ["Address proof", true], ["Highest qualification", true], ["Relieving letter from your last employer", false]]);
});
