// hrms-foundation release 3: `prisma` always reads as one known company, and never falls back to everyone (FR-A3).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SignJWT } from "jose";
import { companyRows } from "../fixtures/company-rows";
import { appUrl, hasTestDb, run, testDb, type TestDb } from "../helpers/test-db";
import { BusyError, closeIdle, companyId, prisma, runAs, sessionCompany, sys } from "../../src/lib/db";
import { purgeEveryCompany } from "../../src/lib/retention-server";
import { signSession } from "../../src/lib/session";

// Both are read on first use, not on import.
process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-1234";
process.env.DATABASE_URL = "postgresql://nobody@127.0.0.1:1/none";
const user = { id: "u1", role: "HR" as const, name: "A", email: null, collegeId: null };

test("the company comes from a valid session, and a session from before the release is ours", async () => {
  assert.equal(sessionCompany(await signSession({ ...user, companyId: "acme" })), "acme");
  const old = await new SignJWT({ role: "HR", name: "A" }).setProtectedHeader({ alg: "HS256" }).setSubject("u1").setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  assert.equal(sessionCompany(old), "home");
});

test("a forged, altered, expired or missing session has no company", async () => {
  const sign = (secret: string, exp: string, claims: object = { companyId: "acme" }) =>
    new SignJWT({ ...claims }).setProtectedHeader({ alg: "HS256" }).setSubject("u1").setIssuedAt().setExpirationTime(exp).sign(new TextEncoder().encode(secret));
  const good = await sign(process.env.AUTH_SECRET!, "1h");
  const [h, p, s] = good.split(".");
  const other = Buffer.from(JSON.stringify({ sub: "u1", companyId: "other", exp: 9e9 })).toString("base64url");
  const none = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
  const bad = { missing: undefined, empty: "", words: "not-a-token", "another secret": await sign("x".repeat(40), "1h"), expired: await sign(process.env.AUTH_SECRET!, "-1s"), "changed company": `${h}.${other}.${s}`, unsigned: `${none}.${p}.`, "extra part": `${good}.x`, "unsafe company": await sign(process.env.AUTH_SECRET!, "1h", { companyId: "a -c app.company=home" }) };
  for (const [name, token] of Object.entries(bad)) assert.equal(sessionCompany(token), null, name);
});

test("outside a request and outside runAs, every use throws", () => {
  assert.throws(() => prisma.user, /company|request/i);
  assert.throws(() => prisma.$transaction, /company|request/i);
  assert.throws(() => companyId(), /company|request/i);
  assert.throws(() => runAs("a b", () => prisma.user), /company/i, "an id that could carry connection options");
});

test("at most five other companies are open at once; the sixth is told to wait, and idle ones close after a minute", async () => {
  for (const c of ["c1", "c2", "c3", "c4", "c5"]) runAs(c, () => prisma.user);
  assert.throws(() => runAs("c6", () => prisma.user), BusyError);
  runAs("home", () => prisma.user); // ours never counts
  runAs("c1", () => prisma.user); // already open
  await closeIdle(Date.now() + 61_000);
  runAs("c6", () => prisma.user);
  await closeIdle(Date.now() + 61_000);
});

