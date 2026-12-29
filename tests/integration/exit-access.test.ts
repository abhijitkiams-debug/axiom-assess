// time-and-exit task 16: closing access for every kind of account (FR-B10, AC-B3, BR-2).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { accessOf, closeAccess, closeOther } from "../../src/lib/exit/access";
import { findExit, openExit } from "../../src/lib/exit/exits";
import { viewerFor } from "../../src/lib/people/access";
import { admin, hrPune, NOW } from "../helpers/leave";
import { asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('hr-all', 'Hr All', 'HR', 'x', 'all@example.test'), ('hr-pune', 'Hr Pune', 'HR', 'x', 'hr@example.test')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('hr-all', true, '{}', '{}', 'admin', now()), ('hr-pune', false, '{beta}', '{}', 'admin', now())`);
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const hr = () => viewerFor({ id: "hr-all", role: "HR", email: "all@example.test" }, NOW);
const active = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).active;
let n = 0;
/** Someone with an account of this role, linked or only with the same email, and an open exit. */
async function leaver(role: string, linked = true) {
  const user = `acc${++n}`, email = `${user}@example.test`, id = await person(`Person ${user}`, {}, "2023-01-01", email);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('${user}', '${user}', '${role}', 'x', '${email}')`);
  if (linked) await prisma.employee.update({ where: { id }, data: { userId: user } });
  return { user, id, exit: await openExit(await admin(), id, { kind: "DISMISSED", note: "" }) };
}

for (const role of ["EMPLOYEE", "HR", "INTERVIEWER", "VIEWER", "CANDIDATE"]) t(`${role}: linked, closed at once; the account stays, switched off, and it is logged`, async () => {
  const x = await leaver(role);
  assert.deepEqual(await closeAccess(await hr(), x.exit), { closed: [`${x.user}@example.test`], stillOpen: [] });
  assert.equal(await active(x.user), false, "the session check on every click refuses an account that is switched off");
  const { exit } = (await findExit(await admin(), x.exit))!;
  assert.deepEqual([exit.accessClosedById, !!exit.accessClosedAt], ["hr-all", true]);
  assert.equal(await prisma.auditLog.count({ where: { action: "employee.exit", entityId: x.id, meta: { path: ["did"], equals: "access closed" } } }), 1);
  await refused(closeAccess(await hr(), x.exit), /already closed/);
});

for (const role of ["INTERVIEWER", "CANDIDATE", "HR", "EMPLOYEE"]) t(`${role}: not linked is shown as still open, and only a Company Admin closes it`, async () => {
  const x = await leaver(role, false), v = await hr();
  const found = (await findExit(v, x.exit))!;
  assert.deepEqual((await accessOf(found.person)).other.map((o) => [o.id, o.role]), [[x.user, role]]);
  assert.deepEqual(await closeAccess(v, x.exit), { closed: [], stillOpen: [`${x.user}@example.test`] });
  // HR types the work email, so an address alone never lets HR switch off somebody's account.
  await refused(closeOther(v, x.exit, x.user), /Only a Company Admin/);
  assert.equal(await active(x.user), true);
  await closeOther(await admin(), x.exit, x.user);
  assert.equal(await active(x.user), false);
});

t("an account that belongs to someone else can't be closed from here", async () => {
  const x = await leaver("EMPLOYEE"), y = await leaver("EMPLOYEE");
  await refused(closeOther(await admin(), x.exit, y.user), /changed/);
  await prisma.employee.update({ where: { id: x.id }, data: { workEmail: `${y.user}@example.test` } });
  assert.deepEqual((await accessOf((await findExit(await hr(), x.exit))!.person)).other, []);
  await refused(closeOther(await admin(), x.exit, y.user), /changed/);
  await prisma.employee.update({ where: { id: x.id }, data: { workEmail: "all@example.test", userId: null } });
  await refused(closeOther(await hr(), x.exit, "hr-all"), /not found/);
  assert.equal(await active(y.user), true);
});

t("a Company Admin's account: only another Company Admin closes it, and never the last one", async () => {
  const x = await leaver("SUPER_ADMIN");
  await refused(closeAccess(await hr(), x.exit), /Only a Company Admin/);
  await closeAccess(await admin(), x.exit);
  const y = await leaver("SUPER_ADMIN");
  await prisma.user.update({ where: { id: "admin" }, data: { active: false } });
  await refused(closeAccess(await admin(), y.exit), /without a Company Admin/);
  await prisma.user.update({ where: { id: "admin" }, data: { active: true } });
  assert.equal(await active(y.user), true);
});

t("HR for another place, a manager and the person find no exit to close", async () => {
  const x = await leaver("EMPLOYEE");
  await refused(closeAccess(await hrPune(), x.exit), /not found/);
  await refused(closeAccess(await viewerFor({ id: x.user, role: "EMPLOYEE", email: null as unknown as string }, NOW), x.exit), /not found/);
});

t("an underscore in a work email stands for itself: a colleague's account is neither shown nor closed", async () => {
  const x = await leaver("EMPLOYEE", false);
  await prisma.employee.update({ where: { id: x.id }, data: { workEmail: "a_b@example.test" } });
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('axb', 'Axb', 'HR', 'x', 'axb@example.test')`);
  assert.deepEqual((await accessOf((await findExit(await hr(), x.exit))!.person)).other, []);
  await refused(closeOther(await admin(), x.exit, "axb"), /changed/);
});
