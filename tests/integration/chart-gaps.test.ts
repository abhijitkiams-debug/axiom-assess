// hr-home task 12: what is missing on the chart, a new manager for several people at once, and who heads a department (FR-C8, FR-C9, D10, BR-4, AC-C4).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { viewerFor } from "../../src/lib/people/access";
import { changeValues, giveManager, saveItem, setLeaving } from "../../src/lib/people/changes";
import { gapsFor } from "../../src/lib/people/chart";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const version = async (id: string) => (await d.query<{ version: number }>(`SELECT version FROM "Employee" WHERE id = '${id}'`))[0].version;
const at = (ids: string[]) => Promise.all(ids.map(async (id) => ({ id, version: await version(id) })));
const give = async (ids: string[], managerId: string, startsOn = TODAY, people = at(ids)) => { const p = await people; return asHome(() => giveManager(ACTOR, p, { managerId, startsOn, reason: "New team" })); };
const boss = async (id: string, day = TODAY) => (await asHome(() => prisma.$queryRaw<{ managerId: string | null }[]>`SELECT "managerId" FROM employees_as_of(${day}::date) WHERE id = ${id}`))[0].managerId;
const gaps = async (id = "admin", role: "SUPER_ADMIN" | "HR" = "SUPER_ADMIN") => asHome(async () => gapsFor(await viewerFor({ id, role, email: null }, TODAY)));

before(async () => { if (hasTestDb) d = await peopleDb(); });
after(async () => { await d?.close(); });

test("gaps: no manager, one who has left or resigned, more than 15 direct reports, departments without a head; HR only for whom they look after (FR-C8)", opts, async () => {
  const top = await person("Zed Top", { LOCATION: "pune" }), wide = await person("Wide Lead", { MANAGER: top }), quit = await person("Quits", { MANAGER: top }), gone = await person("Was Lead", { MANAGER: top });
  const many: string[] = [];
  for (let i = 0; i < 16; i++) many.push(await person(`Report ${String(i).padStart(2, "0")}`, { MANAGER: wide }));
  const orphan = await person("Orphan", { MANAGER: gone, LOCATION: "pune" }), settled = await person("Settled", { MANAGER: quit });
  await person("Waits", { MANAGER: quit });
  await person("Joins Later", {}, "2027-02-01");
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2026-12-01' WHERE "employeeId" = '${gone}'`);
  await d.query(`INSERT INTO "Exit"(id, "periodId", kind, "askedLastDay", reason, "createdById") SELECT 'q', id, 'RESIGNED', '2027-02-28', 'PAY', 'admin' FROM "EmploymentPeriod" WHERE "employeeId" = '${quit}'`);
  await asHome(() => changeValues(ACTOR, settled, 1, { values: { MANAGER: top }, startsOn: "2027-03-01", reason: "x" }));
  await d.query(`UPDATE "OrgItem" SET "headId" = '${top}' WHERE id = 'sales'`);
  const g = await gaps();
  assert.deepEqual(g.none.map((x) => [x.name, x.may]), [["Zed Top", true]]);
  assert.deepEqual(g.leaving.map((x) => [x.name, x.left, x.team.map((y) => y.name)]), [["Quits", false, ["Waits"]], ["Was Lead", true, ["Orphan"]]], "nobody whose next manager is planned");
  assert.deepEqual(g.leaving[1].team[0], { id: orphan, name: "Orphan", job: null, department: null, version: 1, may: true });
  assert.deepEqual(g.wide, [{ id: wide, name: "Wide Lead", direct: 16, may: true }]);
  assert.deepEqual(g.headless, [{ id: "risk", name: "Risk" }]);
  await give([many[0]], top);
  assert.deepEqual((await gaps()).wide, [], "15 is not too many");

  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('pune', 'P', 'HR', 'x')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('pune', '{}', '{pune}', 'admin', now())`);
  const pune = await gaps("pune", "HR");
  assert.deepEqual([pune.none.map((x) => x.name), pune.leaving.map((x) => [x.name, x.left])], [["Zed Top"], [["Was Lead", true]]]);
  await d.query(`UPDATE "Employee" SET "userId" = 'pune' WHERE id = '${top}'`);
  assert.deepEqual((await gaps("pune", "HR")).none.map((x) => x.may), [false], "never one’s own");
  await d.query(`UPDATE "Employee" SET "userId" = NULL WHERE id = '${top}'`);
  await d.query(`UPDATE "Employee" SET "userId" = 'pune' WHERE id = '${gone}'`);
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2026-12-31' WHERE "employeeId" = '${gone}'`);
  await d.query(`UPDATE "EmployeeAccess" SET everyone = true, "locationIds" = '{}' WHERE "userId" = 'pune'`);
  assert.equal((await gaps("pune", "HR")).leaving.find((x) => x.id === gone)?.mine, false, "their own team is moved by someone else, so no link to it");
  await d.query(`UPDATE "User" SET role = 'EMPLOYEE' WHERE id = 'pune'`);
  assert.deepEqual(await asHome(async () => gapsFor(await viewerFor({ id: "pune", role: "EMPLOYEE", email: null }, TODAY))), { none: [], leaving: [], wide: [], headless: [] });
});

