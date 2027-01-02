// openings task 9 (DESIGN section 3): a College Admin never learns that a student of theirs applied for a job here.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "../../src/lib/db";
import { attemptInSight, attemptsIn } from "../../src/lib/drive-access";
import { trailFor } from "../../src/lib/drives-server";
import { rankings } from "../../src/lib/engine/attempt";
import { sightOf } from "../../src/lib/sight";
import { asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

/** Why a place that narrows to a college needs no such condition. Anything new must use attemptsIn or be explained here. */
const NEEDS_NONE: Record<string, string> = {
  "app/api/export/drive/[id]/route.ts": "an opening has no colleges, so its board is not found",
  "app/console/candidates/new/page.tsx": "only the organisations to choose from",
  "app/console/candidates/upload/page.tsx": "only the organisations to choose from",
  "lib/candidates/already.ts": "whether somebody is here already, no attempts",
  "lib/candidates/list.ts": "never an Organisation Admin's, and no attempts",
  "app/console/drives/page.tsx": "lists drives that have the college",
  "app/console/drives/[id]/page.tsx": "an opening has no colleges, so its board is not found",
  "app/console/drives/[id]/rounds/[roundId]/page.tsx": "an opening has no colleges, so its board is not found",
  "app/console/assessments/page.tsx": "lists tests given to the college; the number of attempts counts every college",
  "app/console/actions.ts": "sign-ins and lists of students; an attempt comes from attemptInSight",
  "app/api/credentials/download/route.ts": "sign-ins, no tests",
  "app/console/assessments/new/page.tsx": "only the groups to give a test to",
  "app/console/attempts/[id]/page.tsx": "the attempt comes from attemptInSight",
  "app/console/drive-actions.ts": "never an Organisation Admin's",
  "app/console/retest-actions.ts": "each attempt is asked of attemptInSight",
  "lib/access-server.ts": "whether they reach one person, test, round or drive, never an attempt",
  "lib/home/lines.ts": "never an Organisation Admin's, and no attempts",
  "lib/openings/reach.ts": "never an Organisation Admin's, and no attempts",
  "lib/search.ts": "names of students and drives, no attempts",
  "lib/sight.ts": "defines it",
};

test("every place that shows attempts to a College Admin leaves out those made for a job", () => {
  const files = (dir: string): string[] => readdirSync(join("src", dir)).flatMap((f) => (statSync(join("src", dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
  const scoped = files("").filter((f) => /\.tsx?$/.test(f) && readFileSync(join("src", f), "utf8").includes("sightOf("));
  assert.deepEqual(scoped.filter((f) => !NEEDS_NONE[f] && !readFileSync(join("src", f), "utf8").includes("attemptsIn(")), []);
  assert.deepEqual(Object.keys(NEEDS_NONE).filter((f) => !scoped.includes(f)), [], "no longer there: take it off the list");
});

const own = (collegeId: string) => sightOf({ id: "x", role: "COLLEGE_ADMIN", collegeId });
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('c1', 'North College', 'N'), ('c2', 'South College', 'S')`);
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('dev', 'Developer')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "collegeId", department) VALUES ('campus', 'Campus', 'CANDIDATE', 'x', 'c1', 'CSE'), ('applied', 'Applied', 'CANDIDATE', 'x', 'c1', 'Civil'), ('both', 'Both', 'CANDIDATE', 'x', 'c1', 'cse'),
    ('indrive', 'In Drive', 'CANDIDATE', 'x', 'c1', 'Civil'), ('named', 'Named', 'CANDIDATE', 'x', 'c1', 'Civil'), ('past', 'Past', 'CANDIDATE', 'x', 'c1', 'Civil')`);
  await d.query(`INSERT INTO "StudentJobRole"("userId", "roleId") VALUES ('indrive', 'dev')`);
  for (const [id, title] of [["shared", "Aptitude"], ["job", "Job test"]]) await d.query(`INSERT INTO "Assessment"(id, title, description, instructions, "durationMinutes", "questionCount", "categoryMix", "difficultyMix", proctoring, "createdById", "startsAt", "endsAt", published, "updatedAt")
    VALUES ('${id}', '${title}', '', '', 30, 10, '{}', '{}', '{}', 'admin', now(), now() + interval '1 day', true, now())`);
  // The shared test is given to the CSE students of c1, is round 1 of a campus drive and of an opening; the other test is the opening's alone.
  await d.query(`INSERT INTO "AssessmentAssignment"(id, "assessmentId", "collegeId", department) VALUES ('as1', 'shared', 'c1', 'CSE')`);
  await d.query(`INSERT INTO "AssessmentCandidate"(id, "assessmentId", "userId") VALUES ('n1', 'shared', 'named')`);
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", status, "createdById") VALUES ('campus-drive', 'Campus', 'dev', 'RUNNING', 'admin'), ('job-drive', 'Job', 'dev', 'RUNNING', 'admin')`);
  await d.query(`INSERT INTO "DriveCollege"("driveId", "collegeId") VALUES ('campus-drive', 'c1')`);
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, "assessmentId") VALUES ('cr1', 'campus-drive', 1, 'Aptitude', 'TEST', 'shared'), ('jr1', 'job-drive', 1, 'Aptitude', 'TEST', 'shared'), ('jr2', 'job-drive', 2, 'Job', 'TEST', 'job')`);
  await d.query(`INSERT INTO "Opening"(id, "driveId", description, places, state, "openedAt", "createdById") VALUES ('o1', 'job-drive', 'x', 1, 'DRAFT', NULL, 'admin')`);
  for (const u of ["applied", "both", "indrive", "named"]) await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "userId", "movedAt", "movedById") VALUES ('a-${u}', 'o1', '${u}', '${u}@example.test', 'Our site', 'x', now(), '${u}', now(), 'admin')`);
  const attempt = (u: string, t: string) => d.query(`INSERT INTO "Attempt"(id, "assessmentId", "candidateId", items, "deadlineAt", status, "submittedAt", iq) VALUES ('${u}-${t}', '${t}', '${u}', '[]', now(), 'SUBMITTED', now(), 100)`);
  for (const u of ["campus", "applied", "both", "indrive", "named", "past"]) await attempt(u, "shared"); // `past`: the college's group for them was removed since
  for (const u of ["applied", "both"]) await attempt(u, "job");
});
after(async () => { await d?.close(); });

