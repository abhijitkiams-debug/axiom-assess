// hrms-foundation release 7, tasks 44 to 46: the directory, a manager's team, groups and hiring evidence (AC-B1, AC-B7, FR-B9 to FR-B12).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { listDirectory, listPeople, viewerFor, type Viewer } from "../../src/lib/people/access";
import { changeValues, setLeaving } from "../../src/lib/people/changes";
import { deleteGroup, membersOf, readRules, saveGroup } from "../../src/lib/people/groups";
import { hiringOf, setCandidate } from "../../src/lib/people/hiring";
import { linkSignIn, stopSignIn } from "../../src/lib/people/signins";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const p = {} as Record<"boss" | "lead" | "rep" | "other" | "joiner" | "left", string>;
const user = (id: string, role: string, login = "NULL") => d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "loginId") VALUES ('${id}', '${id}', '${role}', 'x', '${id}@example.test', ${login})`);
const view = (id: string, role: "SUPER_ADMIN" | "HR" | "EMPLOYEE", on = TODAY) => asHome(() => viewerFor({ id, role, email: null }, on));
const version = async (id: string) => (await d.query<{ version: number }>(`SELECT version FROM "Employee" WHERE id = '${id}'`))[0].version;

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "OrgItem"(id, kind, name, "parentId") VALUES ('credit', 'DEPARTMENT', 'Credit risk', 'risk'), ('cards', 'DEPARTMENT', 'Cards', 'credit'), ('lead', 'DESIGNATION', 'Lead', NULL)`);
  p.boss = await person("Bo Boss", { DEPARTMENT: "risk", DESIGNATION: "lead" }, "2020-01-01", "bo@example.test");
  p.lead = await person("Lee Lead", { DEPARTMENT: "credit", MANAGER: p.boss, GRADE: "g4" });
  p.rep = await person("Ray Rep", { DEPARTMENT: "cards", MANAGER: p.lead, LOCATION: "pune", GRADE: "g3" });
  p.other = await person("Ola Other", { DEPARTMENT: "sales", LEGAL_ENTITY: "beta", EMPLOYMENT_TYPE: "INTERN" });
  p.joiner = await person("Jo Joiner", { DEPARTMENT: "risk" }, "2027-02-01");
  p.left = await person("Lou Left", { DEPARTMENT: "risk" });
  await asHome(async () => setLeaving(ACTOR, p.left, 1, { noticeFrom: null, lastDay: "2026-12-01", reason: "x" }));
  for (const [id, who] of [["bo", p.boss], ["lee", p.lead], ["jo", p.joiner]]) { await user(id, "EMPLOYEE"); await d.query(`UPDATE "Employee" SET "userId" = '${id}' WHERE id = '${who}'`); }
});
after(async () => { await d?.close(); });

