// openings tasks 14 to 16: an employee's link, the page that names them, what they see of whom they referred (AC-B1), and that nobody decides on
// themselves or someone they referred (AC-B2, BR-5), whichever action is used.
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PDFDocument } from "@cantoo/pdf-lib";
import { applicantFor, deleteApplicants, listApplicants, newStatusLink, notSamePerson, samePerson, setEmail } from "../../src/lib/openings/applicants";
import { apply, jobFor, jobsToday } from "../../src/lib/openings/apply";
import { decideInOpening, moveIn, turnDown, undoTurnDown } from "../../src/lib/openings/deciding";
import { correctReferrer, linksFor, myReferrals, notYours, yours } from "../../src/lib/openings/referrals";
import { holdOpening, saveOpening, setOpeningState } from "../../src/lib/openings/openings";
import { createOffer, submit, withdraw } from "../../src/lib/offers/offers";
import { signInsKept } from "../../src/lib/offers/access";
import { linkSignIn } from "../../src/lib/people/signins";
import { saveCompany } from "../../src/lib/company";
import { prisma, runAs } from "../../src/lib/db";
import { viewerFor } from "../../src/lib/people/access";
import { todayIn } from "../../src/lib/people/fields";
import { ACTOR, asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const today = todayIn("Asia/Kolkata");
const actor = { ...ACTOR, today }, hr = { id: "hr", today };
let d: Awaited<ReturnType<typeof peopleDb>>;
let pdf: Uint8Array, job = "", dev = "", hema = "", gone = "", n = 0;

const open = () => asHome(async () => {
  const id = await saveOpening(actor, null, { title: "Accounts Executive", roleId: "acc", description: "Books.", entityId: "acme", locationId: "pune", departmentId: null, employmentType: null, places: 2, lastDay: null });
  await setOpeningState(actor, id, "OPEN");
  return id;
});
const link = async (employeeId: string, to = job) => (await asHome(() => linksFor(employeeId, [to]))).get(to)!;
/** Someone applies on the public page. Returns their application. */
async function applies(name: string, x: { ref?: string; email?: string; from?: string } = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ name, email: x.email ?? `p${++n}@example.test`, phone: "+91 98765 43210", consent: "yes", form: JSON.stringify({ kind: "FRESHER", city: "Pune", skills: ["Excel"], education: [{ level: "Graduate", institute: "Some Institute" }] }), key: randomBytes(32).toString("base64url"), from: x.from ?? "", ref: x.ref ?? "" })) f.set(k, v);
  f.set("file", new File([new Uint8Array(pdf)], "cv.pdf"));
  const r = new Response(f), body = await r.arrayBuffer();
  const said = await apply("acme", job, new Request("http://localhost/api/apply", { method: "POST", body, headers: { "content-type": r.headers.get("content-type")!, "content-length": String(body.byteLength), "x-real-ip": "10.1.0.1" } }));
  assert.ok("link" in said, JSON.stringify(said));
  return asHome(() => prisma.application.findFirstOrThrow({ where: { name }, orderBy: { createdAt: "desc" } }));
}
const app = (id: string) => asHome(() => prisma.application.findUniqueOrThrow({ where: { id } }));
const referrer = async (id: string) => (await asHome(() => applicantFor(id, today)))!.referrer?.name ?? null;
const drive = async () => (await asHome(() => prisma.opening.findUniqueOrThrow({ where: { id: job } }))).driveId;

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('hr', 'Hema HR', 'HR', 'x', 'hema@example.test'), ('hr2', 'Other HR', 'HR', 'x', 'hr2@example.test'), ('dev', 'Dev Rao', 'EMPLOYEE', 'x', 'dev@example.test')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "grantedById", "updatedAt") VALUES ('hr', true, 'admin', now()), ('hr2', true, 'admin', now())`);
  dev = await person("Dev Rao", {}, "2023-01-01", "dev@example.test");
  hema = await person("Hema HR", {}, "2023-01-01", "hema.work@example.test");
  gone = await person("Gita Gone", {}, "2023-01-01", "gita@example.test");
  await d.query(`UPDATE "Employee" SET "userId" = 'dev' WHERE id = '${dev}'`);
  await d.query(`UPDATE "Employee" SET "userId" = 'hr' WHERE id = '${hema}'`);
  await d.query(`INSERT INTO "EmployeePrivate"("employeeId", "personalEmail", "updatedAt") VALUES ('${dev}', 'Dev_Home@example.test', now()), ('${hema}', 'hema.home@example.test', now())`);
  await asHome(() => saveCompany(ACTOR, { name: "Acme India", slug: "acme" }));
  const p = await PDFDocument.create(); p.addPage(); pdf = new Uint8Array(await p.save());
});
beforeEach(async () => {
  if (!hasTestDb) return;
  await d.query(`DELETE FROM "RateLimit"`);
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = NULL`);
  job = await open();
});
after(async () => { await d?.close(); });

