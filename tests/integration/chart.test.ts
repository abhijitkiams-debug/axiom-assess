// hr-home task 10: the organisation chart by manager and by department, on any day (FR-C1, FR-C3, FR-C4, D7, D8, BR-2, BR-3, AC-C1, AC-C2, AC-C3).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { changeValues, rehire, setLeaving } from "../../src/lib/people/changes";
import { chartBook, chartOn, departmentFor, departmentsOn, profileFor, type Chart } from "../../src/lib/people/chart";
import { ACTOR, asHome, peopleDb, person, TODAY } from "../helpers/people";
import { readGrid } from "../../src/lib/sheets";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const p = {} as Record<"ada" | "arun" | "meera" | "dev" | "esha" | "ravi" | "jo" | "lou" | "tia", string>;
const version = async (id: string) => (await d.query<{ version: number }>(`SELECT version FROM "Employee" WHERE id = '${id}'`))[0].version;
const as = (id: string, role: "SUPER_ADMIN" | "HR" | "EMPLOYEE", on = TODAY) => asHome(() => viewerFor({ id, role, email: null }, on));
const user = async (id: string, role: string, who?: string) => {
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('${id}', '${id}', '${role}', 'x')`);
  if (who) await d.query(`UPDATE "Employee" SET "userId" = '${id}' WHERE id = '${who}'`);
};
const chart = (v: Viewer, on = TODAY) => asHome(() => chartOn(v, on));
/** The chart as someone would draw it: a line for each person, further in under their manager, with direct and total. */
const draw = (c: Chart) => {
  const under = (ids: string[], depth: number): string[] => ids.flatMap((id) => { const x = c.people.get(id)!; return [`${"  ".repeat(depth)}${x.name} ${x.direct}/${x.all}`, ...under(c.teams.get(id) ?? [], depth + 1)]; });
  return [...under(c.top, 0), ...c.managerLeft.flatMap((m) => [`left: ${m.name}`, ...under(m.team, 1)]), ...(c.unknown.length ? ["not known", ...under(c.unknown, 1)] : [])];
};

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "OrgItem"(id, kind, name, "parentId", past) VALUES ('credit', 'DEPARTMENT', 'Credit', 'risk', '[{"parentId":"sales","until":"2025-01-01"}]'), ('lead', 'DESIGNATION', 'Lead', NULL, '[]')`);
  p.ada = await person("Ada", { DEPARTMENT: "risk", DESIGNATION: "lead" }, "2020-01-01", "ada@example.test");
  p.arun = await person("Arun", { DEPARTMENT: "credit", MANAGER: p.ada }, "2020-01-01");
  p.meera = await person("Meera", { DEPARTMENT: "credit", MANAGER: p.arun }, "2022-01-01");
  p.dev = await person("Dev", { DEPARTMENT: "credit", MANAGER: p.arun, LOCATION: "pune" }, "2022-01-01");
  await asHome(async () => changeValues(ACTOR, p.dev, 1, { values: { MANAGER: p.meera }, startsOn: "2024-06-01", reason: "New team" }));
  p.esha = await person("Esha", { MANAGER: p.meera }, "2023-01-01");
  await asHome(() => setLeaving(ACTOR, p.esha, 1, { noticeFrom: null, lastDay: "2026-12-31", reason: "x" }));
  p.ravi = await person("Ravi", { DEPARTMENT: "sales", MANAGER: p.ada }, "2021-01-01");
  await asHome(() => setLeaving(ACTOR, p.ravi, 1, { noticeFrom: null, lastDay: "2022-06-30", reason: "x" }));
  await asHome(() => rehire(ACTOR, p.ravi, 2, { joinedOn: "2025-01-01", values: { MANAGER: p.arun } }));
  p.jo = await person("Jo", { DEPARTMENT: "credit", MANAGER: p.meera }, "2027-02-01");
  p.lou = await person("Lou", {}, "2020-01-01");
  p.tia = await person("Tia", { DEPARTMENT: "sales", MANAGER: p.lou, LOCATION: "pune" }, "2023-01-01");
  // Came in with an import: here since 2019, their work known from April 2025.
  await d.query(`INSERT INTO "Employee"(id, number, name, "knownFrom", "updatedAt") VALUES ('ila', 'I-1', 'Ila', '2025-04-01', now())`);
  await d.query(`INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn") VALUES ('ila-p', 'ila', '2019-01-01')`);
  await d.query(`INSERT INTO "EmploymentChange"(id, "employeeId", field, "itemId", "managerId", "employmentType", "startsOn", reason, "createdById") VALUES
    ('i1', 'ila', 'LEGAL_ENTITY', 'acme', NULL, NULL, '2025-04-01', 'x', 'admin'), ('i2', 'ila', 'LOCATION', 'blr', NULL, NULL, '2025-04-01', 'x', 'admin'),
    ('i3', 'ila', 'EMPLOYMENT_TYPE', NULL, NULL, 'PERMANENT', '2025-04-01', 'x', 'admin'), ('i4', 'ila', 'MANAGER', NULL, '${p.arun}', NULL, '2025-04-01', 'x', 'admin')`);
  // The app refuses this; a record from elsewhere may still say so.
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2026-12-01' WHERE "employeeId" = '${p.lou}'`);
  await user("dev", "EMPLOYEE", p.dev); await user("jo", "EMPLOYEE", p.jo); await user("lou", "EMPLOYEE", p.lou);
  await user("pune", "HR"); await user("esha", "HR", p.esha);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('pune', '{}', '{pune}', 'admin', now()), ('esha', '{}', '{pune}', 'admin', now())`);
  await d.query(`UPDATE "OrgItem" SET "headId" = '${p.meera}' WHERE id = 'credit'`);
  await d.query(`UPDATE "OrgItem" SET "headId" = '${p.lou}' WHERE id = 'sales'`);
});
after(async () => { await d?.close(); });

const NOW = ["Ada 1/6", "  Arun 3/5", "    Ila 0/0", "    Meera 2/2", "      Dev 0/0", "      Esha 0/0", "    Ravi 0/0", "left: Lou", "  Tia 0/0"];

test("drawn by hand for a past, a present and a future day (AC-C1)", opts, async () => {
  const admin = await as("admin", "SUPER_ADMIN");
  assert.deepEqual(draw(await chart(admin, "2024-01-15")), ["Ada 1/4", "  Arun 2/3", "    Dev 0/0", "    Meera 1/1", "      Esha 0/0", "Lou 1/1", "  Tia 0/0", "not known", "  Ila 0/0"], "before the import it says so, and doesn't put them at the top");
  assert.deepEqual(draw(await chart(admin)), NOW);
  assert.deepEqual(draw(await chart(admin, "2027-03-01")), ["Ada 1/6", "  Arun 3/5", "    Ila 0/0", "    Meera 2/2", "      Dev 0/0", "      Jo 0/0", "    Ravi 0/0", "left: Lou", "  Tia 0/0"]);
});

test("the download: what the chart shows and nothing more, logged before it is handed over (FR-C10, AC-C3)", opts, async () => {
  await d.query(`UPDATE "Employee" SET name = '=Tia' WHERE id = '${p.tia}'`);
  const rows = async (v: Viewer, on = TODAY) => (await readGrid(await asHome(() => chartBook(v, on)), "x.xlsx", { maxRows: 100 }))[0].rows.map((r) => r.cells);
  const all = await rows(await as("dev", "EMPLOYEE"), "2024-01-15");
  assert.deepEqual(all[0], ["Name", "Job", "Department", "Location", "Work email", "Manager", "Manager’s work email", "Direct reports", "All reports"]);
  assert.equal(all.length, 1 + NOW.length - 1, "someone who isn't HR gets today, whatever day they ask for");
  const of = (list: string[][], name: string) => list.find((r) => r[0].endsWith(name))!;
  assert.deepEqual(of(all, "Ada").slice(0, 9), ["Ada", "Lead", "Risk", "Bengaluru", "ada@example.test", "", "", "1", "6"]);
  assert.deepEqual(of(all, "Arun").slice(5, 9), ["Ada", "ada@example.test", "3", "5"]);
  assert.equal(of(all, "Tia")[5], "Lou (has left)");
  assert.ok(of(all, "Tia")[0] !== "=Tia", "never a formula");
  assert.equal(of(await rows(await as("admin", "SUPER_ADMIN"), "2024-01-15"), "Ila")[5], "Not known");
  const pune = await rows(await as("pune", "HR"));
  assert.deepEqual(pune.slice(1).map((r) => r[0].slice(-3)).sort(), ["Dev", "Tia"], "who stands above them is only named, beside them");
  assert.equal(of(pune, "Dev")[5], "Meera");
  assert.equal((await d.query(`SELECT 1 FROM "AuditLog" WHERE action = 'chart.export'`)).length, 3);
  await d.query(`UPDATE "Employee" SET name = 'Tia' WHERE id = '${p.tia}'`);
});

test("someone is there on their last day and gone the day after; someone new from the day they join; someone who came back once (BR-3)", opts, async () => {
  const admin = await as("admin", "SUPER_ADMIN"), names = async (on: string) => [...(await chart(admin, on)).people.values()].map((x) => x.name).sort();
  assert.ok((await names("2026-12-31")).includes("Esha"));
  assert.ok(!(await names("2027-01-01")).includes("Esha"));
  assert.ok(!(await names("2027-01-31")).includes("Jo"));
  assert.ok((await names("2027-02-01")).includes("Jo"));
  assert.ok(!(await names("2024-01-15")).includes("Ravi"), "between the two times they worked here");
  assert.equal((await names(TODAY)).filter((n) => n === "Ravi").length, 1);
  assert.deepEqual(draw(await chart(admin, "2021-06-01")).slice(0, 3), ["Ada 2/2", "  Arun 0/0", "  Ravi 0/0"], "under the manager they had then");
});

test("whoever works here sees everyone working here, today, and exactly these details (D8, AC-C3)", opts, async () => {
  const dev = await as("dev", "EMPLOYEE"), c = await chart(dev);
  assert.deepEqual(draw(c), NOW);
  assert.deepEqual(c.people.get(p.ada), { id: p.ada, name: "Ada", job: "Lead", departmentId: "risk", department: "Risk", location: "Bengaluru", workEmail: "ada@example.test", managerId: null, direct: 1, all: 6, photo: false, open: true });
  for (const other of ["2024-01-15", "2027-03-01"]) {
    const then = await chart(dev, other);
    assert.deepEqual([then.day, draw(then)], [TODAY, NOW], "no other day, whatever they ask for");
  }
  for (const who of ["jo", "lou"]) assert.equal((await chart(await as(who, "EMPLOYEE"))).people.size, 0, `${who} doesn't work here today`);
});