test("the directory: what hr-home D8 lists of everyone working here, and nothing else (FR-B9, FR-C7)", opts, async () => {
  const look = async (v: Viewer, q = "") => asHome(() => listDirectory(v, q, 1));
  const all = await look(await view("lee", "EMPLOYEE"));
  assert.deepEqual(all.rows.map((r) => r.name), ["Bo Boss", "Lee Lead", "Ola Other", "Ray Rep"], "nobody who left or has not joined");
  assert.equal(all.total, 4);
  assert.deepEqual(all.rows[0], { id: p.boss, name: "Bo Boss", workEmail: "bo@example.test", designation: "Lead", department: "Risk", location: "Bengaluru", manager: null });
  assert.equal(all.rows[1].manager, "Bo Boss");
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2026-12-01' WHERE "employeeId" = '${p.boss}'`);
  assert.equal((await look(await view("lee", "EMPLOYEE"))).rows[0].manager, null, "a manager who has left is nobody to go to");
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = NULL WHERE "employeeId" = '${p.boss}'`);
  for (const [q, names] of [["cards", ["Ray Rep"]], ["PUNE", ["Ray Rep"]], ["bo@", ["Bo Boss"]], ["100%", []]] as const) assert.deepEqual((await look(await view("lee", "EMPLOYEE"), q)).rows.map((r) => r.name), names, q);
  assert.equal((await look(await view("jo", "EMPLOYEE"))).total, 0, "not before they join");
});

test("a manager's team is everyone under them, until the day that changes (AC-B1)", opts, async () => {
  const team = async (id: string, on = TODAY) => { const v = await view(id, "EMPLOYEE", on); return (await asHome(() => listPeople(v, { asOf: v.today, q: "", status: "current", page: 1, team: true }))).rows.map((r) => r.name); };
  assert.deepEqual(await team("bo"), ["Lee Lead", "Ray Rep"]);
  assert.deepEqual(await team("lee"), ["Ray Rep"]);
  await asHome(async () => changeValues(ACTOR, p.rep, await version(p.rep), { values: { MANAGER: p.other }, startsOn: "2027-01-10", reason: "x" }));
  assert.deepEqual([await team("lee", "2027-01-09"), await team("lee", "2027-01-10"), await team("bo", "2027-01-10")], [["Ray Rep"], [], ["Lee Lead"]]);
  const admin = await view("admin", "SUPER_ADMIN");
  assert.equal((await asHome(() => listPeople(admin, { asOf: TODAY, q: "", status: "current", page: 1, team: true }))).total, 0, "their team, not everyone they look after");
});

test("a group: any within a field, all of the fields, departments with those inside them, people working here (FR-B11)", opts, async () => {
  const admin = await view("admin", "SUPER_ADMIN");
  const who = async (rules: object, v = admin) => (await asHome(() => membersOf(v, readRules(rules)))).names;
  assert.deepEqual(await who({ DEPARTMENT: ["risk"] }), ["Bo Boss", "Lee Lead", "Ray Rep"]);
  assert.deepEqual(await who({ DEPARTMENT: ["credit", "sales"] }), ["Lee Lead", "Ola Other", "Ray Rep"]);
  assert.deepEqual(await who({ DEPARTMENT: ["risk"], LOCATION: ["pune"] }), ["Ray Rep"]);
  assert.deepEqual(await who({ GRADE: ["g3", "g4"] }), ["Lee Lead", "Ray Rep"]);
  assert.deepEqual(await who({ EMPLOYMENT_TYPE: ["INTERN"] }), ["Ola Other"]);
  assert.deepEqual(await who({ LOCATION: ["gone"] }), [], "a value that no longer exists matches nobody");
  assert.equal((await asHome(() => membersOf(admin, {}))).total, 4, "no rule: everyone");
  assert.deepEqual(readRules({ DEPARTMENT: "risk", LOCATION: [1, "pune"], MANAGER: ["x"], GRADE: [] }), { LOCATION: ["pune"] }, "only what we know");
  await user("hr", "HR");
  await d.query(`INSERT INTO "EmployeeAccess"("userId", "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('hr', '{}', '{pune}', 'admin', now())`);
  assert.deepEqual(await who({ DEPARTMENT: ["risk"] }, await view("hr", "HR")), ["Ray Rep"], "HR sees members only where they look after people");
  await asHome(async () => changeValues(ACTOR, p.lead, await version(p.lead), { values: { DEPARTMENT: "sales" }, startsOn: TODAY, reason: "x" }));
  assert.deepEqual(await who({ DEPARTMENT: ["risk"] }), ["Bo Boss", "Ray Rep"], "someone who moves leaves the group by themselves");
});

test("saving a group: real values, a name of its own, logged; and it can be changed and deleted", opts, async () => {
  const save = (id: string | null, name: string, rules: object) => asHome(() => saveGroup(ACTOR, id, { name, rules: readRules(rules) }));
  const id = await save(null, "Risk team", { DEPARTMENT: ["risk"] });
  await refused(save(null, "risk TEAM", {}), /already/);
  await refused(save(null, "Wrong", { DEPARTMENT: ["blr"] }), /list/);
  await refused(save(null, "Wrong", { EMPLOYMENT_TYPE: ["BOSS"] }), /list/);
  assert.equal(await save(id, "Risk Team", { DEPARTMENT: ["risk"], GRADE: ["g3"] }), id);
  assert.deepEqual((await d.query(`SELECT name, rules FROM "PeopleGroup"`)), [{ name: "Risk Team", rules: { DEPARTMENT: ["risk"], GRADE: ["g3"] } }]);
  await asHome(() => deleteGroup(ACTOR, id));
  await refused(asHome(() => deleteGroup(ACTOR, id)), /found/);
  await refused(save(id, "Ghost", {}), /found/);
  assert.deepEqual((await d.query<{ action: string }>(`SELECT action FROM "AuditLog" WHERE entity = 'group' ORDER BY "createdAt"`)).map((x) => x.action), ["group.add", "group.edit", "group.delete"]);
});

test("hiring evidence: HR points a record at the candidate they were hired from, and sees their results there (FR-B12)", opts, async () => {
  await user("cand", "CANDIDATE", "'KIA-7'");
  const set = async (id: string, who: string | null) => { const v = await version(id); return asHome(() => setCandidate(ACTOR, id, v, who)); };
  await refused(set(p.rep, "nobody@example.test"), /No candidate/);
  await refused(set(p.rep, "bo@example.test"), /No candidate/);
  await set(p.rep, " kia-7 ");
  await refused(set(p.other, "cand@example.test"), /Ray Rep|another employee/);
  await d.query(`INSERT INTO "Assessment"(id, title, "createdById", "durationMinutes", "questionCount", "categoryMix", "difficultyMix", "iqWeight", "startsAt", "endsAt", proctoring, "updatedAt") VALUES ('t', 'Aptitude', 'admin', 30, 1, '{}', '{}', 0, now(), now(), '{}', now())`);
  await d.query(`INSERT INTO "Attempt"(id, "assessmentId", "candidateId", status, "deadlineAt", "submittedAt", items, iq, "combinedScore", "companyId") VALUES ('a1', 't', 'cand', 'SUBMITTED', now(), now(), '[]', 118, 81.5, 'home')`);
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('r', 'Analyst')`);
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", "createdById") VALUES ('dr', 'Campus 2026', 'r', 'admin')`);
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind) VALUES ('ro', 'dr', 1, 'Final interview', 'INTERVIEW')`);
  await d.query(`INSERT INTO "InterviewBooking"(id, "roundId", "studentId", "interviewerId", "startsAt", minutes, "createdById") VALUES ('b', 'ro', 'cand', 'admin', now(), 30, 'admin')`);
  await d.query(`INSERT INTO "Scorecard"("bookingId", ratings, recommendation, notes, "updatedAt") VALUES ('b', '{"Clarity":4,"Depth":5}', 'HIRE', 'secret note', now())`);
  const h = await asHome(() => hiringOf("cand"));
  assert.deepEqual([h?.name, h?.loginId, h?.attempts.map((a) => [a.id, a.title, a.iq, a.score]), h?.interviews.map((i) => [i.id, i.round, i.recommendation, i.rating])], ["cand", "KIA-7", [["a1", "Aptitude", 118, 81.5]], [["b", "Final interview", "HIRE", 4.5]]]);
  assert.ok(!JSON.stringify(h).includes("secret note"), "the notes stay with the interview");
  await d.query(`UPDATE "Employee" SET "workEmail" = 'cand@example.test' WHERE id = '${p.rep}'`);
  await asHome(() => linkSignIn(ACTOR, p.rep, "cand"));
  await refused(set(p.rep, null), /sign in with/);
  await asHome(() => stopSignIn(ACTOR, p.rep));
  await set(p.rep, null);
  assert.deepEqual(await d.query(`SELECT "candidateId" FROM "Employee" WHERE id = '${p.rep}'`), [{ candidateId: null }]);
});
