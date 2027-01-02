/** A migrated test database that src/lib reads as the app does, with a small company of made-up people. */
import assert from "node:assert/strict";
import { closeIdle, prisma, runAs } from "../../src/lib/db";
import { addEmployee, type Values } from "../../src/lib/people/changes";
import { appUrl, run, testDb, type TestDb } from "./test-db";

export const TODAY = "2026-12-25";
export const ACTOR = { id: "admin", today: TODAY };

export async function peopleDb(): Promise<TestDb & { close: () => Promise<void> }> {
  const d = await testDb();
  const r = run("node", ["scripts/migrate.mjs"], d.url);
  assert.equal(r.code, 0, r.out);
  await d.query(`INSERT INTO "Company"(id, name, slug) VALUES ('other', 'Other', 'other')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('admin', 'Asha Admin', 'SUPER_ADMIN', 'x', 'asha@example.test')`);
  await d.query(`INSERT INTO "OrgItem"(id, kind, name) VALUES
    ('acme', 'LEGAL_ENTITY', 'Acme India'), ('beta', 'LEGAL_ENTITY', 'Beta Services'), ('blr', 'LOCATION', 'Bengaluru'), ('pune', 'LOCATION', 'Pune'),
    ('risk', 'DEPARTMENT', 'Risk'), ('sales', 'DEPARTMENT', 'Sales'), ('g3', 'GRADE', 'G3'), ('g4', 'GRADE', 'G4')`);
  process.env.DATABASE_URL = await appUrl(d, null);
  return { ...d, close: async () => { await closeIdle(Date.now(), true); await d.drop(); } };
}

/** Whose records someone may open, as Edit user saves it (saveUser in lib/roles/users.ts). Null takes it away. */
export async function setEmployeeAccess(actor: { id: string }, userId: string, x: { everyone: boolean; entityIds: string[]; locationIds: string[] } | null) {
  await prisma.employeeAccess.deleteMany({ where: { userId } });
  if (x) await prisma.employeeAccess.create({ data: { userId, grantedById: actor.id, ...x } });
}

export const asHome = <T>(fn: () => T) => runAs("home", fn);

let n = 0;
/** Adds a person and returns their id. */
export const person = (name: string, values: Values = {}, joinedOn = "2023-01-01", workEmail: string | null = null) =>
  asHome(() => addEmployee(ACTOR, { number: `E-${++n}`, name, workEmail, joinedOn, values: { LEGAL_ENTITY: "acme", LOCATION: "blr", EMPLOYMENT_TYPE: "PERMANENT", ...values } }));

export const refused = (p: Promise<unknown>, why: RegExp) => assert.rejects(p, (e: Error) => { assert.equal(e.name, "Refused", e.stack); assert.match(e.message, why); return true; });