/* The link (task 14) */

test("each employee has one link of their own for each job, the same every time", opts, async () => {
  const [a, b, again] = [await link(dev), await link(hema), await link(dev)];
  assert.match(a, /^[\w-]{22}$/);
  assert.equal(again, a);
  assert.notEqual(a, b);
  assert.notEqual(await link(dev, await open()), a);
  assert.equal(new Set(await Promise.all([1, 2, 3].map(() => link(gone)))).size, 1, "also when the page is opened twice at once");
});

test("the job page names whoever's link it was, for that job only, and never someone who has left (FR-B2)", opts, async () => {
  const names = async (ref: string, to = job) => (await jobFor("acme", to, ref))?.referrer;
  const code = await link(gone);
  assert.equal(await names(code), "Gita Gone");
  for (const wrong of ["", "nothing", "%", "_".repeat(22), code.slice(0, -1)]) assert.equal(await names(wrong), null, wrong);
  assert.equal(await names(code, await open()), null, "another job's link");
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2024-01-01' WHERE "employeeId" = '${gone}'`);
  assert.equal(await names(code), null);
  assert.equal((await applies("After Gita", { ref: code })).referredById, null, "nor are they on the application");
  assert.equal(await runAs("other", () => prisma.referral.count()), 0);
});

test("applying through the link says who referred them; removing it says nothing", opts, async () => {
  const a = await applies("Meera Joshi", { ref: await link(dev), from: "linkedin" });
  assert.deepEqual([a.referredById, a.source], [dev, "Referral"]);
  const b = await applies("Arun Nair", { from: "linkedin" });
  assert.deepEqual([b.referredById, b.source], [null, "LinkedIn"]);
  assert.equal((await applies("Bad Code", { ref: "x".repeat(22) })).referredById, null, "a wrong code is no reason to lose an applicant");
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2024-01-01' WHERE "employeeId" = '${dev}'`);
  assert.equal(await referrer(a.id), "Dev Rao", "the record keeps who referred");
});

test("nobody refers themselves: by work email, personal email or the one they sign in with (BR-5)", opts, async () => {
  const [d1, h1] = [await link(dev), await link(hema)];
  for (const [ref, email] of [[d1, "DEV@example.test"], [d1, "dev_home@example.test"], [h1, "hema@example.test"], [h1, "hema.work@example.test"]]) {
    const a = await applies("Own Link", { ref, email });
    assert.deepEqual([a.referredById, a.source], [null, "Our site"], email);
  }
  assert.equal((await applies("Not Dev", { ref: d1, email: "devxhome@example.test" })).referredById, dev, "a look-alike email is someone else");
});

test("the first referral stands when someone applied twice (BR-4)", opts, async () => {
  const plain = await applies("Meera First"), first = await applies("Meera Second", { ref: await link(dev) }), second = await applies("Meera Third", { ref: await link(hema) });
  const sees = async (who: string, name: string) => (await asHome(() => myReferrals(who))).some((r) => r.name === name);
  await asHome(async () => { await samePerson(actor, plain.id, second.id); await samePerson(actor, plain.id, first.id); });
  assert.equal(await referrer(plain.id), "Dev Rao");
  assert.deepEqual([await sees(dev, "Meera Second"), await sees(hema, "Meera Third")], [true, false], "it counts for one of them");
  await asHome(() => notSamePerson(actor, second.id));
  assert.equal(await sees(hema, "Meera Third"), true);
});