test("an attempt made for a job is left out; the same test taken for the campus stays", opts, () => asHome(async () => {
  const where = await attemptsIn(own("c1"));
  assert.deepEqual((await prisma.attempt.findMany({ where, select: { id: true } })).map((a) => a.id).sort(), ["both-shared", "campus-shared", "indrive-shared", "named-shared", "past-shared"]);
  assert.deepEqual((await rankings("shared", { collegeId: "c1" }, where)).map((r) => r.candidate.id).sort(), ["both", "campus", "indrive", "named", "past"]);
  assert.deepEqual(await attemptsIn(undefined), {}, "HR sees everything");
  assert.equal((await prisma.attempt.count({ where: await attemptsIn(undefined) })), 8);
  assert.deepEqual([await attemptInSight(own("c1"), "applied-job"), await attemptInSight(own("c2"), "campus-shared")], [null, null], "nor can they end it, extend it or review it");
  for (const [c, id] of [[own("c1"), "campus-shared"], [undefined, "applied-job"]] as const) assert.equal((await attemptInSight(c, id))?.id, id);
  assert.deepEqual((await trailFor("applied", own("c1"))).map((t) => t.drive.title), []);
}));

test("a company-made role sees the attempts of its organisations and of its openings, each by itself (roles-and-users AC-3)", opts, () => asHome(async () => {
  const of = async (organisations: string[] | null, openings: string[] | null) => (await prisma.attempt.findMany({
    where: await attemptsIn(sightOf({ id: "me", role: "STAFF", collegeId: null, staff: { role: "R", levels: { TESTS: "SEE" }, ticks: [], organisations, openings, allMandates: false } })), select: { id: true },
  })).map((a) => a.id).sort();
  const campus = ["both-shared", "campus-shared", "indrive-shared", "named-shared", "past-shared"], job = ["applied-job", "applied-shared", "both-job", "both-shared", "indrive-shared", "named-shared"];
  assert.deepEqual(await of([], []), []);
  assert.deepEqual(await of(["c2"], []), []);
  assert.deepEqual([await of(["c1"], []), await of(["c1", "c2"], []), await of(null, [])], [campus, campus, campus]);
  assert.deepEqual([await of([], ["o1"]), await of([], null), await of([], ["o9"])], [job, job, []]);
  assert.equal((await of(["c1"], ["o1"])).length, 8);
  assert.equal((await of(null, null)).length, 8);
}));
