// field-hiring task 18 (FR-B1, D8, AC-10): what the database itself refuses about papers, and the way back to release 25.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_PAPERS, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9n_papers/undo.sql", "--url", d.url], d.url);
const paper = (id: string, x: { of?: string; ask?: string; state?: string; data?: string } = {}) => `INSERT INTO "Paper"(id, "applicationId", "askId", name, type, size, sha256, data, state, "addedById") VALUES ('${id}', '${x.of ?? "home-field-application"}', '${x.ask ?? "other"}', 'x.jpg', 'jpg', 1, 'x', ${x.data ?? "'x'"}, '${x.state ?? "WAITING"}', 'x')`;

test("mandates of before don't ask for a verification", opts, async () => {
  assert.deepEqual(await d.query(`SELECT is_nullable::text AS n, column_default AS d FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'Mandate' AND column_name = 'verification'`), [{ n: "NO", d: "false" }]);
});

test("no paper without a yes, and none is left once the yes is taken back", opts, async () => {
  await no(paper("p0", { of: "home-application" }), /not found in this company|Paper_applicationId_fkey/);
  await no(`UPDATE "FieldIdentity" SET "consentText" = ' ' WHERE "applicationId" = 'home-field-application'`, /FieldIdentity_consentText_check/);
  await d.query(paper("p1"));
  await d.query(`DELETE FROM "FieldIdentity" WHERE "applicationId" = 'home-field-application'`);
  assert.deepEqual(await d.query(`SELECT 1 FROM "Paper" WHERE "applicationId" = 'home-field-application'`), []);
});

test("one that waits and one that is accepted for each paper; only a refused one may have no file", opts, async () => {
  await d.query(`INSERT INTO "FieldIdentity"("applicationId", "consentText", "consentAt") VALUES ('home-field-application', 'x', now())`);
  await d.query(paper("a", { state: "ACCEPTED" }));
  await d.query(paper("b"));
  await no(paper("c"), /\("applicationId", "askId"\)=.*already exists/);
  await no(paper("c", { state: "ACCEPTED" }), /\("applicationId", "askId"\)=.*already exists/);
  await no(paper("c", { state: "AGAIN" }), /\("applicationId", "askId"\)=.*already exists/);
  await no(paper("c", { ask: "third", state: "LOST" }), /Paper_state_check/);
  await no(paper("c", { ask: "third", data: "NULL" }), /Paper_data_check/);
  await d.query(paper("c", { ask: "third", state: "AGAIN", data: "NULL" }));
});

test("a pack that was made can't be changed afterwards", opts, async () => {
  await no(`UPDATE "Pack" SET "forWhom" = 'someone else' WHERE id = 'home-pack'`, /a pack cannot be changed/);
  await no(`UPDATE "Pack" SET files = '[1]' WHERE id = 'home-pack'`, /a pack cannot be changed/);
  await no(`INSERT INTO "Pack"(id, "forWhom", picked, files, parts, "byId") VALUES ('x', ' ', '{}', '[]', 1, 'x')`, /Pack_forWhom_check/);
});

test("each stays inside its company, and the other company's are not there", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    await assert.rejects(app.$executeRawUnsafe(`UPDATE "FieldIdentity" SET "applicationId" = 'other-field-application'`), /not found in this company/);
    await assert.rejects(app.$executeRawUnsafe(`UPDATE "Paper" SET "applicationId" = 'other-field-application'`), /not found in this company/);
    const theirs = { where: { companyId: "other" } };
    assert.deepEqual(await Promise.all([app.paper.count(theirs), app.fieldIdentity.count(theirs), app.pack.count(theirs)]), [0, 0, 0]);
  } finally { await app.$disconnect(); }
});

test("whoever is cleared away takes the papers along; the pack stays, and names nobody", opts, async () => {
  await d.query(`DELETE FROM "Application" WHERE id = 'other-field-application'`);
  assert.deepEqual(await d.query(`SELECT 1 FROM "Paper" WHERE "companyId" = 'other' UNION ALL SELECT 1 FROM "FieldIdentity" WHERE "companyId" = 'other'`), []);
  assert.equal((await d.query(`SELECT 1 FROM "Pack" WHERE id = 'other-pack'`)).length, 1);
});

test("the undo is refused while there is something to lose, and can be run again", opts, async () => {
  assert.match(undo().out, /consents, papers, packs or mandates that ask for a verification exist/);
  for (const sql of EMPTY_PAPERS) await d.query(sql);
  await d.query(`UPDATE "Mandate" SET verification = true WHERE id = 'home-mandate'`);
  assert.match(undo().out, /consents, papers, packs or mandates that ask for a verification exist/);
  for (const sql of EMPTY_PAPERS) await d.query(sql);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  assert.deepEqual(await d.query(`SELECT proname::text FROM pg_proc WHERE proname LIKE 'paper_keep%'`), []);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