/* What the employee sees (task 15) */

test("open jobs are those outsiders see", opts, async () => {
  const there = async () => (await asHome(() => jobsToday())).some((j) => j.id === job);
  assert.equal(await there(), true);
  await asHome(() => setOpeningState(actor, job, "PAUSED"));
  assert.equal(await there(), false);
});

test("an employee sees the name and stage of those they referred, and nothing else (AC-B1)", opts, async () => {
  await d.query(`DELETE FROM "Application"`);
  const a = await applies("Meera Joshi", { ref: await link(dev) });
  await applies("Someone Else"); await applies("Hema's Friend", { ref: await link(hema) });
  const mine = () => asHome(() => myReferrals(dev));
  assert.deepEqual(await mine(), [{ id: a.id, name: "Meera Joshi", stage: "RECEIVED" }]);
  await asHome(() => turnDown(actor, job, [a.id], "SKILLS", "Weak on tax."));
  assert.deepEqual(await mine(), [{ id: a.id, name: "Meera Joshi", stage: "NOT_GOING_AHEAD" }], "never why");
});

test("applying again with someone else's email doesn't show how far that person got", opts, async () => {
  await d.query(`DELETE FROM "Application"`);
  const real = await applies("Meera Joshi", { email: "meera@example.test" }), typed = await applies("Typed By Dev", { ref: await link(dev), email: "meera@example.test" });
  await asHome(async () => { await samePerson(actor, real.id, typed.id); await turnDown(actor, job, [real.id], "SKILLS"); });
  assert.deepEqual(await asHome(() => myReferrals(dev)), [{ id: typed.id, name: "Typed By Dev", stage: "RECEIVED" }]);
  await asHome(() => correctReferrer(actor, real.id, "dev@example.test", "Meera confirmed it."));
  assert.deepEqual((await asHome(() => myReferrals(dev))).map((r) => r.stage), ["NOT_GOING_AHEAD"], "once HR says it is so");
});

/* Who may not decide (task 16) */

test("the account they had before they joined is theirs as well", opts, async () => {
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('olddev', 'Dev Before', 'CANDIDATE', 'x', 'dev.old@example.test')`);
  await d.query(`UPDATE "Employee" SET "candidateId" = 'olddev' WHERE id = '${dev}'`);
  assert.equal((await applies("Old Address", { ref: await link(dev), email: "dev.old@example.test" })).referredById, null);
  assert.deepEqual((await asHome(() => yours("dev", { users: ["olddev", "dev", "hr2"] }))).map((x) => [x.id, x.own]), [["olddev", true]]);
});

test("not moved in yet, their account is still out of reach: no offer, no new password, no link (BR-5)", opts, async () => {
  await d.query(`DELETE FROM "User" WHERE role = 'CANDIDATE'`);
  await applies("Meera Joshi", { ref: await link(hema), email: "Outside@example.test" });
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('outside', 'Meera Joshi', 'CANDIDATE', 'x', 'outside@example.test'), ('other', 'Outside X', 'CANDIDATE', 'x', 'outsidex@example.test')`);
  const as = (id: string) => ({ id, role: "HR" as const, email: `${id === "hr" ? "hema" : id}@example.test` });
  const mine = await asHome(() => viewerFor(as("hr")));
  await refused(asHome(() => createOffer(mine, hr, { candidateId: "outside", driveId: null }, terms)), YOU);
  assert.deepEqual([...(await asHome(() => signInsKept(as("hr"), ["outside", "other"])))], ["outside"]);
  assert.equal((await asHome(() => signInsKept(as("hr2"), ["outside", "other"]))).size, 0);
  const record = await person("Meera Joshi", {}, "2023-01-01", "outside@example.test");
  await refused(asHome(() => linkSignIn(hr, record, "outside")), YOU);
  assert.ok(await asHome(() => linkSignIn({ id: "hr2", today }, record, "outside")));
});

