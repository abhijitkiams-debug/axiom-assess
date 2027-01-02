// hr-home task 13: whose photo it is, who sees it, and when it goes (D9, BR-1, BR-2).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { viewerFor } from "../../src/lib/people/access";
import { setLeaving } from "../../src/lib/people/changes";
import { photoFor, purgePhotos, removePhoto, savePhoto } from "../../src/lib/people/photo";
import { purgeEveryCompany } from "../../src/lib/retention-server";
import { JPEG, withPart } from "../fixtures/photo";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, ada = "", ben = "", cat = "";
const as = (id: string, role: "HR" | "EMPLOYEE" | "SUPER_ADMIN" | "INTERVIEWER") => viewerFor({ id, role, email: null }, TODAY);
const sees = (who: string, id: string, role: "HR" | "EMPLOYEE" | "SUPER_ADMIN" | "INTERVIEWER" = "EMPLOYEE") => asHome(async () => !!(await photoFor(await as(who, role), id)));

before(async () => {
  if (!hasTestDb) return;
  process.env.SETTINGS_KEY = "k".repeat(40);
  d = await peopleDb();
  [ada, ben, cat] = [await person("Ada"), await person("Ben", { LOCATION: "pune" }), await person("Cat", {}, "2027-02-01")];
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('ada', 'A', 'EMPLOYEE', 'x'), ('ben', 'B', 'EMPLOYEE', 'x'), ('cat', 'C', 'EMPLOYEE', 'x'), ('pune', 'P', 'HR', 'x'), ('iv', 'I', 'INTERVIEWER', 'x')`);
  for (const [u, e] of [["ada", ada], ["ben", ben], ["cat", cat]]) await d.query(`UPDATE "Employee" SET "userId" = '${u}' WHERE id = '${e}'`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('pune', '{}', '{pune}', 'admin', now())`);
});
after(async () => { await d?.close(); });

test("someone adds their own photo: kept sealed and without its place, replaced by the next, taken away, each time in the log", opts, async () => {
  await asHome(async () => savePhoto(await as("ada", "EMPLOYEE"), withPart(JPEG, 0xe1, "Exif GPS 18.52")));
  await asHome(async () => savePhoto(await as("ada", "EMPLOYEE"), withPart(JPEG, 0xe1, "Exif GPS 18.52")));
  const got = await asHome(async () => photoFor(await as("ada", "EMPLOYEE"), ada));
  assert.ok(got && got[0] === 0xff && !Buffer.from(got).includes("GPS"));
  const [row] = await d.query<{ size: number; plain: boolean }>(`SELECT size, position('\\xffd8'::bytea in data) = 1 AS plain FROM "EmployeePhoto"`);
  assert.deepEqual(row, { size: got.length, plain: false });
  await refused(asHome(async () => savePhoto(await as("ada", "EMPLOYEE"), new Uint8Array(Buffer.from("%PDF-1.7")))), /JPEG/);
  await refused(asHome(async () => savePhoto(await as("admin", "SUPER_ADMIN"), JPEG)), /your own record/i);
  await asHome(async () => removePhoto(await as("ada", "EMPLOYEE")));
  await asHome(async () => removePhoto(await as("ada", "EMPLOYEE")));
  assert.equal(await sees("ada", ada), false);
  assert.deepEqual((await d.query<{ action: string; entityId: string }>(`SELECT action, "entityId" FROM "AuditLog" WHERE action LIKE 'employee.photo%' ORDER BY "createdAt"`)).map((l) => [l.action, l.entityId]), [["employee.photo.add", ada], ["employee.photo.add", ada], ["employee.photo.remove", ada]]);
});

test("everyone who works here sees it, HR for their places, nobody else", opts, async () => {
  for (const [u, r] of [["ada", "EMPLOYEE"], ["ben", "EMPLOYEE"], ["cat", "EMPLOYEE"]] as const) await asHome(async () => savePhoto(await as(u, r), JPEG));
  assert.deepEqual([await sees("ada", ben), await sees("admin", ada, "SUPER_ADMIN"), await sees("pune", ben, "HR")], [true, true, true]);
  assert.deepEqual([await sees("pune", ada, "HR"), await sees("iv", ada, "INTERVIEWER"), await sees("ada", "nobody"), await sees("ada", cat)], [false, false, false, false], "outside their places, no record, no such person, not here yet");
  assert.deepEqual([await sees("cat", cat), await sees("cat", ada)], [true, false], "one’s own from the start");
});

test("employee-profile FR-6: HR sets and removes it for those they look after, and for nobody else", opts, async () => {
  const at = async (u: string, r: "HR" | "EMPLOYEE" | "SUPER_ADMIN", id: string) => asHome(async () => savePhoto(await as(u, r), JPEG, id));
  await asHome(async () => removePhoto(await as("pune", "HR"), ben));
  assert.equal(await sees("ben", ben), false);
  await at("pune", "HR", ben);
  assert.equal(await sees("ben", ben), true);
  const [l] = await d.query<{ actorId: string; entityId: string }>(`SELECT "actorId", "entityId" FROM "AuditLog" WHERE action = 'employee.photo.add' ORDER BY "createdAt" DESC LIMIT 1`);
  assert.deepEqual([l.actorId, l.entityId], ["pune", ben]);
  await refused(at("pune", "HR", ada), /not found/i);
  await refused(at("ada", "EMPLOYEE", ben), /not found/i);
  await refused(at("admin", "SUPER_ADMIN", "nobody"), /not found/i);
  await refused(at("admin", "SUPER_ADMIN", cat), /first day/i);
  await refused(asHome(async () => removePhoto(await as("ada", "EMPLOYEE"), ben)), /not found/i);
});

test("it goes once its owner has left, not before", opts, async () => {
  await asHome(() => setLeaving(ACTOR, ben, 1, { noticeFrom: null, lastDay: TODAY, reason: "x" }));
  assert.equal(await asHome(() => purgePhotos(TODAY)), 0, "the last day is still a day here");
  await purgeEveryCompany(); // as every hour, on the real day
  assert.deepEqual((await d.query<{ employeeId: string }>(`SELECT "employeeId" FROM "EmployeePhoto"`)).map((p) => p.employeeId).sort(), [ada, cat].sort(), "who joins later keeps theirs");
});