test("HR for one place: their people, and those above them by name and job only (BR-2)", opts, async () => {
  const pune = await as("pune", "HR"), c = await chart(pune);
  assert.deepEqual(draw(c), ["Ada 1/3", "  Arun 1/2", "    Meera 1/1", "      Dev 0/0", "left: Lou", "  Tia 0/0"], "nobody beside them, and no count of anyone hidden");
  assert.deepEqual(c.people.get(p.ada), { id: p.ada, name: "Ada", job: "Lead", departmentId: null, department: null, location: null, workEmail: null, managerId: null, direct: 1, all: 3, photo: false, open: false });
  assert.equal(c.people.get(p.dev)?.open, true);
  const esha = await as("esha", "HR");
  assert.deepEqual(draw(await chart(esha)), NOW, "HR who works here sees what everyone who works here does");
  assert.deepEqual(draw(await chart(esha, "2024-01-15")), ["Arun 1/1", "  Dev 0/0", "Lou 1/1", "  Tia 0/0"], "and on another day only their places");
});

test("HR for one place, on another day: a manager outside it is a name, never what they did or whom they reported to then (BR-2)", opts, async () => {
  const pune = await as("pune", "HR");
  await asHome(async () => changeValues(ACTOR, p.meera, await version(p.meera), { values: { DESIGNATION: "lead", MANAGER: p.ada }, startsOn: "2027-06-01", reason: "Not told yet" }));
  const c = await chart(pune, "2027-06-01");
  assert.deepEqual(draw(c), ["Meera 1/1", "  Dev 0/0", "left: Lou", "  Tia 0/0"]);
  assert.deepEqual([c.people.get(p.meera)!.job, c.people.get(p.meera)!.managerId, c.people.get(p.meera)!.open], [null, null, false]);
  const change = await d.query<{ id: string }>(`SELECT id FROM "EmploymentChange" WHERE "employeeId" = '${p.meera}' AND "startsOn" = '2027-06-01'`);
  await d.query(`DELETE FROM "EmploymentChange" WHERE id IN (${change.map((x) => `'${x.id}'`).join(",")})`);
});

