// run-the-day task 8: desks, who counts as a member, and what each may do. FR-B1, FR-B2, AC-B4.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { deskFor, desksOf, listDesks, putMember, removeDesk, removeKind, removeMember, saveDesk, saveKind } from "../../src/lib/desks/desks";
import { saveTaskAsk } from "../../src/lib/offers/setup";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { setLeaving } from "../../src/lib/people/changes";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
let it: string, asha: string, ravi: string, zoya: string, admin: Viewer;
const view = (id: string, role = "EMPLOYEE", on = TODAY) => asHome(() => viewerFor({ id, role: role as "EMPLOYEE", email: null }, on));
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  [asha, ravi, zoya] = [await person("Asha"), await person("Ravi"), await person("Zoya")];
  for (const [u, e] of [["u-asha", asha], ["u-ravi", ravi]]) {
    await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('${u}', '${u}', 'EMPLOYEE', 'x')`);
    await d.query(`UPDATE "Employee" SET "userId" = '${u}' WHERE id = '${e}'`);
  }
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('hr', 'HR', 'HR', 'x'), ('hr2', 'HR2', 'HR', 'x')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "locationIds", "grantedById", "updatedAt") VALUES ('hr', false, '{blr}', 'admin', now()), ('hr2', true, '{}', 'admin', now())`);
  admin = await view("admin", "SUPER_ADMIN");
});
after(async () => { await d?.close(); });

test("HR for everyone sets up a desk; its first member leads until another does", opts, async () => {
  it = await asHome(() => saveDesk(admin, null, { name: " IT ", locationId: "blr", lettersWait: true }));
  await refused(asHome(() => saveDesk(admin, null, { name: "it", locationId: null, lettersWait: false })), /already a desk/);
  await refused(asHome(() => saveDesk(admin, null, { name: "", locationId: null, lettersWait: false })), /Enter a name/);
  await refused(asHome(() => saveDesk(admin, null, { name: "Admin", locationId: "acme", lettersWait: false })), /location from the list/);
  await asHome(async () => { await putMember(admin, it, asha, false); await putMember(admin, it, ravi, false); await putMember(admin, it, zoya, false); });
  const lead = async () => (await asHome(() => listDesks(admin)))[0].members.filter((m) => m.lead).map((m) => m.name);
  assert.deepEqual(await lead(), ["Asha"]);
  await asHome(() => putMember(admin, it, ravi, true));
  assert.deepEqual(await lead(), ["Ravi"], "one at a time");
  await refused(asHome(() => putMember(admin, it, "nobody", false)), /person from the list/);
});

test("only someone who works here and can sign in counts", opts, async () => {
  const counts = async () => Object.fromEntries((await asHome(() => listDesks(admin)))[0].members.map((m) => [m.name, m.counts]));
  assert.deepEqual(await counts(), { Asha: true, Ravi: true, Zoya: false }, "Zoya has no sign-in");
  await d.query(`UPDATE "User" SET active = false WHERE id = 'u-asha'`);
  assert.deepEqual(await counts(), { Asha: false, Ravi: true, Zoya: false });
  await d.query(`UPDATE "User" SET active = true WHERE id = 'u-asha'`);
});

test("deskFor: members, and Company Admin and HR for everyone; to anyone else the desk isn't there", opts, async () => {
  const see = async (v: Viewer) => { const r = await asHome(() => deskFor(v, it)); return r && [r.member, r.lead, r.items]; };
  assert.deepEqual(await see(await view("u-asha")), [true, false, true]);
  assert.deepEqual(await see(await view("u-ravi")), [true, true, true]);
  assert.deepEqual(await see(admin), [false, false, true]);
  assert.deepEqual(await see(await view("hr2", "HR")), [false, false, true]);
  assert.equal(await see(await view("hr", "HR")), null, "HR for some places");
  assert.equal(await asHome(async () => deskFor(admin, "nothing")), null);
  await asHome(() => removeMember(admin, it, ravi));
  assert.equal(await see(await view("u-ravi")), null, "no longer on it");
  await asHome(() => putMember(admin, it, ravi, true));
  assert.deepEqual((await asHome(async () => desksOf(await view("u-ravi")))).map((x) => x.name), ["IT"]);
  assert.deepEqual(await asHome(async () => desksOf(await view("hr", "HR"))), []);
});

