// roles-and-users FR-3, FR-6, ADR-016: whom a company-made role reaches, asked of the functions every page, download and action asks.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mayChangeTest, mayRunDrive, reachesPerson, reachesRound } from "../../src/lib/access-server";
import { attemptInSight } from "../../src/lib/drive-access";
import type { Level, Module, Staff } from "../../src/lib/modules";
import { reachOf, runsField, worksField } from "../../src/lib/field/reach";
import { openingsOf, reachesApplications, reachesOpening, startsOpenings } from "../../src/lib/openings/reach";
import { viewerFor, viewerWith } from "../../src/lib/people/access";
import { prisma } from "../../src/lib/db";
import type { SessionUser } from "../../src/lib/session";
import { sightOf } from "../../src/lib/sight";
import { asHome, peopleDb, setEmployeeAccess, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
let d: Awaited<ReturnType<typeof peopleDb>>;
const made = (levels: Staff["levels"], more: Partial<Staff> = {}): SessionUser =>
  ({ id: "omar", role: "STAFF", name: "Omar", email: null, collegeId: null, companyId: "home", staff: { role: "Made", levels, ticks: [], organisations: [], openings: [], allMandates: false, ...more } }) as SessionUser;
const each = async (levels: Level[], of: (l: Level) => Promise<boolean>) => Promise.all(levels.map(of));
const BOTH: Level[] = ["SEE", "MANAGE"];

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('north', 'North', 'N'), ('south', 'South', 'S')`);
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('dev', 'Developer')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "collegeId") VALUES ('omar', 'Omar', 'STAFF', 'x', 'omar@example.test', NULL), ('nia', 'Nia', 'CANDIDATE', 'x', 'nia@example.test', 'north'),
    ('sam', 'Sam', 'CANDIDATE', 'x', 'sam@example.test', 'south'), ('joy', 'Joy', 'CANDIDATE', 'x', 'joy@example.test', NULL)`);
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", status, "createdById") VALUES ('only', 'North only', 'dev', 'RUNNING', 'admin'), ('both', 'Both', 'dev', 'RUNNING', 'admin'), ('dj', 'Job', 'dev', 'RUNNING', 'admin')`);
  await d.query(`INSERT INTO "DriveCollege"("driveId", "collegeId") VALUES ('only', 'north'), ('both', 'north'), ('both', 'south')`);
  await d.query(`INSERT INTO "Opening"(id, "driveId", description, places, state, "createdById") VALUES ('job', 'dj', 'x', 1, 'DRAFT', 'admin')`);
  await d.query(`INSERT INTO "Assessment"(id, title, description, instructions, "durationMinutes", "questionCount", "categoryMix", "difficultyMix", proctoring, "createdById", "startsAt", "endsAt", published, "updatedAt")
    SELECT x, x, '', '', 30, 10, '{}', '{}', '{}', 'admin', now(), now() + interval '1 day', true, now() FROM unnest(ARRAY['t-north', 't-both', 't-job']) x`);
  await d.query(`INSERT INTO "AssessmentAssignment"(id, "assessmentId", "collegeId") VALUES ('a1', 't-north', 'north'), ('a2', 't-both', 'north'), ('a3', 't-both', 'south')`);
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, "assessmentId") VALUES ('r-only', 'only', 1, 'Test', 'INTERVIEW', NULL), ('r-both', 'both', 1, 'Test', 'INTERVIEW', NULL), ('r-job', 'dj', 1, 'Test', 'TEST', 't-job')`);
  await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "userId", "movedAt", "movedById") VALUES ('ap', 'job', 'Joy', 'joy@example.test', 'Our site', 'x', now(), 'joy', now(), 'admin')`);
  await d.query(`INSERT INTO "Attempt"(id, "assessmentId", "candidateId", status, "deadlineAt", items, answers) VALUES ('at-nia', 't-north', 'nia', 'SUBMITTED', now(), '[]', '{}'), ('at-sam', 't-both', 'sam', 'SUBMITTED', now(), '[]', '{}'), ('at-joy', 't-job', 'joy', 'SUBMITTED', now(), '[]', '{}')`);
  await asHome(() => setEmployeeAccess({ id: "admin" }, "omar", { everyone: false, entityIds: [], locationIds: ["pune"] }));
});
after(async () => { await d?.close(); });

t("employees: nobody without the module, and on one's own pages nobody at all", async () => {
  const scope = async (u: SessionUser, module?: Module) => (await viewerFor(u, TODAY, module)).scope;
  const pune = { entityIds: [], locationIds: ["pune"] };
  assert.deepEqual(await scope(made({ TIME: "SEE" }), "TIME"), pune);
  assert.equal(await scope(made({ EXITS: "MANAGE" }), "TIME"), null);
  assert.equal(await scope(made({ TIME: "MANAGE" })), null, "without saying what they came for");
  assert.deepEqual((await viewerWith(made({ ASSETS: "MANAGE" }), "ASSETS")).scope, pune);
  assert.equal((await viewerWith(made({ ASSETS: "SEE" }), "ASSETS")).scope, null);
});

t("people: of their organisations and their openings, and of no others", async () => {
  const reach = async (u: SessionUser) => (await Promise.all(["nia", "sam", "joy"].map(async (p) => ((await reachesPerson(u, p)) ? p : "")))).filter(Boolean);
  assert.deepEqual(await reach(made({ CANDIDATES: "MANAGE" })), []);
  assert.deepEqual(await reach(made({ CANDIDATES: "MANAGE" }, { organisations: ["north"] })), ["nia"]);
  assert.deepEqual(await reach(made({ CANDIDATES: "MANAGE" }, { openings: ["job"] })), ["joy"]);
  assert.deepEqual(await reach(made({ CANDIDATES: "MANAGE" }, { organisations: null, openings: null })), ["nia", "sam", "joy"]);
});

