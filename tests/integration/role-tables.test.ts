// roles-and-users task 2 (AC-1, AC-11): what the database itself refuses about a company's own roles, and the way back to the release before.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const role = (id: string, name: string, levels = "{}", ticks = "{}", c = "home") => `INSERT INTO "StaffRole"(id, name, levels, ticks, "companyId") VALUES ('${id}', '${name}', '${levels}', '${ticks}', '${c}')`;
const staff = (id: string, c = "home") => `INSERT INTO "User"(id, name, role, "passwordHash", "companyId") VALUES ('${id}', '${id}', 'STAFF', 'x', '${c}')`;
const access = (user: string, roleId: string, more = `false, '{}'`) => `INSERT INTO "StaffAccess"("userId", "roleId", "allOrganisations", "organisationIds") VALUES ('${user}', '${roleId}', ${more})`;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of [...companyRows(c), role(`${c}-made`, "Made", '{"CAMPUS":"SEE"}', "{SALARY}", c), staff(`${c}-staff`, c)]) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const file = (name: string) => prismaCli(["db", "execute", "--file", `prisma/migrations/9q_roles/${name}`, "--url", d.url], d.url);

test("a name is used once in a company, however it is typed; another company may use it too", opts, async () => {
  await no(role("r", "mADE"), /lower\(name\)\)=.*already exists/);
});

test("a level is See or Manage, and a tick is one of the three", opts, async () => {
  for (const bad of ['{"CAMPUS":"ALL"}', '{"CAMPUS":true}', '{"CAMPUS":null}', '{"CAMPUS":["SEE"]}', "[]", '"SEE"']) await no(role("r", "R", bad), /StaffRole_levels_check/);
  await no(role("r", "R", "{}", "{EVERYTHING}"), /StaffRole_ticks_check/);
  await d.query(role("r", "R", '{"CAMPUS":"SEE","OFFERS":"MANAGE"}', "{SALARY,PAPERS,DOWNLOADS}"));
});

test("an account has one role, and a role someone has can't be deleted", opts, async () => {
  await d.query(access("home-staff", "home-made"));
  await no(access("home-staff", "r"), /\("userId"\)=.*already exists/);
  await no(`DELETE FROM "StaffRole" WHERE id = 'home-made'`, /StaffAccess_roleId_fkey/);
  await no(`UPDATE "StaffAccess" SET "allOrganisations" = true, "organisationIds" = '{home-college}'`, /StaffAccess_organisations_check/);
});

test("nothing links to the other company, and theirs is not there", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    for (const sql of [`UPDATE "StaffAccess" SET "roleId" = 'other-made'`, access("other-staff", "home-made"), `INSERT INTO "OpeningPerson"("openingId", "userId") VALUES ('other-opening', 'home-staff')`, `INSERT INTO "OpeningPerson"("openingId", "userId") VALUES ('home-opening', 'other-staff')`])
      await assert.rejects(app.$executeRawUnsafe(sql), /not found in this company/, sql);
    assert.deepEqual((await app.staffRole.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((x) => x.id), ["home-made", "home-staff-role", "r"]);
  } finally { await app.$disconnect(); }
});

test("an account or an opening deleted takes what was given with it, and the role stays", opts, async () => {
  await d.query(staff("gone")); await d.query(access("gone", "r"));
  await d.query(`INSERT INTO "OpeningPerson"("openingId", "userId") VALUES ('home-opening', 'gone'), ('home-opening', 'home-staff')`);
  await d.query(`DELETE FROM "User" WHERE id = 'gone'`);
  assert.deepEqual(await d.query(`SELECT "userId" FROM "OpeningPerson" WHERE "userId" NOT LIKE '%staffer'`), [{ userId: "home-staff" }]);
  assert.equal((await d.query(`SELECT 1 FROM "StaffRole" WHERE id = 'r'`)).length, 1);
});

test("going back: these accounts are switched off, an employee keeps their own record; the undo is refused while there is something to lose, and can be run again", opts, async () => {
  await d.query(staff("both"));
  await d.query(`UPDATE "Employee" SET "userId" = 'both' WHERE id = 'home-boss'`);
  assert.match(file("undo.sql").out, /a company's own roles exist/);
  for (let i = 0; i < 2; i++) { const back = file("before-going-back.sql"); assert.equal(back.code, 0, back.out); }
  assert.deepEqual(await d.query(`SELECT id, role::text, active FROM "User" WHERE id IN ('home-staff', 'both') ORDER BY id`), [{ id: "both", role: "EMPLOYEE", active: true }, { id: "home-staff", role: "VIEWER", active: false }]);
  assert.match(file("undo.sql").out, /a company's own roles exist/, "the roles themselves are kept");
  await d.query(`TRUNCATE "StaffRole", "StaffAccess", "OpeningPerson"`);
  const u = file("undo.sql");
  assert.equal(u.code, 0, u.out);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
  await d.query(role("back", "Back"));
});
