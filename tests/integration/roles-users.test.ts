// roles-and-users tasks 13 and 14: roles a company makes, and who has them (FR-4 to FR-9, BR-2, BR-3, DESIGN section 8).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { listRoles, makeStarters, removeRole, saveRole, type RoleInput } from "../../src/lib/roles/roles";
import { structureChoices } from "../../src/lib/people/access";
import { giveOpening, listUsers, saveUser, type UserInput } from "../../src/lib/roles/users";
import { asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const ME = { id: "admin" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const role = (x: Partial<RoleInput> = {}): RoleInput => ({ id: null, revision: 0, name: "Recruiter North", levels: { CAMPUS: "MANAGE" }, ticks: [], ...x });
const user = (x: Partial<UserInput> = {}): UserInput => ({
  id: null, name: "Asha Rao", email: "asha.rao@example.test", role: "VIEWER", collegeId: null, organisations: "none", organisationIds: [], openings: "given", mandates: "given", employees: "none", entityIds: [], locationIds: [], ...x });
const account = (id: string) => prisma.user.findUniqueOrThrow({ where: { id }, include: { staffAccess: true, employeeAccess: true } });
const lastLog = (action: string) => prisma.auditLog.findFirstOrThrow({ where: { action }, orderBy: { createdAt: "desc" } });

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('north', 'North College', 'N'), ('south', 'South College', 'S')`);
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('dev', 'Developer')`);
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", status, "createdById") VALUES ('d1', 'Job one', 'dev', 'RUNNING', 'admin')`);
  await d.query(`INSERT INTO "Opening"(id, "driveId", description, places, state, "createdById") VALUES ('o1', 'd1', 'x', 1, 'DRAFT', 'admin')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('hema', 'Hema', 'HR', 'x', 'hema@example.test'), ('ina', 'Ina', 'INTERVIEWER', 'x', 'ina@example.test'), ('cand', 'Cand', 'CANDIDATE', 'x', 'cand@example.test')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "grantedById", "updatedAt") VALUES ('hema', true, 'admin', now())`);
});
after(async () => { await d?.close(); });

t("two roles to start with, made once, also when two admins open the page at the same moment", async () => {
  await Promise.all([makeStarters(ME), makeStarters(ME)]);
  const first = await listRoles();
  assert.deepEqual(first.map((r) => [r.name, r.people, r.ticks]), [["Campus recruiter", 0, []], ["Experienced recruiter", 0, []]]);
  for (const r of first) await removeRole(ME, r.id);
  await makeStarters(ME);
  assert.deepEqual(await listRoles(), [], "one that was removed stays away");
});

t("a role brings what its modules need, keeps its name for itself, and its changes are in the log", async () => {
  const { id } = await saveRole(ME, role());
  const was = await prisma.staffRole.findUniqueOrThrow({ where: { id } });
  assert.deepEqual(was.levels, { CAMPUS: "MANAGE", CANDIDATES: "SEE" });
  await refused(saveRole(ME, role({ name: "recruiter  NORTH " })), /already a role with this name/);
  for (const name of ["HR", "company admin"]) await refused(saveRole(ME, role({ name })), /one of Axiom’s own roles/);
  await refused(saveRole(ME, role({ name: " a " })), /name/);
  await refused(saveRole(ME, role({ name: "Empty", levels: {} })), /at least one/);
  await refused(saveRole(ME, role({ name: "Odd", levels: { USERS: "MANAGE", CAMPUS: "OWN" } as never })), /at least one/);
  await saveRole(ME, role({ id, revision: was.revision, levels: { CAMPUS: "SEE" }, ticks: ["DOWNLOADS", "ROOT" as never] }));
  const now = await prisma.staffRole.findUniqueOrThrow({ where: { id } });
  assert.deepEqual([now.levels, now.ticks, now.revision], [{ CAMPUS: "SEE", CANDIDATES: "SEE" }, ["DOWNLOADS"], was.revision + 1]);
  const { actorId, meta } = await lastLog("role.change");
  assert.deepEqual([actorId, meta], ["admin", { before: { name: "Recruiter North", levels: was.levels, ticks: [] }, after: { name: "Recruiter North", levels: now.levels, ticks: ["DOWNLOADS"] }, people: 0 }]);
  await refused(saveRole(ME, role({ id, revision: was.revision })), /changed this role/); // the second of two admins
  await refused(saveRole(ME, role({ id: "gone", revision: 1 })), /no longer exists/);
});