t("drives and tests: read when a part is theirs, changed only when all of it is", async () => {
  const north = made({ CAMPUS: "MANAGE", TESTS: "MANAGE", CANDIDATES: "SEE" }, { organisations: ["north"] });
  assert.deepEqual([await mayRunDrive(north, "only"), await mayRunDrive(north, "both"), await mayRunDrive(north, "dj")], [true, false, false]);
  assert.equal(await mayRunDrive(made({ CAMPUS: "SEE" }, { organisations: ["north"] }), "only"), false);
  assert.equal(await mayRunDrive(made({ OPENINGS: "MANAGE" }, { organisations: ["north"] }), "only"), false, "a campus drive is not an opening's");
  assert.equal(await mayRunDrive(made({ OPENINGS: "MANAGE" }, { openings: ["job"] }), "dj"), true);
  assert.deepEqual([await mayChangeTest(north, "t-north"), await mayChangeTest(north, "t-both"), await mayChangeTest(north, "t-job")], [true, false, false]);
  const attempts = async (u: SessionUser) => (await Promise.all(["at-nia", "at-sam", "at-joy"].map((a) => attemptInSight(sightOf(u), a)))).map((a) => a?.id).filter(Boolean);
  assert.deepEqual(await attempts(north), ["at-nia"]);
  assert.deepEqual(await attempts(made({ TESTS: "SEE", CANDIDATES: "SEE" }, { openings: ["job"] })), ["at-joy"]);
  assert.deepEqual(await attempts(made({})), []);
});

t("results: of the job they applied for, not of another job's test they took for their college", async () => {
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", status, "createdById") VALUES ('dj2', 'Job two', 'dev', 'RUNNING', 'admin')`);
  await d.query(`INSERT INTO "Opening"(id, "driveId", description, places, state, "createdById") VALUES ('job2', 'dj2', 'x', 1, 'DRAFT', 'admin')`);
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, "assessmentId") VALUES ('r-job2', 'dj2', 1, 'Test', 'TEST', 't-both')`);
  await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "userId", "movedAt", "movedById") VALUES ('ap-sam', 'job', 'Sam', 'sam@example.test', 'Our site', 'x', now(), 'sam', now(), 'admin')`);
  const sees = async (more: Partial<Staff>, a = "at-sam") => !!(await attemptInSight(sightOf(made({ TESTS: "SEE", CANDIDATES: "SEE" }, more)), a));
  assert.equal(await sees({ openings: ["job", "job2"] }), false, "Sam applied for job one; the test is job two's");
  assert.equal(await sees({ openings: null }), false, "nor for whoever has every job");
  assert.equal(await sees({ openings: ["job", "job2"] }, "at-joy"), true);
  assert.equal(await sees({ openings: null }, "at-joy"), true);
  await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "userId", "movedAt", "movedById") VALUES ('ap-sam2', 'job2', 'Sam', 'sam@example.test', 'Our site', 'x', now(), 'sam', now(), 'admin')`);
  assert.equal(await sees({ openings: ["job", "job2"] }), true);
  assert.equal(await sees({ openings: ["job"] }), false);
});

t("a round's interviews: of the people they reach in it", async () => {
  const north = made({ INTERVIEWS: "MANAGE", CANDIDATES: "SEE", CAMPUS: "SEE" }, { organisations: ["north"] });
  assert.deepEqual([await reachesRound(north, "r-both", "nia"), await reachesRound(north, "r-both", "sam"), await reachesRound(north, "r-job", "joy")], [true, false, false]);
});

t("openings: those given, or all; a new one only with all; a mandate's never", async () => {
  const given = made({ OPENINGS: "MANAGE" }, { openings: ["job"] }), looks = made({ OPENINGS: "SEE" }, { openings: null });
  assert.deepEqual(await each(BOTH, (l) => reachesOpening(given, "job", l)), [true, true]);
  assert.deepEqual(await each(BOTH, (l) => reachesOpening(looks, "job", l)), [true, false]);
  assert.deepEqual(await each(BOTH, (l) => reachesOpening(made({ OPENINGS: "MANAGE" }), "job", l)), [false, false]);
  assert.deepEqual([await reachesApplications(given, ["ap"]), await reachesApplications(given, ["ap", "gone"]), await reachesApplications(made({ OPENINGS: "MANAGE" }), ["ap"])], [true, false, false]);
  assert.deepEqual([startsOpenings(given), startsOpenings(looks), startsOpenings(made({ OPENINGS: "MANAGE" }, { openings: null }))], [false, false, true]);
  assert.equal(await prisma.opening.count({ where: openingsOf(made({ OPENINGS: "SEE" })) }), 0);
});

t("mandates: theirs or all, and only whoever reaches all runs them", async () => {
  const own = made({ FIELD: "MANAGE" }), all = made({ FIELD: "MANAGE" }, { allMandates: true }), looks = made({ FIELD: "SEE" }, { allMandates: true });
  assert.deepEqual([reachOf(own), reachOf(all), reachOf(made({ CAMPUS: "MANAGE" }, { allMandates: true }))], [{ assigneeId: "omar" }, { mandates: "all" }, null]);
  assert.deepEqual([own, all, looks].map(runsField), [false, true, false]);
  assert.deepEqual([own, all, looks].map(worksField), [true, true, false]);
});
