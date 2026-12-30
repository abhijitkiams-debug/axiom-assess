// hiring-plan task 7 (FR-A3, BR-1, DESIGN section 3): whoever is selected gets a draft offer, which ties nobody's hands until HR has touched it.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import type { Decision } from "../../src/lib/drives";
import { findOffer, offerHistory } from "../../src/lib/offers/access";
import { checked } from "../../src/lib/offers/files";
import { approve, inputOf, saveDraft, submit, withdraw as withdrawOffer } from "../../src/lib/offers/offers";
import { makeLetter } from "../../src/lib/offers/pdf";
import { withdraw } from "../../src/lib/openings/apply";
import { decideInOpening, turnDown } from "../../src/lib/openings/deciding";
import { holdOpening } from "../../src/lib/openings/openings";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { fingerprint } from "../../src/lib/openings/applicants";
import { runPlans } from "../../src/lib/plan/run";
import { ACTOR, asHome, peopleDb, person as employee, refused, TODAY } from "../helpers/people";
import { job as plainJob, person, planBasics, talked } from "../helpers/plan";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
let asha: Viewer, omar: Viewer, letter: Uint8Array;
const actor = (v: Viewer) => ({ id: v.userId, today: v.today });

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await planBasics(d.query);
  await d.query(`UPDATE "Company" SET name = 'Acme', slug = 'acme' WHERE id = 'home'`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('omar', 'Omar', 'HR', 'x')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('omar', true, '{}', '{}', 'admin', now())`);
  [asha, omar] = await asHome(async () => [await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, TODAY), await viewerFor({ id: "omar", role: "HR", email: null }, TODAY)]);
  letter = await makeLetter("Acme", "Made-up letter");
});
after(async () => { await d?.close(); });

const job = async (x: { places?: number; entityId?: string | null } & Parameters<typeof plainJob>[0] = {}) => {
  const k = await plainJob(x);
  await prisma.opening.update({ where: { id: `${k}o` }, data: { entityId: x.entityId === undefined ? "acme" : x.entityId, departmentId: "risk", employmentType: "FIXED_TERM", places: x.places ?? 5 } });
  return k;
};
/** Someone who passed the test and whom the interviewer would hire. */
const selected = async (k: string) => { const id = await person(k, 120); await talked(k, id, "HIRE", { Skill: 4 }); return id; };
/** Round 1, round 2, and the offer: each look takes one step. */
const plan = async () => { for (let i = 0; i < 3; i++) assert.equal((await runPlans()).failed, 0); };
const offers = (candidateId: string) => prisma.offer.findMany({ where: { candidateId }, include: { versions: true } });
const press = (k: string, id: string, decision: Decision | "PENDING", reason?: string) => prisma.$transaction(async (tx) => decideInOpening(tx, ACTOR, await holdOpening(tx, `${k}o`), { roundId: `${k}r2`, userIds: [id], decision, reason }));
const touch = async (id: string, v = omar) => { const o = (await findOffer(v, id))!; await saveDraft(v, actor(v), id, o.revision, { ...inputOf(o), joinOn: "2027-02-01", answerBy: "2027-01-20", letter: { file: checked(letter, "pdf", "Offer.pdf") } }); };

test("whoever is selected gets one draft with what is known; whoever adds the rest can't approve it, and anyone else can", opts, () => asHome(async () => {
  const k = await job(), id = await selected(k);
  await plan();
  const [o, ...more] = await offers(id);
  assert.equal(more.length, 0);
  const [v] = o.versions;
  assert.deepEqual([o.state, o.driveId, v.name, v.title, v.entityId, v.locationId, v.departmentId, v.employmentType, v.joinOn, v.letterId, v.editorIds], ["DRAFT", k, id, k, "acme", "pune", "risk", "FIXED_TERM", null, null, []]);
  assert.equal((await offerHistory((await findOffer(omar, o.id))!))[0].who, "The hiring plan");
  await touch(o.id);
  await submit(omar, actor(omar), o.id, 2);
  await refused(approve(omar, actor(omar), o.id, 3), /someone else has to approve/);
  await approve(asha, actor(asha), o.id, 3);
  assert.equal((await offers(id))[0].state, "SENT");
}));

test("HR selected them: a draft too, but not in a job where HR decides everything, nor a closed or paused one", opts, () => asHome(async () => {
  const [byHr, allHr, closed, paused] = [await job({ two: null }), await job({ one: null, two: null }), await job(), await job()];
  const people = await Promise.all([byHr, allHr, closed, paused].map((k) => person(k, 120)));
  for (const [i, k] of [byHr, allHr, closed, paused].entries()) for (const r of [1, 2]) await prisma.roundDecision.create({ data: { roundId: `${k}r${r}`, userId: people[i], decision: r === 1 ? "SHORTLISTED" : "PASS", decidedById: "admin" } });
  await prisma.opening.update({ where: { id: `${closed}o` }, data: { state: "CLOSED", closedAt: new Date() } });
  await prisma.drive.update({ where: { id: paused }, data: { movesPausedAt: new Date() } });
  await plan();
  assert.deepEqual(await Promise.all(people.map(async (p) => (await offers(p)).length)), [1, 0, 0, 0]);
}));

test("no draft without a legal entity, with a retired place, for someone who works here or has another offer, or whose account is off", opts, () => asHome(async () => {
  const [noEntity, k] = [await job({ entityId: null }), await job()];
  const [a, works, other, off] = [await selected(noEntity), await selected(k), await selected(k), await selected(k)];
  const e = await employee("Works Here", {}, "2023-01-01");
  await prisma.employee.update({ where: { id: e }, data: { candidateId: works } });
  await prisma.offer.create({ data: { candidateId: other, versions: { create: { number: 1, name: "x", title: "x", entityId: "acme", locationId: "pune", editorIds: ["omar"] } } } });
  await plan();
  await prisma.user.update({ where: { id: off }, data: { active: false } });
  assert.deepEqual([(await offers(a)).length, (await offers(works)).length, (await offers(other)).length], [0, 0, 1]);
  const late = await selected(k);
  await prisma.user.update({ where: { id: late }, data: { active: false } });
  await plan();
  assert.equal((await offers(late)).length, 0);
}));

test("never more drafts than places; one that ends makes room, and the same person doesn't get a second", opts, () => asHome(async () => {
  const k = await job({ places: 1 });
  const [a, b] = [await selected(k), await selected(k)];
  await Promise.all([plan(), plan()]); // two servers
  const [first] = await prisma.offer.findMany({ where: { driveId: k } });
  assert.equal(await prisma.offer.count({ where: { driveId: k } }), 1);
  await withdrawOffer(omar, actor(omar), first.id, 1, "Not this one");
  await plan();
  assert.deepEqual([(await offers(a)).length, (await offers(b)).length], [1, 1]);
}));

test("moved back, out, turned down or withdrawn: an untouched draft goes with it; a touched one keeps them selected", opts, () => asHome(async () => {
  const k = await job(), ids = [];
  for (let i = 0; i < 5; i++) ids.push(await selected(k));
  const [back, out, down, gone, touched] = ids;
  await plan();
  await touch((await offers(touched))[0].id);
  assert.deepEqual(await press(k, back, "PENDING"), [back]);
  assert.deepEqual(await press(k, out, "FAIL", "SKILLS"), [out]);
  assert.deepEqual(await turnDown(ACTOR, `${k}o`, [`${down}a`, `${touched}a`], "SKILLS"), { done: 1, offered: 1 });
  await prisma.application.update({ where: { id: `${gone}a` }, data: { statusHash: fingerprint("a".repeat(43)) } });
  assert.equal(await withdraw("acme", "a".repeat(43)), true);
  assert.deepEqual(await press(k, touched, "PENDING"), []);
  assert.deepEqual(await Promise.all(ids.map(async (p) => (await offers(p)).length)), [0, 0, 0, 0, 1]);
  await plan();
  assert.equal((await offers(back)).length, 0, "the plan is paused for them");
  await press(k, back, "PASS");
  await prisma.application.update({ where: { id: `${back}a` }, data: { movesPausedAt: null } });
  await plan();
  assert.equal((await offers(back)).length, 1, "selected again, so a draft again");
}));

test("HR saves the draft while someone else moves the person back: one of them wins, never half of each", opts, () => asHome(async () => {
  const k = await job();
  for (let i = 0; i < 6; i++) {
    const id = await selected(k);
    await plan();
    const [o] = await offers(id);
    const [saved, moved] = await Promise.allSettled([touch(o.id), press(k, id, "PENDING")]);
    const left = await offers(id), decided = await prisma.roundDecision.count({ where: { userId: id, roundId: `${k}r2` } });
    if (left.length) assert.deepEqual([saved.status, decided, left[0].versions[0].editorIds], ["fulfilled", 1, ["omar"]]);
    else assert.deepEqual([saved.status, moved.status, decided], ["rejected", "fulfilled", 0]);
    await prisma.offer.updateMany({ where: { candidateId: id }, data: { state: "WITHDRAWN", endedAt: new Date() } }); // makes room for the next
  }
}));
