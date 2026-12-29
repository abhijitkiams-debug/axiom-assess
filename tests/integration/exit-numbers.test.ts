// time-and-exit task 18: joiners, leavers and share leaving; every number is the length of the list it opens (FR-B15).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { exitsBook, moves } from "../../src/lib/exit/numbers";
import { viewerFor } from "../../src/lib/people/access";
import { changeValues, rehire, setLeaving } from "../../src/lib/people/changes";
import { exportPeople } from "../../src/lib/people/export";
import { readBook } from "../helpers/books";
import { admin, HR, hrPune, NOW } from "../helpers/leave";
import { asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const ids: Record<string, string> = {};
const version = async (id: string) => (await prisma.employee.findUniqueOrThrow({ where: { id } })).version;
const leave = async (id: string, lastDay: string) => setLeaving(HR, id, await version(id), { noticeFrom: null, lastDay, reason: null });
const YEAR = { from: "2027-01-01", to: "2027-06-30" };
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('hr-pune', 'Hr Pune', 'HR', 'x', 'hr@example.test'), ('emp', 'Emp', 'EMPLOYEE', 'x', NULL)`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('hr-pune', false, '{beta}', '{}', 'admin', now())`);
  await asHome(async () => {
    const add = async (name: string, joined: string, values = {}) => { ids[name] = await person(name, { DEPARTMENT: "risk", ...values }, joined); };
    await add("Old", "2023-01-01"); await add("Moved", "2023-01-01"); await add("Beta", "2023-01-01", { LEGAL_ENTITY: "beta" });
    await add("Went", "2023-01-01"); await add("New", "2027-02-01"); await add("Short", "2027-02-15", { DEPARTMENT: "sales" }); await add("Before", "2023-01-01"); await add("Soon", "2023-01-01");
    await changeValues(HR, ids.Moved, await version(ids.Moved), { values: { DEPARTMENT: "sales" }, startsOn: "2027-03-01", reason: "Moved" });
    await leave(ids.Went, "2027-01-31"); await leave(ids.Short, "2027-04-30"); await leave(ids.Beta, "2027-05-31"); await leave(ids.Before, "2026-12-31"); await leave(ids.Soon, "2027-06-15");
    await rehire(HR, ids.Went, await version(ids.Went), { joinedOn: "2027-05-01", values: {} });
    const p = await prisma.employmentPeriod.findFirstOrThrow({ where: { employeeId: ids.Went }, orderBy: { joinedOn: "asc" } });
    await prisma.exit.create({ data: { periodId: p.id, kind: "RESIGNED", state: "CONFIRMED", reason: "PAY", createdById: "admin", confirmedById: "admin", confirmedAt: new Date() } });
  });
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

t("who joined, who left, how many at the start and the end, and the share that left", async () => {
  const m = await moves(await admin(), YEAR);
  assert.deepEqual([names(m.joined), names(m.left)], [["New", "Short", "Went"], ["Went", "Short", "Beta"]]);
  assert.deepEqual([m.start, m.end], [5, 5], "someone whose last day is ahead is still here");
  assert.equal(m.start + m.joined.length - m.left.length, m.end);
  assert.deepEqual([names(m.atStart), names(m.atEnd)].map((n) => n.sort()), [["Beta", "Moved", "Old", "Soon", "Went"], ["Moved", "New", "Old", "Soon", "Went"]], "and who they are");
  assert.equal(m.share, 60);
});

t("every number equals the list it opens, by month, entity, department and reason", async () => {
  const v = await admin(), m = await moves(v, YEAR);
  for (const by of ["month", "entity", "department", "why"] as const) {
    assert.equal(m.by[by].reduce((n, g) => n + g.left, 0), m.left.length, by);
    assert.equal(m.by[by].reduce((n, g) => n + g.joined, 0), by === "why" ? 0 : m.joined.length, by);
    for (const g of m.by[by]) {
      const one = await moves(v, { ...YEAR, [by]: g.key });
      assert.deepEqual([one.left.length, by === "why" ? 0 : one.joined.length], [g.left, g.joined], `${by} ${g.label}`);
    }
  }
  assert.deepEqual(m.by.why.map((g) => [g.label, g.left]), [["No exit recorded", 2], ["Resigned: Pay", 1]]);
  assert.deepEqual(m.by.month.map((g) => [g.key, g.joined, g.left]), [["2027-01", 0, 1], ["2027-02", 2, 0], ["2027-03", 0, 0], ["2027-04", 0, 1], ["2027-05", 1, 1], ["2027-06", 0, 0]]);
});

t("someone counts where they were on the day itself", async () => {
  const sales = await moves(await admin(), { ...YEAR, department: "sales" });
  assert.deepEqual([names(sales.joined), names(sales.left), sales.start, sales.end], [["Short"], ["Short"], 0, 1]);
});

t("HR for one entity counts only their people; a manager or employee sees nothing", async () => {
  const m = await moves(await hrPune(), YEAR);
  assert.deepEqual([names(m.left), m.joined.length, m.start, m.end], [["Beta"], 0, 1, 0]);
  const none = await moves(await viewerFor({ id: "emp", role: "EMPLOYEE", email: null as unknown as string }, NOW), YEAR);
  assert.deepEqual([none.left.length, none.start], [0, 0]);
});

t("wrong dates are said in words; nobody to count is a dash, not a division by zero", async () => {
  await refused(moves(await admin(), { from: "2027-06-30", to: "2027-01-01" }), /after/);
  await refused(moves(await admin(), { from: "2000-01-01", to: "2027-01-01" }), /five years/);
  assert.equal((await moves(await admin(), { from: "2022-01-01", to: "2022-02-01" })).share, null);
});

t("the download holds the same rows and is logged; the company's export takes exits along", async () => {
  const book = await readBook(await exitsBook(await admin(), YEAR));
  assert.deepEqual(Object.keys(book), ["Left", "Joined", "Exits"]);
  assert.deepEqual([book.Left.length, book.Joined.length, book.Exits.length], [4, 4, 2]);
  assert.equal(await prisma.auditLog.count({ where: { action: "exit.export" } }), 1);
  const all = await readBook((await exportPeople(await admin(), HR)).body);
  assert.equal(all.Exits.length, 2);
  assert.ok(!("Policies" in all), "a row for each person and policy is more than the importer reads back; Policies has its own download");
});