test("a profile: the line above, the team, those with the same manager; when they joined only to HR, their managers and themself (FR-C5, D8)", opts, async () => {
  const look = async (id: string, role: "SUPER_ADMIN" | "HR" | "EMPLOYEE", who: string) => { const v = await as(id, role); return asHome(() => profileFor(v, who)); };
  const names = (x: { name: string }[]) => x.map((y) => y.name);
  const meera = (await look("dev", "EMPLOYEE", p.meera))!;
  assert.deepEqual(Object.keys(meera).sort(), ["beside", "joinedOn", "line", "managerLeft", "person", "record", "team", "you"]);
  assert.deepEqual([meera.person.name, names(meera.line), names(meera.team), names(meera.beside), meera.joinedOn, meera.record, meera.you, meera.managerLeft], ["Meera", ["Ada", "Arun"], ["Dev", "Esha"], ["Ila", "Ravi"], null, false, false, null]);
  const own = (await look("dev", "EMPLOYEE", p.dev))!;
  assert.deepEqual([own.joinedOn, own.you, own.record], ["2022-01-01", true, false]);
  const hr = (await look("admin", "SUPER_ADMIN", p.ravi))!;
  assert.deepEqual([hr.joinedOn, hr.record, names(hr.line)], ["2025-01-01", true, ["Ada", "Arun"]]);
  assert.equal((await look("dev", "EMPLOYEE", p.tia))!.managerLeft, "Lou");
  assert.deepEqual(names((await look("dev", "EMPLOYEE", p.ada))!.beside), [], "people without a manager are not beside each other");
  for (const who of [p.jo, p.lou, "nobody", "x".repeat(100)]) assert.equal(await look("dev", "EMPLOYEE", who), null, "not here today");
  assert.equal(await look("pune", "HR", p.ada), null, "only a name on the way to the top");
  assert.equal((await look("pune", "HR", p.dev))!.record, true);
  assert.equal((await look("esha", "HR", p.arun))!.record, false, "sees them as a colleague, not as their HR");
});

