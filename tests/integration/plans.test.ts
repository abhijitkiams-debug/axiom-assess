// hiring-plan task 3 (FR-A1, FR-A2, D4, D7, AC-6): a role's plan, copied to its openings; what a plan refuses; and what stays open once people are in.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma, runAs } from "../../src/lib/db";
import { saveOpening, type OpeningInput } from "../../src/lib/openings/openings";
import { planOf, savePlan, setRound, copyPlanOn } from "../../src/lib/plan/plans";
import type { RoundPlan } from "../../src/lib/plan/rules";
import { ACTOR, asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const TEST: RoundPlan = { title: "", kind: "TEST", assessmentId: "iq", mark: 100, criteria: [], minutes: null, interviewerIds: [], proof: false, days: 3, moves: "PLAN" };
const TALK: RoundPlan = { title: "Manager", kind: "INTERVIEW", assessmentId: null, mark: null, criteria: ["Skill", "Attitude"], minutes: 45, interviewerIds: ["neha"], proof: true, days: null, moves: null };
const JOB: OpeningInput = { title: "Field Officer", roleId: "field", description: "Meet people.", entityId: null, locationId: "pune", departmentId: null, employmentType: null, places: 2, lastDay: null };
const open = (roleId = "field") => saveOpening(ACTOR, null, { ...JOB, roleId });
const driveOf = async (id: string) => (await prisma.opening.findUniqueOrThrow({ where: { id } })).driveId;
const rounds = (driveId: string) => prisma.driveRound.findMany({ where: { driveId }, orderBy: { order: "asc" } });

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('field', 'Field'), ('desk', 'Desk'), ('bare', 'Bare')`);
  await d.query(`INSERT INTO "JobRole"(id, name, "companyId") VALUES ('theirs', 'Theirs', 'other')`);
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('c1', 'North College', 'N')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", active) VALUES ('neha', 'Neha', 'INTERVIEWER', 'x', true), ('ravi', 'Ravi', 'INTERVIEWER', 'x', true), ('left', 'Left', 'INTERVIEWER', 'x', false), ('sita', 'Sita', 'CANDIDATE', 'x', true)`);
  await asHome(async () => {
    for (const [id, x] of Object.entries({ iq: {}, mixed: { subjectMix: { ACCOUNTS: 5 } }, code: { kind: "DSA_LLD" as const }, draft: { published: false }, gone: { archived: true }, given: { assignments: { create: { collegeId: "c1" } } } })) {
      await prisma.assessment.create({ data: { id, title: `Test ${id}`, description: "", instructions: "", durationMinutes: 30, questionCount: 10, categoryMix: {}, difficultyMix: {}, proctoring: {}, createdById: "admin", startsAt: new Date("2026-01-01"), endsAt: new Date("2030-01-01"), published: true, ...x } });
    }
  });
});
after(async () => { await d?.close(); });

test("a plan of none, one and five rounds is kept in order, and read back as saved", opts, () => asHome(async () => {
  assert.deepEqual(await planOf("desk"), []);
  await savePlan(ACTOR, "desk", [TEST]);
  assert.deepEqual((await planOf("desk")).map((r) => [r.order, r.title, r.mark, r.moves, r.days]), [[1, "Test iq", 100, "PLAN", 3]], "its title is the test's");
  await savePlan(ACTOR, "desk", [TEST, { ...TEST, assessmentId: "mixed", mark: 60 }, TALK, { ...TEST, assessmentId: "code", mark: null, moves: null }, { ...TALK, title: " ", moves: "PLAN" }]);
  const p = await planOf("desk");
  assert.deepEqual(p.map((r) => [r.order, r.title]), [[1, "Test iq"], [2, "Test mixed"], [3, "Manager"], [4, "Test code"], [5, "Interview"]]);
  assert.deepEqual([p[2].criteria, p[2].minutes, p[2].interviewerIds, p[2].proof, p[2].moves], [["Skill", "Attitude"], 45, ["neha"], true, null]);
  await savePlan(ACTOR, "desk", []);
  assert.deepEqual(await planOf("desk"), []);
  assert.equal(await prisma.auditLog.count({ where: { action: "jobrole.plan", entityId: "desk" } }), 3);
}));

test("what a plan can't be", opts, () => asHome(async () => {
  for (const [rs, why] of [
    [[{ ...TEST, mark: null }], /pass mark/], [[{ ...TEST, mark: 54 }], /55 to 160/], [[{ ...TEST, mark: 161 }], /55 to 160/], [[{ ...TEST, mark: 100.5 }], /55 to 160/],
    [[{ ...TEST, assessmentId: "mixed", mark: 101 }], /0 to 100/], [[{ ...TEST, assessmentId: "code", mark: 101 }], /0 to 100/],
    [[{ ...TEST, assessmentId: "gone" }], /Choose a test/], [[{ ...TEST, assessmentId: null }], /Choose a test/], [[TEST, TEST], /only once/],
    [[TEST, { ...TEST, assessmentId: "given" }], /given to organisations/],
    [[{ ...TALK, criteria: [] }], /criteria/], [[{ ...TALK, minutes: 50 }], /30, 45, 60 or 90/], [[{ ...TALK, interviewerIds: ["left"] }], /interviewers/], [[{ ...TALK, interviewerIds: ["sita"] }], /interviewers/],
    [[{ ...TEST, days: 0 }], /days/], [[{ ...TEST, days: 61 }], /days/], [[{ ...TEST, title: "x".repeat(121) }], /title/], [Array(11).fill(TALK), /10 rounds/],
  ] as [RoundPlan[], RegExp][]) await refused(savePlan(ACTOR, "bare", rs), why);
  await refused(savePlan(ACTOR, "theirs", [TALK]), /role/i);
  assert.equal(await prisma.planRound.count({ where: { roleId: "bare" } }), 0, "nothing half saved");
  await savePlan(ACTOR, "bare", [{ ...TEST, assessmentId: "given" }]); // round 1 may be a college's test too
  await savePlan(ACTOR, "bare", [{ ...TEST, assessmentId: "draft" }]); // published later
  await savePlan(ACTOR, "bare", []);
}));

