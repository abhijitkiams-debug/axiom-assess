// hrms-foundation release 1 (ADR-006): startup applies reviewed migrations, and adopts an existing database only when it matches.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { hasTestDb, prismaCli, run, testDb, type TestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const migrate = (url: string) => run("node", ["scripts/migrate.mjs"], url);
const drift = (url: string) => prismaCli(["migrate", "diff", "--from-schema-datasource", "prisma/schema.prisma", "--to-schema-datamodel", "prisma/schema.prisma", "--exit-code"], url);

const dbs: TestDb[] = [];
const fresh = async () => { const d = await testDb(); dbs.push(d); return d; };
/** A database as the previous version leaves it. */
const pushed = async () => {
  const d = await fresh();
  assert.equal(prismaCli(["db", "push", "--skip-generate"], d.url).code, 0);
  return d;
};
const applied = async (d: TestDb) => (await d.query<{ migration_name: string }>(`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name`)).map((r) => r.migration_name);
const hasSequence = async (d: TestDb) => (await d.query<{ ok: boolean }>(`SELECT to_regclass('dsa_variant_seq') IS NOT NULL AS ok`))[0].ok;

test("CI runs the database tests", () => assert.ok(hasTestDb || !process.env.CI, "set TEST_DATABASE_URL in CI"));
after(async () => { for (const d of dbs) await d.drop(); });

test("empty database: every migration runs and the result matches the schema", opts, async () => {
  const d = await fresh();
  const r = migrate(d.url);
  assert.equal(r.code, 0, r.out);
  assert.equal(drift(d.url).code, 0);
  assert.ok(await hasSequence(d));
});

test("existing database: adopted without touching its rows", opts, async () => {
  const d = await pushed();
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('c1', 'Kept', 'KEEP')`);
  const r = migrate(d.url);
  assert.equal(r.code, 0, r.out);
  assert.equal((await applied(d))[0], "0_init");
  assert.deepEqual(await d.query(`SELECT id, name FROM "College"`), [{ id: "c1", name: "Kept" }]);
  assert.ok(await hasSequence(d));
});

test("existing sequence keeps its position", opts, async () => {
  const d = await pushed();
  await d.query(`CREATE SEQUENCE dsa_variant_seq`);
  await d.query(`SELECT setval('dsa_variant_seq', 41)::int`);
  assert.equal(migrate(d.url).code, 0);
  assert.deepEqual(await d.query(`SELECT nextval('dsa_variant_seq')::int AS n`), [{ n: 42 }]);
});

test("running again changes nothing", opts, async () => {
  const d = await fresh();
  assert.equal(migrate(d.url).code, 0);
  const first = await applied(d);
  assert.equal(migrate(d.url).code, 0);
  assert.deepEqual(await applied(d), first);
});

test("a database that differs from the schema is refused and left alone", opts, async () => {
  const d = await pushed();
  await d.query(`ALTER TABLE "College" ADD COLUMN surprise text`);
  const r = migrate(d.url);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /does not match/i);
  assert.match(r.out, /surprise/);
  assert.deepEqual(await d.query(`SELECT to_regclass('_prisma_migrations')::text AS t`), [{ t: null }]);
});

test("rollback: the previous version's startup still works afterwards", opts, async () => {
  const d = await pushed();
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('c1', 'Kept', 'KEEP')`);
  assert.equal(migrate(d.url).code, 0);
  const back = prismaCli(["db", "push", "--skip-generate"], d.url);
  assert.equal(back.code, 0, back.out);
  assert.equal((await d.query(`SELECT id FROM "College"`)).length, 1);
  assert.equal(migrate(d.url).code, 0, "and forward again");
});
