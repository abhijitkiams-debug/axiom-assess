// hr-home task 7: the dashboard as a sheet, with the numbers of the page and nothing more (FR-B8, AC-B3).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { homeBook } from "../../src/lib/home/book";
import { figuresFor, funnel } from "../../src/lib/home/figures";
import { homeFor, placesFrom } from "../../src/lib/home/lines";
import { viewerFor } from "../../src/lib/people/access";
import { readBook } from "../helpers/books";
import { asHome, peopleDb, person } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  const dev = await person("Dev", { DEPARTMENT: "risk" });
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('nohr', 'Nora', 'HR', 'x', 'n@x.test')`);
  await d.query(`INSERT INTO "LeaveType"(id, name, paid, private) VALUES ('hidden', 'zebra leave', true, true)`);
  await d.query(`INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "fromDay", "toDay", note, state, "createdById", "createdAt") VALUES ('lv', '${dev}', 'hidden', '2027-06-14', '2027-06-15', 'zebra', 'WAITING', 'admin', '2027-05-20 06:00')`);
  await d.query(`INSERT INTO "Desk"(id, name) VALUES ('hrd', 'People desk')`);
  const boss = await person("Asha", {}, "2023-01-01", "a@x.test");
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('asha', 'Asha', 'HR', 'x', 'a@x.test')`);
  await d.query(`UPDATE "Employee" SET "userId" = 'asha' WHERE id = '${boss}'`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('asha', true, '{}', '{}', 'admin', now())`);
  await d.query(`INSERT INTO "DeskMember"(id, "deskId", "employeeId", lead) VALUES ('m', 'hrd', '${boss}', true)`);
  for (const [id, priv] of [["open", false], ["hush", true]] as const) {
    await d.query(`INSERT INTO "HelpKind"(id, "deskId", name, days, private) VALUES ('k-${id}', 'hrd', 'Kind ${id}', 3, ${priv})`);
    await d.query(`INSERT INTO "HelpQuestion"(id, "askerId", "kindId", private, state, subject, "askedOn", days, "formKey") VALUES ('${id}', '${dev}', 'k-${id}', ${priv}, 'OPEN', 'x', '2027-05-31', 3, '${id}')`);
  }
});
after(async () => { await d?.close(); });
const view = (id: string, role: "SUPER_ADMIN" | "HR") => viewerFor({ id, role, email: null }, "2027-06-01");

test("three sheets with the page's own numbers, logged, and no private kind in them", opts, () => asHome(async () => {
  const v = await view("admin", "SUPER_ADMIN"), book = await readBook(await homeBook(v, {}));
  assert.deepEqual(Object.keys(book), ["Open items", "Figures", "Hiring funnel"]);
  assert.equal(book["Open items"].length - 1, (await homeFor(v, {})).reduce((n, l) => n + l.rows!.length, 0));
  assert.equal(book.Figures.length - 1, (await figuresFor(v, {})).length);
  assert.equal(book["Hiring funnel"].length - 1, (await funnel({})).length);
  assert.doesNotMatch(JSON.stringify(book), /zebra/);
  assert.equal(await prisma.auditLog.count({ where: { action: "home.export", actorId: "admin" } }), 1);
}));

test("HR without employees gets the jobs' lines and figures only", opts, () => asHome(async () => {
  const book = await readBook(await homeBook(await view("nohr", "HR"), {}));
  assert.deepEqual([book["Open items"].length, book.Figures.length], [1, 3]);
  assert.doesNotMatch(JSON.stringify(book), /Dev/);
}));

test("only what may be an id is taken from the address", () => {
  assert.deepEqual(placesFrom({ entity: "acme", location: ["a", "b"], department: "x".repeat(65) }), { entity: "acme" });
});

test("a private question is on the page of who may read it, and in no file", opts, () => asHome(async () => {
  const v = await view("asha", "HR"), page = (await homeFor(v, {})).find((l) => l.line.key === "questions")!;
  assert.deepEqual(page.rows!.map((r) => r.id).sort(), ["hush", "open"]);
  const sheet = JSON.stringify((await readBook(await homeBook(v, {})))["Open items"]);
  assert.match(sheet, /Kind open/); assert.doesNotMatch(sheet, /Kind hush/); assert.match(sheet, /1 private, not in this file/);
}));
