// field-hiring section 5, FR-A4 (AC-1, AC-4): where someone in a mandate stands and since when, whose mandates they are, and who is late.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { reachOf, within } from "../../src/lib/field/reach";
import { latePeople, staged } from "../../src/lib/field/stage";
import { fieldBasics, mandate, offered, passed, someone } from "../helpers/field";
import { asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => { if (hasTestDb) { d = await peopleDb(); await fieldBasics(d.query); await d.query(`INSERT INTO "Setting"(key, value, "updatedAt") VALUES ('field.on', 'true', now())`); } });
after(async () => { await d?.close(); });
const at = async (id: string) => { const [r] = await prisma.$queryRaw<{ stage: string; roundId: string | null; since: string }[]>`SELECT s.stage, s."roundId", s.since FROM (${staged("Asia/Kolkata")}) s WHERE s."id" = ${`${id}a`}`; return r && [r.stage, r.roundId, r.since]; };
const as = (id: string, role: string) => reachOf({ id, role } as never);

test("each stage is the first thing still missing, since the day the one before was done", opts, () => asHome(async () => {
  const k = await mandate();
  const id = await someone(k, { created: "2026-12-21T19:00:00Z", moved: "2026-12-22T06:00:00Z" }), waiting = await someone(k, { created: "2026-12-21T19:00:00Z" });
  assert.deepEqual(await at(waiting), ["SOURCING", null, "2026-12-22"], "after midnight here, though not in London");
  assert.deepEqual(await at(id), ["ROUND", `${k}r1`, "2026-12-22"]);
  await passed(`${k}r1`, id, "2026-12-23T06:00:00Z");
  assert.deepEqual(await at(id), ["ROUND", `${k}r2`, "2026-12-23"]);
  await passed(`${k}r2`, id, "2026-12-24T06:00:00Z");
  assert.deepEqual(await at(id), ["OFFER", null, "2026-12-24"]);
  const o = await offered(k, id, "2026-12-28T06:00:00Z");
  assert.deepEqual(await at(id), ["FIRST_VISIT", null, "2026-12-28"]);
  await prisma.offer.update({ where: { id: o }, data: { state: "NO_SHOW", endedAt: new Date("2026-12-29T06:00:00Z") } });
  assert.deepEqual(await at(id), ["OUT", null, "2026-12-29"]);
  await offered(k, id);
  assert.equal((await at(id))[0], "OFFER", "a new offer after one that came to nothing");
}));

test("turned down or withdrawn is out; an application marked as the same person's isn't counted; an opening without a mandate isn't here", opts, () => asHome(async () => {
  const k = await mandate();
  const down = await someone(k, { moved: "2026-12-22T06:00:00Z", stoppedAt: new Date("2026-12-23T06:00:00Z"), stoppedById: "hema", reason: "OTHER" }), left = await someone(k, { withdrawnAt: new Date("2026-12-24T06:00:00Z") });
  assert.deepEqual(await at(down), ["OUT", null, "2026-12-23"]);
  assert.deepEqual(await at(left), ["OUT", null, "2026-12-24"]);
  assert.equal(await at(await someone(k, { sameAsId: `${down}a` })), undefined);
  await prisma.mandate.delete({ where: { id: k } });
  assert.equal(await at(down), undefined);
}));

test("HR sees all, a recruiter those assigned to them, and nobody else anything", opts, () => asHome(async () => {
  const [ravis, saras, nobodys] = [await mandate(), await mandate({ assigneeId: "sara" }), await mandate({ assigneeId: null })];
  const seen = async (r: Awaited<ReturnType<typeof as>>) => (await prisma.$queryRaw<{ id: string }[]>`SELECT m."id" FROM "Mandate" m WHERE ${within(r!)}`).map((m) => m.id).filter((x) => [ravis, saras, nobodys].includes(x)).sort();
  assert.deepEqual(await seen(await as("hema", "HR")), [ravis, saras, nobodys].sort());
  assert.deepEqual(await seen(await as("admin", "SUPER_ADMIN")), [ravis, saras, nobodys].sort());
  assert.deepEqual(await seen(await as("ravi", "RECRUITER")), [ravis]);
  assert.deepEqual(await seen(await as("sara", "RECRUITER")), [saras]);
  for (const role of ["INTERVIEWER", "VIEWER", "COLLEGE_ADMIN", "CANDIDATE", "EMPLOYEE"]) assert.equal(await as("neha", role), null, role);
  await prisma.setting.updateMany({ where: { key: "field.on" }, data: { value: false } });
  assert.equal(await as("hema", "HR"), null, "switched off, there are none");
  await prisma.setting.updateMany({ where: { key: "field.on" }, data: { value: true } });
}));

test("late people: past the days of their stage or of their round, in open mandates only, and only the reader's", opts, () => asHome(async () => {
  await prisma.holiday.create({ data: { locationId: "pune", day: new Date("2026-12-25"), name: "Christmas" } });
  const k = await mandate({ days: 5 }), held = await mandate({ state: "PAUSED" }), other = await mandate({ assigneeId: "sara" });
  const slow = await someone(k), quick = await someone(k, { created: "2026-12-24T06:00:00Z" }), one = await someone(k, { moved: "2026-12-23T06:00:00Z" }), two = await someone(k, { moved: "2026-12-22T06:00:00Z" });
  await passed(`${k}r1`, two, "2026-12-22T06:00:00Z");
  const paused = await someone(held), hers = await someone(other);
  const late = async (r: Awaited<ReturnType<typeof as>>, today = "2026-12-29") => (await latePeople(r!, today)).filter((p) => [slow, quick, one, two, paused, hers].includes(p.name)).map((p) => [p.name, p.lateBy]).sort();
  assert.deepEqual(await late(await as("ravi", "RECRUITER")), [[one, 1], [slow, 2]].sort(), "24, 28 and 29 December are working days; round 2 has five of its own");
  assert.deepEqual(await late(await as("sara", "RECRUITER")), [[hers, 2]]);
  assert.deepEqual(await late(await as("hema", "HR"), "2026-12-30"), [[hers, 3], [one, 2], [slow, 3]].sort());
  await prisma.fieldException.create({ data: { applicationId: `${slow}a`, rule: "TIME:SOURCING", why: "x", askedById: "ravi", answeredById: "hema", answeredAt: new Date(), yes: true, until: new Date("2026-12-29") } });
  assert.deepEqual(await late(await as("ravi", "RECRUITER")), [[one, 1]], "more time, until that day");
  assert.deepEqual(await late(await as("ravi", "RECRUITER"), "2026-12-30"), [[one, 2], [slow, 3]].sort());
}));
