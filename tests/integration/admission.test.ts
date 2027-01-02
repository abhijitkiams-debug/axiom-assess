// openings task 1 (AC-A12): who is in round 1 is one rule. Every place that asks gets the same people.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { driveStudentWhere, driveTestsFor, drivesOpenTo, inRound1Where } from "../../src/lib/drive-access";
import { loadBoard, trailFor } from "../../src/lib/drives-server";
import { sightOf } from "../../src/lib/sight";
import { roundStudentWhere } from "../../src/lib/notify-server";
import { asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const PEOPLE = ["both", "norole", "elsewhere", "nocollege", "moved", "stopped", "gone"];

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('c1', 'North College', 'N'), ('c2', 'South College', 'S'), ('c3', 'East College', 'E')`);
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('dev', 'Developer'), ('ops', 'Operations')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "collegeId") VALUES ('both', 'Both', 'CANDIDATE', 'x', 'c1'), ('norole', 'No Role', 'CANDIDATE', 'x', 'c1'), ('elsewhere', 'Elsewhere', 'CANDIDATE', 'x', 'c3'),
    ('nocollege', 'No College', 'CANDIDATE', 'x', NULL), ('moved', 'Moved On', 'CANDIDATE', 'x', 'c2'), ('stopped', 'Stopped', 'CANDIDATE', 'x', 'c2'), ('gone', 'Lost The Role', 'CANDIDATE', 'x', 'c1')`);
  await d.query(`INSERT INTO "StudentJobRole"("userId", "roleId") VALUES ('both', 'dev'), ('norole', 'ops'), ('elsewhere', 'dev'), ('nocollege', 'dev'), ('moved', 'dev'), ('stopped', 'dev')`);
  await d.query(`INSERT INTO "Assessment"(id, title, description, instructions, "durationMinutes", "questionCount", "categoryMix", "difficultyMix", proctoring, "createdById", "startsAt", "endsAt", published, "updatedAt") VALUES ('t1', 'Aptitude', '', '', 30, 10, '{}', '{}', '{}', 'admin', now(), now() + interval '1 day', true, now()), ('t2', 'Coding', '', '', 30, 10, '{}', '{}', '{}', 'admin', now(), now() + interval '1 day', true, now())`);
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", status, "createdById") VALUES ('d1', 'Campus', 'dev', 'RUNNING', 'admin'), ('d2', 'Empty', 'dev', 'RUNNING', 'admin')`);
  await d.query(`INSERT INTO "DriveCollege"("driveId", "collegeId") VALUES ('d1', 'c1'), ('d1', 'c2')`);
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, "assessmentId") VALUES ('r1', 'd1', 1, 'Aptitude', 'TEST', 't1'), ('r2', 'd1', 2, 'Coding', 'TEST', 't2')`);
  await d.query(`INSERT INTO "RoundDecision"("roundId", "userId", decision, "decidedById") VALUES ('r1', 'moved', 'SHORTLISTED', 'admin'), ('r1', 'stopped', 'NOT_SHORTLISTED', 'admin'), ('r1', 'gone', 'SHORTLISTED', 'admin')`);
});
after(async () => { await d?.close(); });

const find = async (where: object) => (await prisma.user.findMany({ where: { AND: [where] }, select: { id: true } })).map((u) => u.id).sort();
const ROUND1 = ["both", "moved", "stopped"]; // at a drive college, holding its role

test("round 1 is the drive's colleges and role, and every place agrees", opts, () => asHome(async () => {
  const drive = await prisma.drive.findUniqueOrThrow({ where: { id: "d1" }, include: { colleges: true, rounds: true, opening: true } });
  assert.deepEqual(await find(inRound1Where(drive)), ROUND1);
  assert.deepEqual(await find(roundStudentWhere({ order: 1, drive })), ROUND1);
  assert.deepEqual(await find({ OR: await driveStudentWhere("t1") }), ROUND1);
  assert.deepEqual((await loadBoard("d1"))!.students.filter((s) => s.inRound1).map((s) => s.userId).sort(), ROUND1);
  const open = [];
  for (const id of PEOPLE) {
    const u = await prisma.user.findUniqueOrThrow({ where: { id }, select: { id: true, collegeId: true } });
    if ((await prisma.drive.count({ where: { id: "d1", ...drivesOpenTo(u) } })) > 0) open.push(id);
    assert.equal(await prisma.drive.count({ where: { id: "d2", ...drivesOpenTo(u) } }), 0, "a drive without colleges admits nobody");
  }
  assert.deepEqual(open.sort(), ROUND1);
}));

test("a decision keeps its round, and later rounds follow decisions", opts, () => asHome(async () => {
  const tests = async (id: string) => (await driveTestsFor(await prisma.user.findUniqueOrThrow({ where: { id }, select: { id: true, collegeId: true } }))).sort();
  const got = Object.fromEntries(await Promise.all(PEOPLE.map(async (id) => [id, await tests(id)])));
  assert.deepEqual(got, { both: ["t1"], norole: [], elsewhere: [], nocollege: [], moved: ["t1", "t2"], stopped: ["t1"], gone: ["t1", "t2"] });
  assert.deepEqual((await loadBoard("d1"))!.students.map((s) => s.userId).sort(), ["both", "gone", "moved", "stopped"]);
  assert.deepEqual((await loadBoard("d1", sightOf({ id: "x", role: "COLLEGE_ADMIN", collegeId: "c2" })))!.students.map((s) => s.userId).sort(), ["moved", "stopped"], "a college sees its own");
  assert.deepEqual(await Promise.all(PEOPLE.map(async (id) => (await trailFor(id)).length)), [1, 0, 0, 0, 1, 1, 1]);
}));