t("a new user: the role, only the reach its questions ask for, a password shown once, and the log", async () => {
  const { id: roleId } = await saveRole(ME, role({ name: "North desk" }));
  const made = await saveUser(ME, user({ role: `made:${roleId}`, organisations: "chosen", organisationIds: ["north", "north"], openings: "all", mandates: "all", employees: "everyone" }));
  assert.match(made.password!, /^.{8,}$/);
  const a = await account(made.id);
  assert.deepEqual([a.role, a.mustChangePassword, a.email, a.employeeAccess], ["STAFF", true, "asha.rao@example.test", null], "nobody asked about employees");
  assert.deepEqual(a.staffAccess && [a.staffAccess.roleId, a.staffAccess.allOrganisations, a.staffAccess.organisationIds, a.staffAccess.allOpenings, a.staffAccess.allMandates], [roleId, false, ["north"], true, false]);
  const { meta } = await lastLog("staff.create");
  assert.deepEqual(meta, { after: { role: "STAFF", roleName: "North desk", organisations: ["north"], openings: "all" } });
  assert.ok(!JSON.stringify(meta).includes("asha.rao"));

  await refused(saveUser(ME, user({ role: `made:${roleId}`, email: "two@example.test", organisations: "chosen" })), /at least one organisation/);
  await refused(saveUser(ME, user({ role: `made:${roleId}`, email: "two@example.test", organisations: "chosen", organisationIds: ["nowhere"] })), /from the list/);
  await refused(saveUser(ME, user({ role: "made:gone", email: "two@example.test" })), /no longer exists/);
  for (const bad of ["CANDIDATE", "STAFF", "ROOT", ""]) await refused(saveUser(ME, user({ role: bad, email: "two@example.test" })), /Choose a role/);
  await refused(saveUser(ME, user({ email: "cand@example.test" })), /already/);
  await refused(saveUser(ME, user({ email: "HEMA@example.test" })), /already/);
  await refused(saveUser(ME, user({ email: "not an email" })), /valid email/);
  await refused(saveUser(ME, user({ role: "COLLEGE_ADMIN", email: "two@example.test" })), /organisation/);
  assert.equal(await prisma.user.count({ where: { email: "two@example.test" } }), 0);
  await refused(removeRole(ME, roleId), /1 person has this role/);
});

t("from HR to a company's own role the access to employees is chosen again, and back", async () => {
  const { id: roleId } = await saveRole(ME, role({ name: "Leave desk", levels: { TIME: "MANAGE" } }));
  const hema = user({ id: "hema", name: "Hema", email: "hema@example.test", role: `made:${roleId}` });
  await saveUser(ME, hema);
  assert.deepEqual([(await account("hema")).role, (await account("hema")).employeeAccess], ["STAFF", null]);
  await saveUser(ME, { ...hema, employees: "chosen", locationIds: ["pune"] });
  assert.deepEqual((await account("hema")).employeeAccess?.locationIds, ["pune"]);
  await refused(saveUser(ME, { ...hema, employees: "chosen" }), /at least one legal entity or location/);
  await refused(saveUser(ME, { ...hema, employees: "chosen", locationIds: ["acme"] }), /from the list/);
  await saveUser(ME, { ...hema, role: "VIEWER", employees: "everyone" });
  assert.deepEqual([(await account("hema")).role, (await account("hema")).employeeAccess, (await account("hema")).staffAccess], ["VIEWER", null, null]);
  const { meta } = await lastLog("staff.change");
  assert.deepEqual(meta, { before: { role: "STAFF", roleName: "Leave desk", employees: { entityIds: [], locationIds: ["pune"] } }, after: { role: "VIEWER" } });
  await saveUser(ME, { ...hema, role: "HR", employees: "everyone" });
  assert.equal((await account("hema")).employeeAccess?.everyone, true);
});

t("a place someone was given stays in the list when it is retired, so saving doesn't take it away", async () => {
  await d.query(`INSERT INTO "OrgItem"(id, kind, name, "retiredOn") VALUES ('old-place', 'LOCATION', 'Old place', '2024-01-01')`);
  const has = async (...given: string[]) => !!(await structureChoices(given)).LOCATION?.some((i) => i.id === "old-place");
  assert.deepEqual([await has(), await has("old-place")], [false, true]);
});