test("HR adds and corrects a referral, with a reason, logged (FR-B4)", opts, async () => {
  const a = await applies("Meera Joshi", { from: "linkedin" }), set = (who: string, reason: string) => asHome(() => correctReferrer(actor, a.id, who, reason));
  await refused(set("dev@example.test", " "), /why/i);
  await refused(set("dev%example.test", "Told us"), /No employee/);
  await set("DEV@example.test", "Meera told us on the phone.");
  assert.equal(await referrer(a.id), "Dev Rao");
  assert.equal((await app(a.id)).source, "Referral", "so the numbers by source say so too");
  const [{ number }] = await d.query<{ number: string }>(`SELECT number FROM "Employee" WHERE id = '${hema}'`);
  await set(number.toLowerCase(), "It was Hema.");
  assert.equal(await referrer(a.id), "Hema HR");
  await set("", "Nobody did.");
  assert.equal(await referrer(a.id), null);
  assert.equal((await app(a.id)).source, "Our site");
  const logs = await d.query<{ meta: object }>(`SELECT meta FROM "AuditLog" WHERE action = 'application.referrer' AND "entityId" = '${a.id}' ORDER BY "createdAt"`);
  assert.deepEqual(logs.map((l) => l.meta), [{ from: null, to: dev, reason: "Meera told us on the phone.", source: "LinkedIn" }, { from: dev, to: hema, reason: "It was Hema.", source: "Referral" }, { from: hema, to: null, reason: "Nobody did.", source: "Referral" }]);
  const own = await applies("Dev Himself", { email: "dev_home@example.test" });
  await refused(asHome(() => correctReferrer(actor, own.id, "dev@example.test", "x")), /themselves/);
  const other = await applies("Meera Again", { ref: await link(hema) });
  await asHome(() => samePerson(actor, a.id, other.id));
  assert.equal(await referrer(a.id), "Hema HR");
  await set("", "Nobody after all.");
  assert.equal(await referrer(a.id), null, "not even through the other application");
});

test("an email added later can't make it their own referral", opts, async () => {
  const a = await applies("Phone Only", { ref: await link(dev) });
  await d.query(`UPDATE "Application" SET email = NULL WHERE id = '${a.id}'`);
  await refused(asHome(() => setEmail(actor, a.id, "Dev@example.test")), /referred/i);
  await asHome(() => setEmail(actor, a.id, "someone@example.test"));
});

test("marked as one person with their own application, a referral of oneself falls away", opts, async () => {
  const a = await applies("Dev R", { email: "dev@example.test" }), b = await applies("D Rao", { ref: await link(dev), email: "other-address@example.test" });
  await asHome(() => samePerson(actor, a.id, b.id));
  assert.equal(await referrer(a.id), null);
  assert.ok(!(await asHome(() => myReferrals(dev))).some((r) => r.name === "D Rao"));
});

const YOU = /You referred Meera J|your own/;
/** In the rounds, so that everything that can be decided about them can be tried. */
async function inRounds(a: { id: string }) {
  const driveId = await drive();
  const { id: roundId } = await asHome(() => prisma.driveRound.create({ data: { driveId, order: 1, title: "Talk", kind: "INTERVIEW" } }));
  const { moved, failed } = await asHome(() => moveIn(actor, job, [{ id: a.id }]));
  assert.deepEqual([moved.length, failed], [1, []]);
  const user = (await app(a.id)).userId!;
  const decide = (by: typeof actor, decision: "PASS" | "FAIL" | "PENDING") => asHome(() => prisma.$transaction(async (tx) => decideInOpening(tx, by, await holdOpening(tx, job), { roundId, userIds: [user], decision, reason: "SKILLS" })));
  return { driveId, user, decide };
}
const terms = { name: "Meera Joshi", title: "Accounts Executive", entityId: "acme", locationId: "pune", departmentId: null, gradeId: null, designationId: null, costCentreId: null, managerId: null, employmentType: "PERMANENT" as const, joinOn: "2030-02-01", answerBy: "2030-01-15", letter: null };

