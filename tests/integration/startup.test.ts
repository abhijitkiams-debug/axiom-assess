// hrms-foundation release 3, task 15: the site starts only on the limited login, and only when every table is locked.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { APP_PASSWORD, appUrl, hasTestDb, loginTurn, run, testDb, type TestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const check = (url: string) => run("node", ["scripts/check-lock.mjs"], url);
const appLogin = (url: string, password: string) => spawnSync("node", ["scripts/app-login.mjs"], { env: { ...process.env, DATABASE_URL: url, APP_DB_PASSWORD: password }, encoding: "utf8" });

let d: TestDb;
let app: string;
before(async () => {
  if (!hasTestDb) return;
  d = await testDb();
  const r = run("node", ["scripts/migrate.mjs"], d.url);
  assert.equal(r.code, 0, r.out);
  app = await appUrl(d, null);
});
after(async () => { await d?.drop(); });

test("the limited login on a locked database is accepted", opts, () => {
  const r = check(app);
  assert.equal(r.code, 0, r.out);
});

test("a superuser is refused", opts, () => {
  const r = check(d.url);
  assert.equal(r.code, 1);
  assert.match(r.out, /limited login/);
});

test("a login that owns a table is refused", opts, async () => {
  await d.query(`CREATE TABLE owned (id int)`);
  await d.query(`ALTER TABLE owned ENABLE ROW LEVEL SECURITY`);
  await d.query(`CREATE POLICY p ON owned USING (true)`);
  await d.query(`ALTER TABLE owned OWNER TO axiom_app`);
  const r = check(app);
  await d.query(`DROP TABLE owned`);
  assert.equal(r.code, 1);
  assert.match(r.out, /limited login/);
});

test("a table with no policy, or with its policy switched off, is refused by name", opts, async () => {
  await d.query(`CREATE TABLE "NewThing" (id int, "companyId" text)`);
  const none = check(app);
  await d.query(`DROP TABLE "NewThing"`);
  await d.query(`ALTER TABLE "User" DISABLE ROW LEVEL SECURITY`);
  const off = check(app);
  await d.query(`ALTER TABLE "User" ENABLE ROW LEVEL SECURITY`);
  assert.equal(none.code, 1);
  assert.match(none.out, /NewThing/);
  assert.equal(off.code, 1);
  assert.match(off.out, /"?User"?/);
  assert.equal(check(app).code, 0, "and accepted again once locked");
});

test("a missing, short or unsafe password is refused before anything is changed, and never printed", opts, () => {
  for (const p of ["", "short", "x'; ALTER ROLE postgres PASSWORD 'pwned-pwned-pwned"]) {
    const r = appLogin(d.url, p);
    assert.equal(r.status, 1, p);
    assert.match(r.stderr, /APP_DB_PASSWORD/);
    assert.equal(r.stdout, "");
    if (p) assert.ok(!r.stderr.includes(p));
  }
});

test("a view, which would show every company's rows, is refused by name", opts, async () => {
  await d.query(`CREATE VIEW everyone AS SELECT * FROM "User"`);
  const r = check(app);
  await d.query(`DROP VIEW everyone`);
  assert.equal(r.code, 1);
  assert.match(r.out, /everyone/);
});

test("a connection that loses the company is refused, so the site never starts empty", opts, async () => {
  const body = (sql: string) => d.query(`CREATE OR REPLACE FUNCTION app_company() RETURNS TEXT LANGUAGE sql STABLE PARALLEL SAFE AS $$ ${sql} $$`);
  await body(`SELECT NULL::text`);
  const r = check(app);
  await body(`SELECT NULLIF(current_setting('app.company', true), '')`);
  assert.equal(r.code, 1);
  assert.match(r.out, /company/);
  assert.equal(check(app).code, 0);
});

test("app-login prints a working address for the limited login and nothing else, and clears settings left on it", opts, () => loginTurn(async () => {
  // Kept to this test's database: a setting on the login itself would reach the other test files.
  const name = new URL(d.url).pathname.slice(1);
  await d.query(`ALTER ROLE axiom_app IN DATABASE "${name}" SET app.company = 'other'`);
  const r = appLogin(d.url, APP_PASSWORD); // the same password the other test files use
  assert.equal(r.status, 0, r.stderr);
  assert.equal(new URL(r.stdout).username, "axiom_app");
  assert.equal(check(r.stdout).code, 0);
  assert.deepEqual(await d.query(`SELECT setconfig FROM pg_db_role_setting s JOIN pg_database b ON b.oid = s.setdatabase WHERE b.datname = '${name}'`), []);
}));

test("the start script stops at once without a usable password, before touching the database", opts, async () => {
  const empty = await testDb();
  try {
    for (const p of ["", "long-enough-but-not-safe!@#$"]) {
      const r = spawnSync("sh", ["scripts/docker-entrypoint.sh"], { env: { ...process.env, DATABASE_URL: empty.url, APP_DB_PASSWORD: p }, encoding: "utf8", timeout: 60_000 });
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stderr, /APP_DB_PASSWORD/);
      assert.deepEqual(await empty.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`), []);
    }
  } finally { await empty.drop(); }
});

test("seeding twice on the limited login changes nothing the second time", opts, async () => {
  const seed = () => spawnSync("node", ["--import", "tsx", "prisma/seed.ts"], { env: { ...process.env, DATABASE_URL: app, SEED_DEMO: "0", ADMIN_EMAIL: "", ADMIN_PASSWORD: "" }, encoding: "utf8" });
  const counts = () => d.query(`SELECT (SELECT count(*)::int FROM "Question") q, (SELECT count(*)::int FROM "Subject") s, (SELECT count(*)::int FROM "Setting") t, (SELECT count(*)::int FROM "Question" WHERE "companyId" <> 'home') other`);
  const one = seed();
  assert.equal(one.status, 0, one.stderr);
  const first = await counts();
  const two = seed();
  assert.equal(two.status, 0, two.stderr);
  assert.deepEqual(await counts(), first);
  assert.ok((first[0] as { q: number }).q > 3000);
  assert.equal((first[0] as { other: number }).other, 0);
});
