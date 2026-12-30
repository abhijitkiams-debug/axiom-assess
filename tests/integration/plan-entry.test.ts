// hiring-plan task 6 (FR-A3, AC-9, DESIGN sections 3 and 7): who the plan takes from applying into round 1, and choosing a password from the private link.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { prisma, runAs } from "../../src/lib/db";
import { newStatusLink } from "../../src/lib/openings/applicants";
import { withdraw } from "../../src/lib/openings/apply";
import { moveIn } from "../../src/lib/openings/deciding";
import { choosePassword, mayChoose } from "../../src/lib/openings/password";
import { runPlans, whoEnters } from "../../src/lib/plan/run";
import { ACTOR, asHome, peopleDb, person as employee } from "../helpers/people";
import { applied, job, planBasics } from "../helpers/plan";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
let slug: string;
const PW = "correct horse 9";

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await planBasics(d.query);
  await d.query(`UPDATE "Company" SET name = 'Acme', slug = 'acme' WHERE id = 'home'`);
  slug = "acme";
});
after(async () => { await d?.close(); });

const app = (id: string) => prisma.application.findUniqueOrThrow({ where: { id }, include: { user: true } });
const isIn = async (id: string) => !!(await app(id)).movedAt;

test("whoever applied and gave the details goes into round 1, with an account nobody has a password for", opts, () => asHome(async () => {
  const k = await job(), a = await applied(k);
  assert.equal(await whoEnters(`${k}o`), 1);
  assert.equal((await runPlans()).moved, 1);
  const x = await app(a.id);
  assert.deepEqual([x.movedById, x.accountMade, x.user!.email, x.user!.role, x.user!.mustChangePassword], ["plan", true, a.email, "CANDIDATE", true]);
  assert.equal(await bcrypt.compare("", x.user!.passwordHash), false);
  assert.equal((await prisma.drive.findUniqueOrThrow({ where: { id: k } })).status, "RUNNING");
  const [log] = await prisma.auditLog.findMany({ where: { entityId: a.id, action: "application.move" } });
  assert.equal(log.actorId, "plan");
  assert.deepEqual([await runPlans(), await whoEnters(`${k}o`)], [{ moved: 0, failed: 0 }, 0]);
}));

test("everyone else is left to HR: an account already, staff, applied twice, details missing, added by HR, HR's link, paused, turned down", opts, () => asHome(async () => {
  const k = await job();
  await prisma.user.create({ data: { id: "old", name: "Old", role: "CANDIDATE", email: "old@example.test", passwordHash: "x" } });
  await employee("Works Here", {}, "2023-01-01", "works@example.test");
  const left = [
    await applied(k, { email: "OLD@example.test" }), await applied(k, { email: "Works@example.test" }), await applied(k, { email: "asha@example.test" }),
    await applied(k, { email: "two@example.test" }), await applied(k, { email: "Two@example.test" }),
    await applied(k, { email: null }), await applied(k, { phone: null }), await applied(k, { file: undefined }),
    await applied(k, { addedById: "admin" }), await applied(k, { movesPausedAt: new Date() }), await applied(k, { withdrawnAt: new Date(), phone: null }),
    await applied(k, { stoppedAt: new Date(), stoppedById: "admin", reason: "SKILLS" }),
  ];
  const mine = await applied(k);
  await newStatusLink(ACTOR, mine.id);
  assert.deepEqual([await whoEnters(`${k}o`), await runPlans()], [0, { moved: 0, failed: 0 }]);
  for (const a of [...left, mine]) assert.equal(await isIn(a.id), false);
}));

test("nobody enters while the job is closed, a draft or paused by HR, round 1 waits for HR, or a test can't be taken; when it can, they do", opts, () => asHome(async () => {
  const [closed, draft, wait, hr, unpublished, ended, second] = [await job({ state: "CLOSED" }), await job({ state: "DRAFT" }), await job(), await job({ one: null }), await job(), await job(), await job()];
  await prisma.drive.update({ where: { id: wait }, data: { movesPausedAt: new Date() } });
  await prisma.assessment.update({ where: { id: `${unpublished}t` }, data: { published: false } });
  await prisma.assessment.update({ where: { id: `${ended}t` }, data: { endsAt: new Date("2026-02-01") } });
  await prisma.driveRound.create({ data: { driveId: second, order: 3, title: "Gone", kind: "TEST" } });
  for (const k of [closed, draft, wait, hr, unpublished, ended, second]) await applied(k);
  assert.equal((await runPlans()).moved, 0);
  await prisma.assessment.update({ where: { id: `${unpublished}t` }, data: { published: true } });
  assert.equal((await runPlans()).moved, 1);
  await prisma.drive.update({ where: { id: wait }, data: { movesPausedAt: null } });
  assert.equal((await runPlans()).moved, 1);
}));

