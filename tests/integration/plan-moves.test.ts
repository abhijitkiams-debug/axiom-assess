// hiring-plan task 4 (FR-A3, D1, D2, D8, BR-4, BR-5, AC-1 to AC-3): who the plan moves on after a test and an interview, once each, and what it never writes.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma, runAs } from "../../src/lib/db";
import { decideInOpening } from "../../src/lib/openings/deciding";
import { holdOpening } from "../../src/lib/openings/openings";
import { everyCompanysPlans, runPlans } from "../../src/lib/plan/run";
import { ACTOR, asHome, peopleDb } from "../helpers/people";
import { at, job, makeTest, person, planBasics, sat, talked } from "../helpers/plan";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await planBasics(d.query);
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('c1', 'North College', 'N')`);
});
after(async () => { await d?.close(); });

const MOVED = ["SHORTLISTED", "plan", { score: 100, mark: 100 }];

test("at the mark people move on; under it, or with a warning not dismissed, they wait and nobody turns them down", opts, () => asHome(async () => {
  const k = await job();
  const go = [await person(k, 100), await person(k, 100, { status: "AUTO_SUBMITTED" }), await person(k, 100, { warnings: ["DISMISSED", "DISMISSED"] })];
  const wait = [await person(k, 99), await person(k, 140, { warnings: ["PENDING"] }), await person(k, 140, { warnings: ["DISMISSED", "CONFIRMED"] }), await person(k, 140, { status: "TERMINATED" }), await person(k, 140, { purged: true }), await person(k, null)];
  assert.deepEqual(await runPlans(), { moved: 3, failed: 0 });
  for (const id of go) assert.deepEqual(await at(id), [MOVED]);
  for (const id of wait) assert.deepEqual([await at(id), (await prisma.application.findUniqueOrThrow({ where: { id: `${id}a` } })).stoppedAt], [[], null]);
  assert.deepEqual(await runPlans(), { moved: 0, failed: 0 }, "nobody twice");
  const log = await prisma.auditLog.findMany({ where: { actorId: "plan" } });
  assert.deepEqual(log.map((l) => l.action), Array(3).fill("application.decide"));
  assert.deepEqual((log.find((l) => l.entityId === `${go[0]}a`)!.meta as { rule: unknown }).rule, { score: 100, mark: 100 });
  await prisma.proctorEvent.updateMany({ where: { attemptId: `${wait[1]}t` }, data: { reviewStatus: "DISMISSED" } });
  await runPlans();
  assert.deepEqual(await at(wait[1]), [["SHORTLISTED", "plan", { score: 140, mark: 100 }]], "once the warning is dismissed");
}));

test("an interview moves people on only with Hire and every rating 3 or more, and only where it is set to", opts, () => asHome(async () => {
  const k = await job();
  const [yes, low, hold, no, none] = [await person(k, 120), await person(k, 120), await person(k, 120), await person(k, 120), await person(k, 120)];
  await runPlans();
  await talked(k, yes, "HIRE", { Skill: 3, Attitude: 5 });
  await talked(k, low, "HIRE", { Skill: 2, Attitude: 5 });
  await talked(k, hold, "HOLD", { Skill: 5 });
  await talked(k, no, "NO_HIRE", { Skill: 5 });
  assert.equal((await runPlans()).moved, 1);
  assert.deepEqual((await at(yes))[1], ["PASS", "plan", { interview: "HIRE", lowest: 3 }]);
  for (const id of [low, hold, no, none]) assert.equal((await at(id)).length, 1);
  const h = await job({ two: null }), p = await person(h, 120);
  await runPlans();
  await talked(h, p, "HIRE", { Skill: 5 });
  assert.equal((await runPlans()).moved, 0, "HR decides there");
}));

test("nothing moves in a closed or paused job, for someone who left it, was turned down or is paused, or where HR has decided", opts, () => asHome(async () => {
  const closed = await job({ state: "CLOSED" }), hr = await job({ one: null }), paused = await job(), k = await job();
  await person(closed, 120); await person(hr, 120); await person(paused, 120);
  await prisma.drive.update({ where: { id: paused }, data: { movesPausedAt: new Date() } });
  const [gone, down, held, said] = [await person(k, 120), await person(k, 120), await person(k, 120), await person(k, 120)];
  await prisma.application.update({ where: { id: `${gone}a` }, data: { withdrawnAt: new Date() } });
  await prisma.application.update({ where: { id: `${down}a` }, data: { stoppedAt: new Date(), stoppedById: "admin", reason: "SKILLS" } });
  await prisma.application.update({ where: { id: `${held}a` }, data: { movesPausedAt: new Date() } });
  await prisma.roundDecision.create({ data: { roundId: `${k}r1`, userId: said, decision: "NOT_SHORTLISTED", decidedById: "admin" } });
  assert.equal((await runPlans()).moved, 0);
  assert.deepEqual(await at(said), [["NOT_SHORTLISTED", "admin", null]]);
  await prisma.drive.update({ where: { id: paused }, data: { movesPausedAt: null } });
  assert.equal((await runPlans()).moved, 1, "they kept their place");
}));

test("someone the plan moved whose result changed since goes no further until it is good again", opts, () => asHome(async () => {
  const k = await job(), id = await person(k, 120, { warnings: ["DISMISSED"] });
  await runPlans();
  await talked(k, id, "HIRE", { Skill: 5 });
  await prisma.proctorEvent.updateMany({ where: { attemptId: `${id}t` }, data: { reviewStatus: "CONFIRMED" } });
  assert.equal((await runPlans()).moved, 0);
  assert.equal((await at(id)).length, 1, "held where they are, not taken back");
  await prisma.proctorEvent.updateMany({ where: { attemptId: `${id}t` }, data: { reviewStatus: "DISMISSED" } });
  await prisma.attempt.update({ where: { id: `${id}t` }, data: { proctorPurgedAt: new Date() } });
  assert.equal((await runPlans()).moved, 1, "recordings deleted since don't hold anyone");
}));

test("a hundred who finish together move once each, with two servers looking and HR pressing at the same moment", opts, () => asHome(async () => {
  const k = await job(), ids = [];
  for (let i = 0; i < 100; i++) ids.push(await person(k, 110));
  const mine = ids.slice(0, 10);
  const hr = () => prisma.$transaction(async (tx) => decideInOpening(tx, ACTOR, await holdOpening(tx, `${k}o`), { roundId: `${k}r1`, userIds: mine, decision: "SHORTLISTED", note: "Known to us" }), { timeout: 60_000, maxWait: 30_000 });
  const [a, b] = await Promise.all([runPlans(), runPlans(), hr()]);
  assert.equal(a.failed + b.failed, 0);
  assert.equal(await prisma.roundDecision.count({ where: { roundId: `${k}r1`, decision: "SHORTLISTED" } }), 100);
  assert.equal(await prisma.roundDecision.count({ where: { roundId: `${k}r1`, decidedById: "admin", rule: { equals: (await import("@prisma/client")).Prisma.DbNull } } }), 10, "HR's word stands, whoever was first");
  assert.equal(await prisma.auditLog.count({ where: { actorId: "plan", entityId: { in: ids.slice(10).map((i) => `${i}a`) } } }), 90);
}));

test("one that can't be saved is left for the next round, and the others move", opts, () => asHome(async () => {
  const k = await job(), [a, bad, c] = [await person(k, 110), await person(k, 110), await person(k, 110)];
  await d.query(`CREATE FUNCTION test_no() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."userId" = '${bad}' THEN RAISE EXCEPTION 'no'; END IF; RETURN NEW; END $$`);
  await d.query(`CREATE TRIGGER test_no BEFORE INSERT ON "RoundDecision" FOR EACH ROW EXECUTE FUNCTION test_no()`);
  assert.deepEqual(await runPlans(), { moved: 2, failed: 1 });
  await d.query(`DROP TRIGGER test_no ON "RoundDecision"`);
  assert.deepEqual([(await at(a)).length, (await at(bad)).length, (await at(c)).length], [1, 0, 1]);
  assert.deepEqual(await runPlans(), { moved: 1, failed: 0 });
}));

test("a campus drive on a plan moves its own students, and one without a plan stays as it is", opts, () => asHome(async () => {
  for (const [k, moves] of [["campus", "PLAN"], ["plain", null]] as const) {
    await makeTest(`${k}t`);
    await prisma.drive.create({ data: { id: k, title: k, roleId: "field", status: "RUNNING", createdById: "admin", colleges: { create: { collegeId: "c1" } }, rounds: { create: [{ id: `${k}r1`, order: 1, title: "Test", kind: "TEST", assessmentId: `${k}t`, mark: 100, moves }, { id: `${k}r2`, order: 2, title: "Talk", kind: "INTERVIEW" }] } } });
    await prisma.user.create({ data: { id: `${k}in`, name: "In", role: "CANDIDATE", passwordHash: "x", collegeId: "c1", jobRoles: { create: { roleId: "field" } } } });
    await prisma.user.create({ data: { id: `${k}out`, name: "Out", role: "CANDIDATE", passwordHash: "x", collegeId: "c1" } }); // not for this role
    await sat(`${k}t`, `${k}in`, 100); await sat(`${k}t`, `${k}out`, 140);
  }
  assert.equal((await runPlans()).moved, 1);
  assert.deepEqual([await at("campusin"), await at("campusout"), await at("plainin")], [[MOVED], [], []]);
}));

test("a test whose time ran out is finished without anyone opening a page", opts, () => asHome(async () => {
  const k = await job(), id = await person(k, null);
  await prisma.attempt.create({ data: { id: `${id}t`, assessmentId: `${k}t`, candidateId: id, items: [], startedAt: new Date(Date.now() - 7200_000), deadlineAt: new Date(Date.now() - 3600_000) } });
  await runPlans();
  assert.equal((await prisma.attempt.findUniqueOrThrow({ where: { id: `${id}t` } })).status, "AUTO_SUBMITTED");
}));

test("each company's plan moves its own people, and the clock's round does all of them", opts, async () => {
  const id = await asHome(async () => person(await job(), 120));
  assert.deepEqual(await runAs("other", () => runPlans()), { moved: 0, failed: 0 });
  await everyCompanysPlans();
  assert.equal((await asHome(() => at(id))).length, 1);
});

test("the plan has written only steps forward, in its own name", opts, () => asHome(async () => {
  const by = await prisma.roundDecision.groupBy({ by: ["decision"], where: { decidedById: "plan" } });
  assert.deepEqual(by.map((x) => x.decision).sort(), ["PASS", "SHORTLISTED"]);
  assert.equal(await prisma.application.count({ where: { OR: [{ stoppedById: "plan" }] } }), 0);
  assert.equal(await prisma.offer.count(), 0);
}));
