// hiring-plan task 5 (FR-A4, FR-A7, FR-A8, AC-1): the plan never undoes HR, a job or one person can be paused, and each person's trail says who moved them and why.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma, runAs } from "../../src/lib/db";
import type { Decision } from "../../src/lib/drives";
import { decideInOpening, turnDown, undoTurnDown } from "../../src/lib/openings/deciding";
import { holdOpening } from "../../src/lib/openings/openings";
import { pauseDrive, pausePerson, staysMoved } from "../../src/lib/plan/pause";
import { runPlans } from "../../src/lib/plan/run";
import { trailOf } from "../../src/lib/plan/trail";
import { ACTOR, asHome, peopleDb, refused } from "../helpers/people";
import { at, job, person, planBasics, talked } from "../helpers/plan";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await planBasics(d.query);
});
after(async () => { await d?.close(); });

const press = (k: string, round: 1 | 2, id: string, decision: Decision | "PENDING", reason?: string) =>
  prisma.$transaction(async (tx) => decideInOpening(tx, ACTOR, await holdOpening(tx, `${k}o`), { roundId: `${k}r${round}`, userIds: [id], decision, reason }));
const paused = async (id: string) => !!(await prisma.application.findUniqueOrThrow({ where: { id: `${id}a` } })).movesPausedAt;
const who = async (id: string) => (await at(id)).map(([decision, by]) => `${decision} ${by}`);

test("moved back by HR, someone stays there until HR lets the plan go on", opts, () => asHome(async () => {
  const k = await job(), id = await person(k, 120);
  await runPlans();
  await press(k, 1, id, "PENDING");
  assert.equal(await paused(id), true);
  await runPlans();
  assert.deepEqual(await at(id), []);
  await pausePerson(ACTOR, `${id}a`, false);
  await runPlans();
  assert.deepEqual(await who(id), ["SHORTLISTED plan"]);
}));

test("whatever HR presses, the next look of the plan leaves it as it is", opts, () => asHome(async () => {
  const k = await job();
  const [out, on, down, back, overruled] = [await person(k, 120), await person(k, 50), await person(k, 120), await person(k, 50), await person(k, 120)];
  await press(k, 1, out, "NOT_SHORTLISTED", "SKILLS");
  await press(k, 1, on, "SHORTLISTED");
  await turnDown(ACTOR, `${k}o`, [`${down}a`], "SKILLS");
  await turnDown(ACTOR, `${k}o`, [`${back}a`], "SKILLS");
  await undoTurnDown(ACTOR, `${k}o`, [`${back}a`]);
  await runPlans(); // moves only the last one
  await press(k, 1, overruled, "NOT_SHORTLISTED", "SKILLS");
  assert.deepEqual(await at(overruled), [["NOT_SHORTLISTED", "admin", null]], "the plan's reason doesn't stand under HR's word");
  await runPlans();
  assert.deepEqual([await who(out), await who(on), await who(down), await who(back), await who(overruled)], [["NOT_SHORTLISTED admin"], ["SHORTLISTED admin"], ["NOT_SHORTLISTED admin"], [], ["NOT_SHORTLISTED admin"]]);
}));

test("bringing someone back gives the plan's move back as it was, reason included", opts, () => asHome(async () => {
  const k = await job(), id = await person(k, 120);
  await runPlans();
  const was = await at(id);
  await press(k, 1, id, "NOT_SHORTLISTED", "SKILLS");
  await undoTurnDown(ACTOR, `${k}o`, [`${id}a`]);
  assert.deepEqual(await at(id), was);
}));

test("in a job where HR decides, moving someone back pauses nothing", opts, () => asHome(async () => {
  const k = await job({ one: null, two: null }), id = await person(k, 120);
  await press(k, 1, id, "SHORTLISTED");
  await press(k, 1, id, "PENDING");
  assert.equal(await paused(id), false);
}));