for (const [what, make] of [
  ["someone they referred", async () => applies("Meera Joshi", { ref: await link(hema) })],
  ["themselves, by personal email", async () => applies("Meera Joshi", { email: "hema.home@example.test" })],
  ["someone they referred, marked as the same person as another", async () => {
    const [a, b] = [await applies("Meera Joshi"), await applies("Meera J", { ref: await link(hema) })];
    await asHome(() => samePerson(actor, a.id, b.id));
    return a;
  }],
] as const) test(`HR can't decide on ${what}, whatever the action; another HR can (AC-B2)`, opts, async () => {
  for (const t of [`"Offer"`, `"Application"`, `"User" WHERE role = 'CANDIDATE'`]) await d.query(`DELETE FROM ${t}`);
  const a = await make(), hr2 = { id: "hr2", today };
  const no = (p: Promise<unknown>) => refused(p, YOU);
  assert.deepEqual((await asHome(() => yours("hr", { applications: [a.id] }))).map((x) => x.id), [a.id]);
  assert.deepEqual(await asHome(() => yours("hr2", { applications: [a.id] })), []);

  await no(asHome(() => turnDown(hr, job, [a.id], "SKILLS")));
  await no(asHome(() => deleteApplicants(hr, job, [a.id])));
  await no(asHome(() => correctReferrer(hr, a.id, "", "So that I can decide")));
  await no(asHome(() => newStatusLink(hr, a.id))); // with it they could withdraw for them
  const twin = await applies("Twin");
  await no(asHome(() => samePerson(hr, a.id, twin.id)));
  await no(asHome(() => samePerson(hr, twin.id, a.id)));
  const driveId = await drive();
  const { id: round } = await asHome(() => prisma.driveRound.create({ data: { driveId, order: 1, title: "x", kind: "INTERVIEW" } }));
  const tried = await asHome(() => moveIn(hr, job, [{ id: a.id }]));
  assert.equal(tried.moved.length, 0); assert.match(tried.failed[0].why, YOU);
  await asHome(() => prisma.driveRound.delete({ where: { id: round } }));

  await asHome(() => turnDown(actor, job, [a.id], "SKILLS"));
  await no(asHome(() => undoTurnDown(hr, job, [a.id])));
  await asHome(() => undoTurnDown(hr2, job, [a.id]));

  const { user, decide } = await inRounds(a);
  for (const x of ["PASS", "FAIL", "PENDING"] as const) await no(decide(hr, x));
  await no(asHome(() => notYours("hr", { users: [user] })));
  await decide(hr2, "PASS");
  const [mine, theirs] = await asHome(() => Promise.all([viewerFor({ id: "hr", role: "HR", email: "hema@example.test" }), viewerFor({ id: "hr2", role: "HR", email: "hr2@example.test" })]));
  await no(asHome(() => createOffer(mine, hr, { candidateId: user, driveId }, terms)));
  await no(asHome(() => createOffer(mine, hr, { candidateId: user, driveId: null }, terms)));
  const offer = await asHome(() => createOffer(theirs, hr2, { candidateId: user, driveId }, terms));
  const revision = (await asHome(() => prisma.offer.findUniqueOrThrow({ where: { id: offer } }))).revision;
  await no(asHome(() => submit(mine, hr, offer, revision)));
  await no(asHome(() => withdraw(mine, hr, offer, revision, "No")));
  await asHome(() => withdraw(theirs, hr2, offer, revision, "Changed"));
});

test("only those are left to someone else", opts, async () => {
  const [a, b] = [await applies("Meera Joshi", { ref: await link(hema) }), await applies("Arun Nair")];
  const { rows } = await asHome(() => listApplicants({ openingId: job, q: "", stage: "all", source: "all", page: 1 }));
  assert.deepEqual(rows.map((r) => r.id).sort(), [a.id, b.id].sort());
  assert.deepEqual((await asHome(() => yours("hr", { applications: rows.map((r) => r.id) }))).map((x) => x.id), [a.id]);
});