test("not a gap: a next manager who is planned, or a manager who left once and came back; a gap: a manager on notice without a last day yet", opts, async () => {
  const back = await person("Came Back"), under = await person("Under Back", { MANAGER: back }), notice = await person("On Notice"), waits = await person("Under Notice", { MANAGER: notice });
  const lost = await person("Lost Lead"), fixed = await person("Fixed Later", { MANAGER: lost }), alone = await person("Alone Now");
  await d.query(`INSERT INTO "Exit"(id, "periodId", kind, "askedLastDay", state, reason, "createdById", "confirmedAt", "confirmedById") SELECT 'bk', id, 'RESIGNED', '2025-06-30', 'CONFIRMED', 'PAY', 'admin', now(), 'admin' FROM "EmploymentPeriod" WHERE "employeeId" = '${back}'`);
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2025-06-30' WHERE "employeeId" = '${back}'`);
  await d.query(`INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn") VALUES ('bk2', '${back}', '2026-01-01')`);
  await d.query(`UPDATE "EmploymentPeriod" SET "noticeFrom" = '2026-12-01' WHERE "employeeId" = '${notice}'`);
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2026-12-01' WHERE "employeeId" = '${lost}'`);
  const listed = async () => { const g = await gaps(); return [...g.none, ...g.leaving.flatMap((x) => x.team)].map((x) => x.id).filter((x) => [under, waits, fixed, alone].includes(x)).sort(); };
  assert.deepEqual(await listed(), [waits, fixed, alone].sort());
  await give([fixed, alone], back, "2027-01-10");
  assert.deepEqual(await listed(), [waits], "what is planned needs nobody");
});

test("several people get a new manager on a day, whoever they had, all or none, in the history and the log", opts, async () => {
  const [old, next] = [await person("Old"), await person("Next")];
  const none = await person("Had None"), had = await person("Had Old", { MANAGER: old }), already = await person("Already", { MANAGER: next }), planned = await person("Has Plans", { MANAGER: old });
  await asHome(() => changeValues(ACTOR, planned, 1, { values: { MANAGER: null }, startsOn: "2027-03-01", reason: "On their own" }));
  assert.equal(await give([none, had, already, planned], next, "2027-01-10"), 3, "says how many moved, without who was there already");
  assert.deepEqual([await boss(none), await boss(none, "2027-01-10"), await boss(had, "2027-01-09"), await boss(had, "2027-01-10"), await boss(already, "2027-01-10")], [null, next, old, next, next]);
  assert.deepEqual([await boss(planned, "2027-01-10"), await boss(planned, "2027-03-01")], [next, null], "what was planned for later stays");
  const said = await d.query<{ reason: string; createdById: string }>(`SELECT reason, "createdById" FROM "EmploymentChange" WHERE "employeeId" = '${had}' AND field = 'MANAGER' AND "startsOn" = '2027-01-10'`);
  assert.deepEqual(said, [{ reason: "New team", createdById: "admin" }]);
  assert.equal((await d.query(`SELECT 1 FROM "AuditLog" WHERE action = 'employee.change' AND "entityId" = '${had}'`)).length, 1);
  await refused(give([had, already], next, "2027-01-10"), /already/);
  await refused(give([], next), /Choose who/);
});