test("a member who left stops counting at once", opts, async () => {
  const { version } = (await d.query<{ version: number }>(`SELECT version FROM "Employee" WHERE id = '${asha}'`))[0];
  await asHome(() => setLeaving({ ...ACTOR, id: "admin" }, asha, version, { noticeFrom: null, lastDay: TODAY, reason: "Resigned" }));
  assert.ok(await asHome(async () => deskFor(await view("u-asha"), it)), "on their last day they still do");
  assert.equal(await asHome(async () => deskFor(await view("u-asha", "EMPLOYEE", "2026-12-26"), it)), null);
});

test("kinds of item belong to a desk and say what to fill in", opts, async () => {
  const laptop = await asHome(() => saveKind(admin, null, { deskId: it, name: "Laptop", details: [{ id: null, name: "Serial number" }, { id: null, name: "" }, { id: null, name: "Model" }] }));
  const kind = async () => (await asHome(() => listDesks(admin)))[0].kinds[0];
  assert.deepEqual((await kind()).details.map((x) => x.name), ["Serial number", "Model"]);
  const [serial] = (await kind()).details;
  await asHome(() => saveKind(admin, laptop, { deskId: it, name: "Laptop", details: [{ id: serial.id, name: "Serial" }] }));
  assert.deepEqual((await kind()).details, [{ id: serial.id, name: "Serial" }], "a new name for the same detail");
  await refused(asHome(() => saveKind(admin, null, { deskId: it, name: "laptop", details: [] })), /already a kind/);
  await refused(asHome(() => saveKind(admin, null, { deskId: it, name: "Phone", details: Array.from({ length: 9 }, (_, i) => ({ id: null, name: `d${i}` })) })), /up to 8/);
  await refused(asHome(() => saveKind(admin, null, { deskId: it, name: "Phone", details: [{ id: null, name: "A" }, { id: null, name: "a" }] })), /twice/);
  await refused(asHome(() => saveKind(admin, null, { deskId: it, name: "Phone", details: [{ id: null, name: "Bank account" }] })), /pay, bank or ID/);
  await refused(asHome(() => removeDesk(admin, it)), /looks after/);

  await asHome(() => saveTaskAsk(ACTOR, null, { name: "Laptop", owner: "DESK", ownerId: null, deskId: it, kindId: laptop, days: -2 }));
  await refused(asHome(() => removeKind(admin, laptop)), /task/);
  await refused(asHome(() => saveTaskAsk(ACTOR, null, { name: "Laptop", owner: "DESK", ownerId: null, deskId: null, kindId: null, days: 0 })), /desk from the list/);
});

test("only HR for everyone sets desks up, and it is logged", opts, async () => {
  for (const v of [await view("u-ravi"), await view("hr", "HR")]) {
    await refused(asHome(() => saveDesk(v, it, { name: "Mine", locationId: null, lettersWait: false })), /not found/);
    await refused(asHome(() => putMember(v, it, zoya, true)), /not found/);
    await refused(asHome(() => removeMember(v, it, zoya)), /not found/);
    await refused(asHome(() => saveKind(v, null, { deskId: it, name: "Chair", details: [] })), /not found/);
    await refused(asHome(() => removeDesk(v, it)), /not found/);
  }
  const empty = await asHome(() => saveDesk(admin, null, { name: "Empty", locationId: null, lettersWait: false }));
  await asHome(() => removeDesk(admin, empty));
  assert.deepEqual((await d.query<{ a: string }>(`SELECT DISTINCT action AS a FROM "AuditLog" WHERE entity = 'desk' ORDER BY 1`)).map((x) => x.a), ["desk.kind", "desk.member", "desk.member.remove", "desk.remove", "desk.save"]);
});