test("departments inside departments, with who heads them and how many work there, as they were on the day (FR-C3, D10)", opts, async () => {
  const tree = async (v: Viewer, on = TODAY) => { const x = await asHome(async () => departmentsOn(v, await chartOn(v, on))); return { rows: x.departments.map((y) => [y.name, y.parentId, y.head?.name ?? null, y.people.length, y.all]), none: x.none.map((id) => x.chart.people.get(id)!.name) }; };
  const admin = await as("admin", "SUPER_ADMIN");
  assert.deepEqual(await tree(admin), { rows: [["Credit", "risk", "Meera", 3, 3], ["Risk", null, null, 1, 4], ["Sales", null, null, 2, 2]], none: ["Esha", "Ila"] }, "a head who has left is none");
  assert.deepEqual((await tree(admin, "2024-01-15")).rows, [["Credit", "sales", null, 3, 3], ["Risk", null, null, 1, 1], ["Sales", null, null, 1, 4]], "inside Sales until 2025; who headed it then isn't known");
  assert.deepEqual(await tree(await as("pune", "HR")), { rows: [["Credit", "risk", "Meera", 1, 1], ["Risk", null, null, 0, 1], ["Sales", null, null, 1, 1]], none: [] });
  const none = await tree(await as("jo", "EMPLOYEE"));
  assert.deepEqual(none, { rows: [], none: [] }, "nothing before they join");
});