test("a new job starts with its role's plan, and changing the plan changes no job that is there", opts, () => asHome(async () => {
  await savePlan(ACTOR, "field", [TEST, TALK]);
  const drive = await driveOf(await open());
  const was = await rounds(drive);
  assert.deepEqual(was.map((r) => [r.order, r.title, r.kind, r.assessmentId, r.mark, r.moves, r.days]), [[1, "Test iq", "TEST", "iq", 100, "PLAN", 3], [2, "Manager", "INTERVIEW", null, null, null, null]]);
  assert.deepEqual([was[1].criteria, was[1].minutes, was[1].interviewerIds, was[1].proof], [["Skill", "Attitude"], 45, ["neha"], true]);
  await savePlan(ACTOR, "field", [{ ...TEST, mark: 130 }]);
  assert.deepEqual(await rounds(drive), was);
  assert.deepEqual((await rounds(await driveOf(await open()))).map((r) => r.mark), [130]);
  assert.deepEqual(await rounds(await driveOf(await open("bare"))), [], "a role without a plan starts as before");
}));

test("a job or a campus drive without rounds takes the plan when asked; one with rounds doesn't", opts, () => asHome(async () => {
  const drive = await driveOf(await open("bare"));
  await refused(copyPlanOn(ACTOR, drive), /no hiring plan/i);
  await savePlan(ACTOR, "bare", [TEST, TALK]);
  await copyPlanOn(ACTOR, drive);
  assert.equal((await rounds(drive)).length, 2);
  await refused(copyPlanOn(ACTOR, drive), /already has rounds/);
  const campus = await prisma.drive.create({ data: { title: "Campus", roleId: "bare", createdById: "admin" } });
  await Promise.allSettled([copyPlanOn(ACTOR, campus.id), copyPlanOn(ACTOR, campus.id)]);
  assert.equal((await rounds(campus.id)).length, 2, "two presses copy it once");
  assert.equal(await prisma.auditLog.count({ where: { action: "drive.plan", entityId: campus.id } }), 1);
  // A test for a later round was given to a college since: its students would walk into round 2.
  await savePlan(ACTOR, "bare", [TALK, { ...TEST, assessmentId: "draft" }]);
  await prisma.assessmentAssignment.create({ data: { assessmentId: "draft", collegeId: "c1" } });
  await refused(open("bare"), /given to organisations/);
  await prisma.assessmentAssignment.deleteMany({ where: { assessmentId: "draft" } });
  await savePlan(ACTOR, "bare", []);
}));

test("a round's settings change until someone is in; after that, only who may interview and the days", opts, () => asHome(async () => {
  await savePlan(ACTOR, "field", [TEST, TALK]);
  const id = await open(), drive = await driveOf(id);
  const [one, two] = await rounds(drive);
  const set = (r: typeof one, x: Partial<RoundPlan>) => setRound(ACTOR, r.id, { mark: r.mark, minutes: r.minutes, interviewerIds: r.interviewerIds, proof: !!r.proof, days: r.days, moves: r.moves as "PLAN" | null, ...x });
  await set(one, { mark: 110 });
  await refused(set(one, { mark: 170 }), /55 to 160/);
  await refused(set(one, { mark: null }), /pass mark/);
  await prisma.application.create({ data: { openingId: id, name: "Sita", email: "sita@example.test", phone: "9000000001", source: "Our site", consentText: "Yes", consentAt: new Date(), userId: "sita", movedAt: new Date(), movedById: "admin" } });
  const [now] = await rounds(drive);
  assert.equal(now.mark, 110);
  for (const x of [{ mark: 111 }, { moves: null }]) await refused(set(now, x), /already in/);
  for (const x of [{ minutes: 60 }, { proof: false }, { moves: "PLAN" as const }]) await refused(set(two, x), /already in/);
  await set(now, { days: 5 });
  await set(two, { interviewerIds: ["ravi"], days: 2 });
  const after = await rounds(drive);
  assert.deepEqual([after[0].days, after[1].interviewerIds, after[1].days], [5, ["ravi"], 2]);
  await refused(set(two, { interviewerIds: ["left"] }), /interviewers/);
  await refused(runAs("other", () => setRound(ACTOR, one.id, { mark: 100, minutes: null, interviewerIds: [], proof: false, days: 9, moves: "PLAN" })), /not found/i);
}));