test("on a day that already has a change, that change is corrected", opts, async () => {
  const [a, b] = [await person("First Lead"), await person("Second Lead")], p = await person("Twice Moved", { MANAGER: a });
  await give([p], b, "2023-01-01");
  assert.equal(await boss(p, "2023-01-01"), b);
  assert.equal((await d.query(`SELECT 1 FROM "EmploymentChange" WHERE "employeeId" = '${p}' AND field = 'MANAGER'`)).length, 2, "both stay in the history");
});

test("refused: a loop on a later day, the manager among them, someone not here that day, a changed record; and then nobody moves (AC-C4)", opts, async () => {
  const [top, mid, low, other] = [await person("Top"), await person("Mid"), await person("Low"), await person("Beside")];
  await asHome(() => changeValues(ACTOR, mid, 1, { values: { MANAGER: low }, startsOn: "2027-05-01", reason: "x" }));
  await refused(give([other, low], mid), /1 May 2027 their manager already reports to them/);
  assert.deepEqual([await boss(other), await boss(low)], [null, null]);
  await refused(give([other, top], top), /Top is also in the list/);
  const soon = await person("Not Yet", {}, "2027-02-01");
  await assert.rejects(give([other, soon], top), (e: Error & { people?: string[] }) => { assert.match(e.message, /don’t work here on 25 Dec 2026/); assert.deepEqual(e.people, [soon]); return true; });
  await refused(give([other, low], top, TODAY, Promise.resolve([{ id: other, version: 1 }, { id: low, version: 7 }])), /[Ss]omeone else changed/);
  assert.deepEqual([await boss(other), await boss(low)], [null, null]);
  const gone = await person("Leaves Soon");
  await asHome(() => setLeaving(ACTOR, gone, 1, { noticeFrom: null, lastDay: "2026-12-31", reason: "x" }));
  await refused(give([other], gone), /doesn't work here for all of that time/);
});

test("two people moving under each other at the same moment: one is refused, nobody is lost (AC-C4)", opts, async () => {
  const [a, b, x] = [await person("Left Side"), await person("Right Side"), await person("Under Left")];
  await give([x], a);
  const both = await Promise.allSettled([give([a], b), give([b], a)]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal([await boss(a), await boss(b)].filter(Boolean).length, 1);
  assert.equal(await boss(x), a);
});

test("a department's head: chosen, kept when nothing is said, taken away, and only someone who works here (D10)", opts, async () => {
  const head = await person("Risk Head"), left = await person("Gone Head");
  await asHome(() => setLeaving(ACTOR, left, 1, { noticeFrom: null, lastDay: "2026-12-01", reason: "x" }));
  const save = (headId?: string | null, id = "risk") => asHome(() => saveItem(ACTOR, { id }, { name: id === "risk" ? "Risk" : "Pune", code: null, parentId: null, headId }));
  const now = async () => (await d.query<{ headId: string | null }>(`SELECT "headId" FROM "OrgItem" WHERE id = 'risk'`))[0].headId;
  await save(head); assert.equal(await now(), head);
  await save(); assert.equal(await now(), head);
  await refused(save(left), /works here/);
  await save(head, "pune"); assert.equal((await d.query(`SELECT 1 FROM "OrgItem" WHERE id = 'pune' AND "headId" IS NOT NULL`)).length, 0, "only departments have one");
  await d.query(`UPDATE "OrgItem" SET "headId" = '${left}' WHERE id = 'risk'`);
  await save(left); assert.equal(await now(), left, "renaming a department whose head has left still works");
  await save(null); assert.equal(await now(), null);
  const [l] = await d.query<{ meta: { from: { headId: string }; to: { headId: null } } }>(`SELECT meta FROM "AuditLog" WHERE action = 'structure.edit' ORDER BY "createdAt" DESC LIMIT 1`);
  assert.deepEqual([l.meta.from.headId, l.meta.to.headId], [left, null]);
});
