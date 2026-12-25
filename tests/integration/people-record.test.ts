// hrms-foundation release 5, task 33: the employee record. Its history in order, private details that are logged before they are shown (AC-B8, FR-B14).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { changeValues, correctChange, openPrivate, rehire, savePrivate, setLeaving, undoChange } from "../../src/lib/people/changes";
import { historyOf, reportsTo } from "../../src/lib/people/record";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => { if (hasTestDb) d = await peopleDb(); });
after(async () => { await d?.close(); });

const one = async <T>(sql: string) => (await d.query<T & object>(sql))[0];
const entry = async (id: string, field: string, startsOn: string) => (await one<{ id: string }>(`SELECT id FROM "EmploymentChange" WHERE "employeeId" = '${id}' AND field = '${field}' AND "startsOn" = '${startsOn}' AND current`)).id;

test("history is newest first, says what it was and what it became, who and why, and keeps what was corrected or undone", opts, async () => {
  const boss = await person("Meera Boss");
  const p = await person("Priya Nair", { GRADE: "g3" });
  await asHome(() => changeValues(ACTOR, p, 1, { values: { GRADE: "g4" }, startsOn: "2025-04-01", reason: "Annual review" }));
  await asHome(() => changeValues(ACTOR, p, 2, { values: { LOCATION: "pune", MANAGER: boss }, startsOn: "2027-01-01", reason: "Team move" }));
  await asHome(() => changeValues(ACTOR, p, 3, { values: { DEPARTMENT: "risk" }, startsOn: "2027-02-01", reason: "Maybe" }));
  const [grade, dept] = [await entry(p, "GRADE", "2025-04-01"), await entry(p, "DEPARTMENT", "2027-02-01")];
  await asHome(() => correctChange(ACTOR, p, 4, grade, { value: "g4", startsOn: "2025-05-01", reason: "Wrong month" }));
  await asHome(() => undoChange(ACTOR, p, 5, dept));
  const h = await asHome(() => historyOf(p, TODAY));
  const text = h.map((g) => `${g.startsOn} ${g.state} ${g.lines.map((l) => `${l.field}: ${l.from ?? "-"} > ${l.to ?? "-"}`).sort().join(", ")} | ${g.reason} | ${g.by}`);
  assert.deepEqual(text, [
    "2027-02-01 undone DEPARTMENT: - > Risk | Maybe | Asha Admin",
    "2027-01-01 planned LOCATION: Bengaluru > Pune, MANAGER: - > Meera Boss | Team move | Asha Admin",
    "2025-05-01 past GRADE: G3 > G4 | Wrong month | Asha Admin",
    "2025-04-01 corrected GRADE: - > G4 | Annual review | Asha Admin",
    "2023-01-01 past EMPLOYMENT_TYPE: - > Permanent, GRADE: - > G3, LEGAL_ENTITY: - > Acme India, LOCATION: - > Bengaluru | Joined | Asha Admin",
  ]);
});

test("a rehire shows only what is different in the history", opts, async () => {
  const p = await person("Back Again");
  await asHome(() => setLeaving(ACTOR, p, 1, { noticeFrom: null, lastDay: "2026-01-31", reason: "Studies" }));
  await asHome(() => rehire(ACTOR, p, 2, { joinedOn: "2026-06-01", values: { LOCATION: "blr", LEGAL_ENTITY: "beta" } }));
  const [back] = await asHome(() => historyOf(p, TODAY));
  assert.deepEqual(back.lines.map((l) => [l.field, l.from, l.to]).sort(), [["LEGAL_ENTITY", "Acme India", "Beta Services"], ["LOCATION", null, "Bengaluru"]]);
});

test("private details: the audit entry comes first, and without it nothing is shown (AC-B8)", opts, async () => {
  const p = await person("Private Person");
  assert.equal(await asHome(() => openPrivate(ACTOR, p)), null, "nothing stored yet, and the look is still logged");
  await asHome(() => savePrivate(ACTOR, p, 1, { personalEmail: "p@example.test", phone: "+91 90000 00000", birthDate: "1990-02-28", address: "Somewhere", emergencyName: null, emergencyPhone: null }));
  assert.equal((await asHome(() => openPrivate(ACTOR, p)))?.phone, "+91 90000 00000");
  const looks = await d.query<{ actorId: string }>(`SELECT "actorId" FROM "AuditLog" WHERE action = 'employee.private' AND "entityId" = '${p}'`);
  assert.deepEqual(looks, [{ actorId: "admin" }, { actorId: "admin" }]);
  const log = await one<{ meta: { fields: string[] } }>(`SELECT meta FROM "AuditLog" WHERE action = 'employee.private.edit' AND "entityId" = '${p}'`);
  assert.deepEqual(log.meta, { fields: ["personalEmail", "phone", "birthDate", "address"] }, "which fields, never their values");
  await refused(asHome(() => savePrivate(ACTOR, p, 1, { personalEmail: null, phone: null, birthDate: null, address: null, emergencyName: null, emergencyPhone: null })), /[Ss]omeone else changed/);
  await d.query(`ALTER TABLE "AuditLog" ADD CONSTRAINT broken CHECK (action <> 'employee.private') NOT VALID`);
  await assert.rejects(asHome(() => openPrivate(ACTOR, p)));
  await d.query(`ALTER TABLE "AuditLog" DROP CONSTRAINT broken`);
});

test("who reports to someone, today or later, and not those who have moved on or left", opts, async () => {
  const boss = await person("Boss");
  const [now, later, before, gone] = [await person("Now", { MANAGER: boss }), await person("Later"), await person("Before", { MANAGER: boss }), await person("Gone", { MANAGER: boss })];
  await asHome(() => changeValues(ACTOR, later, 1, { values: { MANAGER: boss }, startsOn: "2027-06-01", reason: "x" }));
  await asHome(() => changeValues(ACTOR, before, 1, { values: { MANAGER: null }, startsOn: "2026-06-01", reason: "x" }));
  await asHome(() => setLeaving(ACTOR, gone, 1, { noticeFrom: null, lastDay: "2026-06-30", reason: "x" }));
  assert.deepEqual((await asHome(() => reportsTo(boss, TODAY))).sort(), [now, later].sort());
});