test("only db.ts opens connections, and only listed files use the one with no company", () => {
  const files = (readdirSync("src", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  const uses = (re: RegExp) => files.filter((f) => re.test(readFileSync(join("src", f), "utf8"))).sort();
  assert.deepEqual(uses(/new PrismaClient/), ["lib/db.ts"]);
  assert.deepEqual(uses(/\bsys\b[^;]*from "[^"]*\/db"/), ["app/pilot-actions.ts", "lib/company.ts", "lib/ratelimit.ts"]);
});

/* ---- with a database ---- */
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: TestDb;
before(async () => {
  if (!hasTestDb) return;
  d = await testDb();
  const r = run("node", ["scripts/migrate.mjs"], d.url);
  assert.equal(r.code, 0, r.out);
  await d.query(`INSERT INTO "Company"(id, name, slug) VALUES ('other', 'Other', 'other')`);
  for (const sql of [...companyRows("home"), ...companyRows("other")]) await d.query(sql);
  process.env.DATABASE_URL = await appUrl(d, null); // clients are made on first use, so this takes effect here
});
after(async () => { await closeIdle(Infinity, true); await d?.drop(); });

test("two companies working at the same time never mix, in single calls and both kinds of transaction", opts, async () => {
  await closeIdle(Infinity, true);
  const work = (c: string) => runAs(c, async () => {
    const seen = new Set<string>();
    const add = (rows: { companyId: string }[]) => rows.forEach((r) => seen.add(r.companyId));
    for (let i = 0; i < 10; i++) {
      add(await prisma.user.findMany());
      await new Promise((r) => setTimeout(r, Math.random() * 5));
      const [a, b] = await prisma.$transaction([prisma.attempt.findMany(), prisma.question.findMany()]);
      add(a); add(b);
      add(await prisma.$transaction(async (tx) => { await tx.college.count(); return tx.drive.findMany(); }));
      add(await prisma.$queryRaw<{ companyId: string }[]>`SELECT "companyId" FROM "Setting"`);
      assert.equal(companyId(), c);
    }
    return [...seen];
  });
  const got = await Promise.all(["home", "other", "home", "other", "home", "other"].map(work));
  assert.deepEqual(got, [["home"], ["other"], ["home"], ["other"], ["home"], ["other"]]);
});

test("the hourly purge follows each company's own setting and touches only its own records", opts, async () => {
  const flags = async () => Object.fromEntries((await d.query<{ c: string; n: number }>(`SELECT "companyId" AS c, count(*)::int AS n FROM "ProctorEvent" GROUP BY 1`)).map((r) => [r.c, r.n]));
  await d.query(`UPDATE "Attempt" SET status = 'SUBMITTED', "submittedAt" = now() - interval '40 days', "proctorPurgedAt" = NULL`);
  const before = await flags();
  assert.ok(before.home && before.other);
  await purgeEveryCompany(); // nobody asked for it yet
  assert.deepEqual(await flags(), before);
  await d.query(`INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('retention', '{"days":30}', now(), 'other')`);
  await purgeEveryCompany();
  assert.deepEqual(await flags(), { home: before.home });
  assert.deepEqual(await d.query(`SELECT DISTINCT "companyId" AS c FROM "Attempt" WHERE "proctorPurgedAt" IS NOT NULL`), [{ c: "other" }]);
});

test("an unfinished import is deleted after 7 days, also when its company is suspended", opts, async () => {
  await d.query(`DELETE FROM "LeaveEntry" WHERE "importId" IS NOT NULL`); // only a finished import has balances
  await d.query(`UPDATE "ImportBatch" SET status = 'PREVIEW', "createdAt" = now() - interval '8 days'`);
  await d.query(`UPDATE "Company" SET status = 'SUSPENDED' WHERE id = 'other'`);
  try {
    await purgeEveryCompany();
    assert.deepEqual(await d.query(`SELECT id FROM "ImportBatch"`), []);
  } finally { await d.query(`UPDATE "Company" SET status = 'ACTIVE' WHERE id = 'other'`); }
});

test("letters of offers that ended over 30 days ago are cleared by the same job, also when the company is suspended", opts, async () => {
  await d.query(`UPDATE "Offer" SET state = 'WITHDRAWN', "endedAt" = current_date - 40 WHERE id LIKE '%-offer'`);
  await d.query(`UPDATE "Company" SET status = 'SUSPENDED' WHERE id = 'other'`);
  try {
    await purgeEveryCompany();
    assert.deepEqual(await d.query(`SELECT id FROM "OfferFile" WHERE data IS NULL ORDER BY id`), [{ id: "home-letter" }, { id: "other-letter" }]);
  } finally { await d.query(`UPDATE "Company" SET status = 'ACTIVE' WHERE id = 'other'`); }
});

test("the connection with no company reads no company records", opts, async () => {
  assert.equal(await sys.user.count(), 0);
  assert.equal(await sys.company.count(), 2);
});