test("a department's page: who is there, where, what is inside; open jobs and joiners for HR only (FR-C6)", opts, async () => {
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('role', 'Analyst')`);
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", "createdById") VALUES ('dr', 'Credit analyst', 'role', 'admin'), ('dr2', 'Closed one', 'role', 'admin')`);
  const job = (id: string, drive: string, places: number, state: string) => d.query(`INSERT INTO "Opening"(id, description, "driveId", "locationId", "departmentId", places, state, "openedAt", "closedAt", "createdById") VALUES ('${id}', 'x', '${drive}', 'blr', 'credit', ${places}, '${state}', now(), ${state === "CLOSED" ? "now()" : "NULL"}, 'admin')`);
  await job("op", "dr", 2, "OPEN"); await job("op2", "dr2", 1, "CLOSED");
  const page = async (id: string, role: "SUPER_ADMIN" | "HR" | "EMPLOYEE", which: string, on = TODAY) => { const v = await as(id, role); return asHome(() => departmentFor(v, which, on)); };
  const hr = (await page("admin", "SUPER_ADMIN", "risk"))!;
  assert.deepEqual([hr.name, hr.all, hr.people.map((x) => x.name), hr.inner.map((x) => [x.name, x.all]), hr.above, hr.places], ["Risk", 4, ["Ada"], [["Credit", 3]], [], [{ name: "Bengaluru", n: 3 }, { name: "Pune", n: 1 }]]);
  assert.deepEqual(hr.jobs, [{ id: "op", title: "Credit analyst", left: 2 }], "those inside it count");
  assert.deepEqual(hr.joiners, [{ name: "Jo", on: "2027-02-01", href: `/console/employees/${p.jo}` }]);
  const seen = (await page("dev", "EMPLOYEE", "credit"))!;
  assert.deepEqual([seen.head?.name, seen.people.map((x) => x.name), seen.above.map((x) => x.name), seen.jobs, seen.joiners], ["Meera", ["Arun", "Dev", "Meera"], ["Risk"], null, null]);
  assert.deepEqual((await page("pune", "HR", "credit"))!.joiners, [], "nobody joining at their places");
  assert.equal(await page("dev", "EMPLOYEE", "pune"), null, "a location isn't a department");
  assert.equal(await page("jo", "EMPLOYEE", "credit"), null);
});

test("counts are right after a move, an exit and coming back (AC-C2)", opts, async () => {
  const admin = await as("admin", "SUPER_ADMIN");
  await asHome(async () => changeValues(ACTOR, p.meera, await version(p.meera), { values: { MANAGER: p.ada }, startsOn: TODAY, reason: "Moved up" }));
  await asHome(async () => setLeaving(ACTOR, p.ravi, await version(p.ravi), { noticeFrom: null, lastDay: "2026-12-24", reason: "x" }));
  assert.deepEqual(draw(await chart(admin)).slice(0, 6), ["Ada 2/5", "  Arun 1/1", "    Ila 0/0", "  Meera 2/2", "    Dev 0/0", "    Esha 0/0"]);
  await asHome(async () => rehire(ACTOR, p.ravi, await version(p.ravi), { joinedOn: TODAY, values: { MANAGER: p.dev } }));
  assert.deepEqual(draw(await chart(admin)).slice(0, 7), ["Ada 2/6", "  Arun 1/1", "    Ila 0/0", "  Meera 2/3", "    Dev 1/1", "      Ravi 0/0", "    Esha 0/0"]);
});
