// hrms-foundation release 5, tasks 30 and 32: who may see whom, in one record and in every list and count (AC-B1, AC-B2, AC-B6, BR-5, BR-6),
// and structure that is in use cannot be retired.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { findPerson, listPeople, managerChoices, managerFrom, mayManage, peopleWhere, seen, setEmployeeAccess, viewerFor, type Person, type Viewer } from "../../src/lib/people/access";
import { changeValues, retireItem, saveItem, setLeaving } from "../../src/lib/people/changes";
import type { Role } from "../../src/lib/session";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const P = {} as Record<"head" | "mgr" | "ann" | "ben" | "cat" | "hrRow" | "gone" | "soon" | "bare", string>;

const USERS: Record<string, { role: Role; email?: string }> = {
  "hr-none": { role: "HR" }, "hr-all": { role: "HR" }, "hr-pune": { role: "HR", email: "hr.pune@example.test" }, "hr-acme": { role: "HR" }, "hr-acme-pune": { role: "HR" },
  "u-mgr": { role: "INTERVIEWER" }, "u-ann": { role: "VIEWER" }, "u-gone": { role: "INTERVIEWER" }, "u-none": { role: "INTERVIEWER" }, "u-college": { role: "COLLEGE_ADMIN" },
};

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const [id, u] of Object.entries(USERS)) await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('${id}', '${id}', '${u.role}', 'x', ${u.email ? `'${u.email}'` : "NULL"})`);
  // head <- mgr <- ann (Pune), ben (Bengaluru); cat is in the other entity, in Pune.
  P.head = await person("Head Person");
  P.mgr = await person("Manager Person", { MANAGER: P.head });
  P.ann = await person("Ann Pune", { MANAGER: P.mgr, LOCATION: "pune" });
  P.ben = await person("Ben Bengaluru", { MANAGER: P.mgr, DEPARTMENT: "risk" });
  P.cat = await person("Cat Pune", { LEGAL_ENTITY: "beta", LOCATION: "pune", MANAGER: P.head });
  P.hrRow = await person("Hari Pune", { LOCATION: "pune" }, "2023-01-01", "hr.pune@example.test"); // the HR user's own record, not linked yet
  P.gone = await person("Gone Pune", { LOCATION: "pune" });
  P.soon = await person("Soon Pune", { LOCATION: "pune", MANAGER: P.mgr }, "2027-02-01");
  P.bare = await person("Bare");
  await d.query(`DELETE FROM "EmploymentChange" WHERE "employeeId" = '${P.bare}' AND field IN ('LEGAL_ENTITY', 'LOCATION')`); // no place known
  await d.query(`UPDATE "Employee" SET "userId" = CASE id WHEN '${P.mgr}' THEN 'u-mgr' WHEN '${P.ann}' THEN 'u-ann' ELSE 'u-gone' END WHERE id IN ('${P.mgr}', '${P.ann}', '${P.gone}')`);
  await asHome(() => setLeaving(ACTOR, P.gone, 1, { noticeFrom: null, lastDay: "2026-12-01", reason: "Resigned" }));
  const grant = (id: string, x: Parameters<typeof setEmployeeAccess>[2]) => asHome(() => setEmployeeAccess(ACTOR, id, x));
  await grant("hr-all", { everyone: true, entityIds: [], locationIds: [] });
  await grant("hr-pune", { everyone: false, entityIds: [], locationIds: ["pune"] });
  await grant("hr-acme", { everyone: false, entityIds: ["acme"], locationIds: [] });
  await grant("hr-acme-pune", { everyone: false, entityIds: ["acme"], locationIds: ["pune"] });
});
after(async () => { await d?.close(); });

const viewer = (id: string, today = TODAY) => asHome(() => viewerFor({ id, role: id === "admin" ? "SUPER_ADMIN" : USERS[id].role, email: USERS[id]?.email ?? null }, today));
const names = (ids: string[]) => ids.map((id) => Object.entries(P).find(([, v]) => v === id)?.[0] ?? id).sort();
const everyone = () => asHome(() => prisma.$queryRaw<Person[]>`SELECT * FROM employees_as_of(${TODAY}::date)`);
const levels = async (v: Viewer) => Object.fromEntries((await everyone()).map((t) => [names([t.id])[0], seen(v, t)]));

test("each role sees exactly what the table in the spec says (AC-B1)", opts, async () => {
  const none = { head: "none", mgr: "none", ann: "none", ben: "none", cat: "none", hrRow: "none", gone: "none", soon: "none", bare: "none" };
  const all = Object.fromEntries(Object.keys(none).map((k) => [k, "full"]));
  assert.deepEqual(await levels(await viewer("admin")), all);
  assert.deepEqual(await levels(await viewer("hr-none")), none, "HR sees nobody until Company Admin allows it");
  assert.deepEqual(await levels(await viewer("hr-all")), all);
  assert.deepEqual(await levels(await viewer("hr-pune")), { ...none, ann: "full", cat: "full", hrRow: "full", gone: "full", soon: "full" });
  assert.deepEqual(await levels(await viewer("hr-acme-pune")), { ...none, ann: "full", hrRow: "full", gone: "full", soon: "full" }, "both must match");
  const directory = { ...none, head: "directory", mgr: "directory", ann: "directory", ben: "directory", cat: "directory", hrRow: "directory", bare: "directory" };
  assert.deepEqual(await levels(await viewer("u-mgr")), { ...directory, mgr: "full", ann: "work", ben: "work", soon: "work" }, "reports, never their private details");
  assert.deepEqual(await levels(await viewer("u-ann")), { ...directory, ann: "full" });
  for (const u of ["u-gone", "u-none", "u-college"]) assert.deepEqual(await levels(await viewer(u)), none, u);
});

test("one record and a list never disagree, for every viewer, person and level (task 30)", opts, async () => {
  const rank = { none: 0, directory: 1, work: 2, full: 3 };
  const people = await everyone();
  for (const id of ["admin", ...Object.keys(USERS)]) for (const day of [TODAY, "2027-03-01"]) {
    const v = await viewer(id, day);
    const then = await asHome(() => prisma.$queryRaw<Person[]>`SELECT * FROM employees_as_of(${day}::date)`);
    assert.equal(then.length, people.length);
    for (const need of ["directory", "work", "full"] as const) {
      const listed = await asHome(() => prisma.$queryRaw<{ id: string }[]>`SELECT t.id FROM employees_as_of(${day}::date) t WHERE ${peopleWhere(v, need)}`);
      assert.deepEqual(names(listed.map((r) => r.id)), names(then.filter((t) => rank[seen(v, t)] >= rank[need]).map((t) => t.id)), `${id} ${need} ${day}`);
    }
  }
});

test("a manager reaches indirect reports, and access moves the day the line changes, with nobody signed in (AC-B2)", opts, async () => {
  await d.query(`UPDATE "Employee" SET "userId" = 'u-none' WHERE id = '${P.head}'`);
  assert.equal((await levels(await viewer("u-none"))).ann, "work", "through the manager in between");
  await d.query(`UPDATE "Employee" SET "userId" = NULL WHERE id = '${P.head}'`);
  const v = (await d.query<{ v: number }>(`SELECT version AS v FROM "Employee" WHERE id = '${P.ben}'`))[0].v;
  await asHome(() => changeValues(ACTOR, P.ben, v, { values: { MANAGER: P.cat }, startsOn: "2026-12-26", reason: "Team move" }));
  assert.ok((await viewer("u-mgr", TODAY)).reports.includes(P.ben));
  assert.ok(!(await viewer("u-mgr", "2026-12-26")).reports.includes(P.ben));
});

test("nobody manages their own record, linked or known by its work email, Company Admin included (BR-5)", opts, async () => {
  const rows = await everyone();
  const row = (k: keyof typeof P) => rows.find((r) => r.id === P[k])!;
  const hr = await viewer("hr-pune");
  assert.equal(mayManage(hr, row("ann")), true);
  assert.equal(mayManage(hr, row("hrRow")), false);
  assert.equal(mayManage(hr, row("ben")), false, "out of scope");
  assert.equal(mayManage(await viewer("u-mgr"), row("ann")), false, "a manager reads only");
  await d.query(`UPDATE "Employee" SET "userId" = 'admin' WHERE id = '${P.head}'`);
  const admin = await viewer("admin");
  await d.query(`UPDATE "Employee" SET "userId" = NULL WHERE id = '${P.head}'`);
  assert.equal(mayManage(admin, row("head")), false);
  assert.equal(mayManage(admin, row("ann")), true);
});

/* ------------------------------ Lists and counts ------------------------------ */

const list = async (who: string, x: Partial<Parameters<typeof listPeople>[1]> = {}) => {
  const v = await viewer(who);
  const r = await asHome(() => listPeople(v, { asOf: TODAY, q: "", status: "current", page: 1, ...x }));
  return { total: r.total, names: r.rows.map((p) => p.name) };
};

test("HR in one place gets no record, count or search hit from another (AC-B6, BR-6, review focus)", opts, async () => {
  assert.deepEqual(await list("hr-pune"), { total: 4, names: ["Ann Pune", "Cat Pune", "Hari Pune", "Soon Pune"] });
  for (const x of [{ q: "Bengaluru" }, { LOCATION: "blr" }, { DEPARTMENT: "risk" }, { q: "E-4" }]) assert.deepEqual(await list("hr-pune", x), { total: 0, names: [] }, JSON.stringify(x));
  assert.equal((await list("hr-none")).total, 0);
  assert.equal((await list("admin")).total, 8, "everyone but the leaver");
});

test("looking back in time never widens access: it is decided by where someone is today", opts, async () => {
  const mover = await person("Mover", { LOCATION: "pune" });
  await asHome(() => changeValues(ACTOR, mover, 1, { values: { LOCATION: "blr" }, startsOn: "2026-06-01", reason: "Moved" }));
  assert.deepEqual((await list("hr-pune", { asOf: "2026-01-01", q: "Mover" })).names, []);
  const v = await viewer("hr-pune");
  assert.equal(await asHome(() => findPerson(v, mover)), null);
  assert.deepEqual((await list("admin", { asOf: "2026-01-01", LOCATION: "pune", q: "Mover" })).names, ["Mover"], "for those who may see them, the filter uses that day's values");
  assert.deepEqual((await list("admin", { LOCATION: "pune", q: "Mover" })).names, []);
});

test("search finds names, numbers and emails, takes % and _ as they are, and filters combine", opts, async () => {
  assert.deepEqual((await list("admin", { q: "ann p" })).names, ["Ann Pune"]);
  assert.deepEqual((await list("admin", { q: "hr.pune@" })).names, ["Hari Pune"]);
  assert.deepEqual((await list("admin", { q: "%" })).names, []);
  assert.deepEqual((await list("admin", { LOCATION: "pune", LEGAL_ENTITY: "beta" })).names, ["Cat Pune"]);
  assert.deepEqual((await list("admin", { status: "left" })).names, ["Gone Pune"]);
  assert.deepEqual((await list("admin", { status: "joining" })).names, ["Soon Pune"]);
  assert.equal((await list("admin", { page: 99 })).names.length, 0);
});

test("a person outside someone's access is the same as one who never existed", opts, async () => {
  const v = await viewer("hr-pune");
  for (const id of [P.ben, "never-existed"]) assert.equal(await asHome(() => findPerson(v, id)), null);
  assert.equal((await asHome(() => findPerson(v, P.ann)))?.name, "Ann Pune");
});

test("access is given to HR users only, to real places only, and stops with the role", opts, async () => {
  const give = (id: string, x: Parameters<typeof setEmployeeAccess>[2]) => asHome(() => setEmployeeAccess(ACTOR, id, x));
  await refused(give("u-mgr", { everyone: true, entityIds: [], locationIds: [] }), /HR user/);
  await refused(give("hr-none", { everyone: false, entityIds: [], locationIds: [] }), /at least one/);
  await refused(give("hr-none", { everyone: false, entityIds: ["pune"], locationIds: [] }), /legal entit/i);
  await refused(give("hr-none", { everyone: false, entityIds: [], locationIds: ["nope"] }), /location/);
  const asViewer = await asHome(() => viewerFor({ id: "hr-all", role: "VIEWER", email: null }, TODAY));
  assert.equal(asViewer.scope, null, "a stored grant means nothing without the HR role");
  await give("hr-acme", null);
  assert.equal((await viewer("hr-acme")).scope, null);
  const log = await d.query<{ n: number }>(`SELECT count(*)::int AS n FROM "AuditLog" WHERE action = 'employee.access' AND "entityId" = 'hr-acme'`);
  assert.equal(log[0].n, 2, "given and taken away, both logged");
});

test("HR in one place may choose a manager from any place, by name and number only (BR-6: the directory is the exception)", opts, async () => {
  const v = await viewer("hr-pune");
  const [offered, ben] = [await asHome(() => managerChoices(v)), (await d.query<{ number: string }>(`SELECT number FROM "Employee" WHERE id = '${P.ben}'`))[0].number];
  assert.ok(offered.includes(`${ben} · Ben Bengaluru`) && !offered.some((x) => x.includes("Gone Pune")));
  assert.equal(await asHome(() => managerFrom(v, `${ben} · Ben Bengaluru`)), P.ben);
  assert.equal(await asHome(() => findPerson(v, P.ben)), null, "the record itself stays closed");
});

/* ------------------------------ Structure ------------------------------ */

const item = (kind: "DEPARTMENT" | "GRADE" | "LOCATION", name: string, parentId: string | null = null) => asHome(() => saveItem(ACTOR, { kind }, { name, code: null, parentId }));

test("an item in use today or in a planned change cannot be retired; the people are named (SPEC edge case)", opts, async () => {
  const [now, later, before] = [await item("DEPARTMENT", "Now"), await item("DEPARTMENT", "Later"), await item("DEPARTMENT", "Before")];
  const p = await person("Structured", { DEPARTMENT: before });
  await asHome(() => changeValues(ACTOR, p, 1, { values: { DEPARTMENT: now }, startsOn: "2026-06-01", reason: "x" }));
  await asHome(() => changeValues(ACTOR, p, 2, { values: { DEPARTMENT: later }, startsOn: "2027-06-01", reason: "x" }));
  for (const id of [now, later]) await assert.rejects(asHome(() => retireItem(ACTOR, id, true)), (e: Error & { people: string[] }) => { assert.match(e.message, /in use/); assert.deepEqual(e.people, [p]); return true; });
  await asHome(() => retireItem(ACTOR, before, true));
  await refused(person("Late", { DEPARTMENT: before }), /Before is retired/);
  await asHome(() => retireItem(ACTOR, before, false));
  await person("On time", { DEPARTMENT: before });
});

test("departments nest, never inside themselves, and names are unique whatever their case", opts, async () => {
  const a = await item("DEPARTMENT", "Top");
  const b = await item("DEPARTMENT", "Middle", a);
  const c = await item("DEPARTMENT", "Bottom", b);
  await refused(asHome(() => saveItem(ACTOR, { id: a }, { name: "Top", code: null, parentId: c })), /inside itself/);
  await refused(asHome(() => saveItem(ACTOR, { id: a }, { name: "Top", code: null, parentId: "pune" })), /Choose a department/);
  await refused(asHome(() => retireItem(ACTOR, a, true)), /Middle/);
  await refused(item("DEPARTMENT", "TOP"), /already exists/);
  await item("GRADE", "Top"); // another list, so no clash
  await asHome(() => retireItem(ACTOR, c, true));
  await refused(item("DEPARTMENT", "Bottom"), /retired/);
  await asHome(() => saveItem(ACTOR, { id: a }, { name: "Summit", code: "S1", parentId: null }));
  assert.deepEqual(await d.query(`SELECT name, code FROM "OrgItem" WHERE id = '${a}'`), [{ name: "Summit", code: "S1" }]);
});