test("a whole job can wait and go on, and pressing twice says and writes nothing new", opts, () => asHome(async () => {
  const k = await job(), id = await person(k, 120);
  assert.deepEqual([await pauseDrive(ACTOR, k, true), await pauseDrive(ACTOR, k, true)], [true, false]);
  await runPlans();
  assert.deepEqual(await at(id), []);
  await pauseDrive(ACTOR, k, false);
  await runPlans();
  assert.deepEqual(await who(id), ["SHORTLISTED plan"]);
  assert.deepEqual((await prisma.auditLog.findMany({ where: { entityId: k }, orderBy: { createdAt: "asc" } })).map((l) => l.action), ["drive.pause", "drive.goOn"]);
  await refused(pauseDrive(ACTOR, "nothing", true), /not found/);
}));

test("nobody pauses for someone they referred, someone who left the job, or in another company", opts, () => asHome(async () => {
  const k = await job(), [mine, gone] = [await person(k, 120), await person(k, 120)];
  await prisma.user.update({ where: { id: "admin" }, data: { email: `${mine}@example.test` } });
  await refused(pausePerson(ACTOR, `${mine}a`, false), /./);
  await prisma.user.update({ where: { id: "admin" }, data: { email: "asha@example.test" } });
  await prisma.application.update({ where: { id: `${gone}a` }, data: { withdrawnAt: new Date() } });
  await refused(pausePerson(ACTOR, `${gone}a`, true), /not in this job/);
  await runAs("other", () => refused(pausePerson(ACTOR, `${mine}a`, true), /not found/));
  await runAs("other", () => refused(pauseDrive(ACTOR, k, true), /not found/));
}));

test("in a campus drive, clearing a result the plan would only give again is refused, unless the plan waits", opts, () => asHome(async () => {
  const k = await job(), id = await person(k, 120);
  await runPlans();
  assert.equal(await staysMoved(`${k}r1`, [id]), true);
  await pauseDrive(ACTOR, k, true);
  assert.equal(await staysMoved(`${k}r1`, [id]), false);
  await pauseDrive(ACTOR, k, false);
  const out = await person(k, 120);
  await prisma.roundDecision.create({ data: { roundId: `${k}r1`, userId: out, decision: "NOT_SHORTLISTED", decidedById: "admin" } });
  assert.equal(await staysMoved(`${k}r1`, [out]), true, "a no that is cleared would become a yes");
  const h = await job({ one: null }), other = await person(h, 120);
  await press(h, 1, other, "SHORTLISTED");
  assert.equal(await staysMoved(`${h}r1`, [other]), false);
}));

test("the trail says when, from where to where, and who: by the plan with score and mark, or HR by name", opts, () => asHome(async () => {
  const k = await job(), id = await person(k, 120);
  await runPlans();
  await talked(k, id, "HIRE", { Skill: 4, Attitude: 3 });
  await runPlans();
  await press(k, 2, id, "PENDING");
  await pausePerson(ACTOR, `${id}a`, false);
  await press(k, 2, id, "FAIL", "SKILLS");
  await undoTurnDown(ACTOR, `${k}o`, [`${id}a`]);
  const t = await trailOf(`${id}a`);
  assert.deepEqual(t.map((x) => [x.what, x.by]), [
    ["From Test to Talk", "By the plan: 120, pass mark 100"],
    ["From Talk to selected", "By the plan: Hire, lowest rating 3"],
    ["Back to Talk. The plan is paused for them", "Asha Admin"],
    ["The plan may go on", "Asha Admin"],
    ["Turned down at Talk: Skills", "Asha Admin"],
    ["Brought back", "Asha Admin"],
  ]);
  assert.ok(t.every((x) => x.at instanceof Date));
  await prisma.driveRound.delete({ where: { id: `${k}r2` } });
  assert.equal((await trailOf(`${id}a`))[0].what, "From Test to selected", "a round removed since");
}));