test("HR and the plan at the same moment: once, and one account", opts, () => asHome(async () => {
  const k = await job(), a = await applied(k);
  await Promise.all([runPlans(), runPlans(), moveIn(ACTOR, `${k}o`, [{ id: a.id }])]);
  assert.equal(await isIn(a.id), true);
  assert.equal(await prisma.user.count({ where: { email: a.email } }), 1);
  assert.equal(await prisma.auditLog.count({ where: { entityId: a.id, action: "application.move" } }), 1);
}));

test("two hundred people are in within one round of the clock", opts, () => asHome(async () => {
  const k = await job();
  for (let i = 0; i < 210; i++) await applied(k);
  const from = Date.now();
  assert.equal((await runPlans()).moved, 200);
  const took = Date.now() - from;
  assert.ok(took < 30_000, `took ${took} ms`);
  assert.equal((await runPlans()).moved, 10);
}));

/** In round 1 through the plan. */
const entered = async (x: Record<string, unknown> = {}) => { const k = await job(), a = await applied(k, x); await runPlans(); return { k, ...a, userId: (await app(a.id)).userId! }; };

test("from their own link they choose a password, sign in with it, and may correct it until they have", opts, async () => {
  const a = await asHome(() => entered());
  assert.equal(await mayChoose(slug, a.code), true);
  assert.equal(await choosePassword(slug, a.code, PW), "set");
  const u = await asHome(() => prisma.user.findUniqueOrThrow({ where: { id: a.userId } }));
  assert.deepEqual([await bcrypt.compare(PW, u.passwordHash), u.mustChangePassword], [true, false]);
  assert.equal(await choosePassword(slug, a.code, "another one 7"), "set");
  await asHome(() => prisma.user.update({ where: { id: a.userId }, data: { lastLoginAt: new Date() } }));
  assert.deepEqual([await mayChoose(slug, a.code), await choosePassword(slug, a.code, PW)], [false, "no"], "signed in once: only HR or the account itself from here");
  assert.equal(await asHome(() => prisma.auditLog.count({ where: { action: "choose-password", entityId: a.userId } })), 2);
});

test("a weak password is refused, saying why", opts, async () => {
  const a = await asHome(() => entered());
  for (const [pw, why] of [["short1", /10 characters/], ["onlyletters", /number/], ["12345678901", /letter/], ["a1".repeat(101), /200/]] as const) assert.match(await choosePassword(slug, a.code, pw), why);
});

test("the link never opens an account it shouldn't", opts, async () => {
  const no = async (a: { code: string }, why: string, at = slug) => assert.deepEqual([await mayChoose(at, a.code), await choosePassword(at, a.code, PW)], [false, "no"], why);
  const made = () => asHome(() => entered());
  const waiting = await asHome(async () => applied(await job({ one: null })));
  await no(waiting, "not in the rounds yet");
  const byHr = await made();
  const code = await asHome(() => newStatusLink(ACTOR, byHr.id));
  await no({ code }, "HR made this link, so HR could sign as them");
  await no(byHr, "the old link is dead");
  const existing = await asHome(async () => {
    const k = await job({ one: null }), a = await applied(k, { email: "had@example.test" });
    await prisma.user.create({ data: { id: "had", name: "Had", role: "CANDIDATE", email: "had@example.test", passwordHash: "x" } });
    await moveIn(ACTOR, `${k}o`, [{ id: a.id, confirmedAccountId: "had" }]);
    return a;
  });
  await no(existing, "an account they had before");
  const other = await made();
  await no(other, "another company's address", "other");
  await no({ code: other.code.slice(1) }, "not a link");
  const change = async (what: (a: Awaited<ReturnType<typeof made>>) => Promise<unknown>, why: string) => { const a = await made(); await asHome(() => what(a)); await no(a, why); };
  await change((a) => prisma.user.update({ where: { id: a.userId }, data: { active: false } }), "switched off");
  await change((a) => prisma.user.update({ where: { id: a.userId }, data: { role: "HR" } }), "a colleague by now");
  await change((a) => prisma.application.update({ where: { id: a.id }, data: { stoppedAt: new Date(), stoppedById: "admin", reason: "SKILLS" } }), "turned down");
  await change((a) => prisma.opening.update({ where: { id: `${a.k}o` }, data: { state: "CLOSED", closedAt: new Date() } }), "the job is closed");
  await change(async (a) => {
    await prisma.offer.create({ data: { id: `${a.k}f`, driveId: a.k, candidateId: a.userId, state: "SENT", versions: { create: { number: 1, name: "x", title: "x", entityId: "acme", locationId: "pune", editorIds: ["admin"] } } } });
    await prisma.offerFile.create({ data: { id: `${a.k}l`, offerId: `${a.k}f`, kind: "LETTER", name: "x.pdf", type: "pdf", size: 1, sha256: "x", data: Buffer.from("x"), createdById: "admin" } });
    await prisma.offerVersion.updateMany({ where: { offerId: `${a.k}f` }, data: { letterId: `${a.k}l`, joinOn: new Date("2027-02-01"), employmentType: "PERMANENT", submittedAt: new Date(), approvedById: "boss", approvedAt: new Date() } });
  }, "an offer was sent");
  const gone = await made();
  assert.equal(await withdraw(slug, gone.code), true);
  await no(gone, "withdrew");
  await runAs("other", async () => assert.equal(await prisma.user.count(), 0));
});