t("test teams end, openings are taken back, and only whoever works openings can be given one", async () => {
  await d.query(`INSERT INTO "Assessment"(id, title, description, instructions, "durationMinutes", "questionCount", "categoryMix", "difficultyMix", proctoring, "createdById", "startsAt", "endsAt", published, "updatedAt")
    VALUES ('t1', 'T', '', '', 30, 10, '{}', '{}', '{}', 'admin', now(), now(), true, now())`);
  await d.query(`INSERT INTO "AssessmentMember"(id, "assessmentId", "userId", "addedById") VALUES ('m1', 't1', 'ina', 'admin')`);
  const { id: roleId } = await saveRole(ME, role({ name: "Jobs", levels: { OPENINGS: "MANAGE" } })), { id: reads } = await saveRole(ME, role({ name: "Jobs to read", levels: { OPENINGS: "SEE" } }));
  const ina = user({ id: "ina", name: "Ina", email: "ina@example.test", role: `made:${roleId}` });
  await refused(giveOpening(ME, "o1", ["ina"]), /from the list/);
  assert.equal((await saveUser(ME, ina)).teams, 1);
  assert.equal(await prisma.assessmentMember.count({ where: { userId: "ina" } }), 0);
  await giveOpening(ME, "o1", ["ina"]);
  assert.deepEqual((await lastLog("opening.given")).meta, { before: [], after: ["ina"] });
  await giveOpening({ id: "ina" }, "o1", []);
  assert.equal(await prisma.openingPerson.count(), 1, "one's own stays as it is, and the rest is saved");
  await refused(giveOpening(ME, "gone", ["ina"]), /no longer exists/);
  await saveUser(ME, { ...ina, role: `made:${reads}` });
  assert.equal(await prisma.openingPerson.count(), 1, "still a role with openings");
  await saveUser(ME, { ...ina, role: "VIEWER" });
  assert.equal(await prisma.openingPerson.count(), 0);
});

t("an employee's sign-in takes the role and a new password; going back needs the record", async () => {
  const rec = await person("Emma Employee", {}, "2023-01-01", "emma@example.test");
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('emma', 'Emma', 'EMPLOYEE', 'known', 'emma@example.test')`);
  await d.query(`UPDATE "Employee" SET "userId" = 'emma' WHERE id = '${rec}'`);
  const r = await saveUser(ME, user({ name: "Emma Else", email: "emma@example.test", role: "INTERVIEWER" })), a = await account("emma");
  assert.deepEqual([r.id, r.joined, a.role, a.mustChangePassword, a.passwordHash === "known"], ["emma", true, "INTERVIEWER", true, false]);
  assert.ok(r.password);
  const left = await person("Lena Left", {}, "2023-01-01", "lena@example.test");
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('lena', 'Lena', 'EMPLOYEE', 'x', 'lena@example.test')`);
  await d.query(`UPDATE "Employee" SET "userId" = 'lena' WHERE id = '${left}'`);
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2024-01-31', reason = 'RESIGNED' WHERE "employeeId" = '${left}'`);
  await refused(saveUser(ME, user({ name: "Lena", email: "lena@example.test", role: "VIEWER" })), /last day has passed/);
  assert.equal((await saveUser(ME, user({ id: "emma", name: "Emma", email: "emma@example.test", role: "EMPLOYEE" }))).password, null);
  await refused(saveUser(ME, user({ id: "ina", name: "Ina", email: "ina@example.test", role: "EMPLOYEE" })), /linked to an employee record/);
  await d.query(`UPDATE "User" SET active = false WHERE id = 'emma'`);
  await refused(saveUser(ME, user({ email: "emma@example.test" })), /sign-in is stopped/);
});

t("nobody changes their own role or reach, candidates aren't changed here, and the last Company Admin stays", async () => {
  const me = user({ id: "admin", name: "Asha Admin", email: "asha@example.test", role: "SUPER_ADMIN" });
  await refused(saveUser(ME, me), /your own/);
  await refused(saveUser({ id: "hema" }, { ...me, role: "HR" }), /at least one active Company Admin/);
  await refused(saveUser(ME, user({ id: "cand", email: "cand@example.test" })), /Candidates/);
  await refused(saveUser(ME, user({ id: "gone" })), /no longer exists/);
});

t("the list: search, one role, reach in words", async () => {
  const all = await listUsers({ q: "", role: "", page: 1 });
  assert.ok(all.rows.every((r) => r.id !== "cand" && r.id !== "emma") && all.total === all.rows.length);
  const asha = (await listUsers({ q: "asha rao", role: "", page: 1 })).rows;
  assert.deepEqual(asha.map((r) => [r.roleName, r.reach]), [["North desk", "North College. All openings"]]);
  assert.deepEqual((await listUsers({ q: "", role: "HR", page: 1 })).rows.map((r) => [r.id, r.reach]), [["hema", "Every employee"]]);
  const made = (await listRoles()).find((r) => r.name === "North desk")!;
  assert.deepEqual((await listUsers({ q: "", role: `made:${made.id}`, page: 1 })).rows.length, 1);
  assert.equal((await listUsers({ q: "100%", role: "", page: 1 })).total, 0);
});