test("tries are counted for each link", opts, async () => {
  const a = await asHome(() => entered());
  const said = [];
  for (let i = 0; i < 12; i++) said.push(await choosePassword(slug, a.code, "weak"));
  assert.match(said[0], /10 characters/);
  assert.equal(said[11], "busy");
});

test("two presses at once leave one password, theirs", opts, async () => {
  const a = await asHome(() => entered());
  assert.deepEqual(await Promise.all([choosePassword(slug, a.code, PW), choosePassword(slug, a.code, PW)]), ["set", "set"]);
  assert.equal(await bcrypt.compare(PW, (await asHome(() => prisma.user.findUniqueOrThrow({ where: { id: a.userId } }))).passwordHash), true);
});

test("an account whose password came from a private link: when HR puts someone else's application on it, HR gives out a new one and the old link is dead", opts, async () => {
  const first = await asHome(() => entered()), slowly = await asHome(() => entered());
  assert.equal(await choosePassword(slug, first.code, PW), "set");
  await asHome(async () => {
    const email = async (x: { userId: string }) => (await prisma.user.findUniqueOrThrow({ where: { id: x.userId } })).email!;
    const k = await job({ one: null }), [a, b] = [await applied(k, { email: await email(first) }), await applied(k, { email: await email(slowly) })];
    const { moved } = await moveIn(ACTOR, `${k}o`, [{ id: a.id, confirmedAccountId: first.userId }, { id: b.id, confirmedAccountId: slowly.userId }]);
    assert.equal(moved.length, 2);
    for (const [i, x] of [first, slowly].entries()) {
      const u = await prisma.user.findUniqueOrThrow({ where: { id: x.userId } });
      assert.ok(moved[i].password && (await bcrypt.compare(moved[i].password!, u.passwordHash)) && u.mustChangePassword);
    }
    assert.equal(await prisma.auditLog.count({ where: { action: "reset-password", entityId: first.userId } }), 1);
    const next = await job({ one: null }), c = await applied(next, { email: await email(first) });
    assert.equal((await moveIn(ACTOR, `${next}o`, [{ id: c.id, confirmedAccountId: first.userId }])).moved[0].password, null, "from HR by now, so they keep it");
  });
  assert.deepEqual([await choosePassword(slug, first.code, PW), await choosePassword(slug, slowly.code, PW)], ["no", "no"]);
});

test("a later application with the same email never sets the password of the account an earlier one made", opts, async () => {
  const a = await asHome(() => entered());
  assert.equal(await withdraw(slug, a.code), true);
  const again = await asHome(async () => {
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id: a.userId } });
    const b = await applied(a.k, { email });
    assert.equal((await moveIn(ACTOR, `${a.k}o`, [{ id: b.id, confirmedAccountId: a.userId }])).moved.length, 1);
    return b;
  });
  assert.equal(await choosePassword(slug, again.code, PW), "no");
});

test("an email that can't get an account is left to HR, and doesn't stand in the others' way", opts, () => asHome(async () => {
  const k = await job(), stuck = await applied(k), fine = await applied(k);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES ('theirs', 'x', 'CANDIDATE', 'x', '${stuck.email}', 'other')`);
  await runPlans();
  assert.deepEqual([await isIn(stuck.id), !!(await app(stuck.id)).movesPausedAt, await isIn(fine.id)], [false, true, true]);
  assert.equal((await runPlans()).failed, 0);
}));

test("nor does HR get a new password that way for someone with an offer in another job", opts, async () => {
  const a = await asHome(() => entered());
  assert.equal(await choosePassword(slug, a.code, PW), "set");
  await asHome(async () => {
    await prisma.offer.create({ data: { id: `${a.k}f`, driveId: a.k, candidateId: a.userId, state: "SENT", versions: { create: { number: 1, name: "x", title: "x", entityId: "acme", locationId: "pune", editorIds: ["admin"] } } } });
    await prisma.offerFile.create({ data: { id: `${a.k}l`, offerId: `${a.k}f`, kind: "LETTER", name: "x.pdf", type: "pdf", size: 1, sha256: "x", data: Buffer.from("x"), createdById: "admin" } });
    await prisma.offerVersion.updateMany({ where: { offerId: `${a.k}f` }, data: { letterId: `${a.k}l`, joinOn: new Date("2027-02-01"), employmentType: "PERMANENT", submittedAt: new Date(), approvedById: "boss", approvedAt: new Date() } });
    const u = await prisma.user.findUniqueOrThrow({ where: { id: a.userId } });
    const k = await job({ one: null }), b = await applied(k, { email: u.email });
    const { moved, failed } = await moveIn(ACTOR, `${k}o`, [{ id: b.id, confirmedAccountId: a.userId }]);
    assert.deepEqual([moved, failed.length], [[], 1]);
    assert.match(failed[0].why, /has an offer in another job/);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: a.userId } })).passwordHash, u.passwordHash);
  });
});
