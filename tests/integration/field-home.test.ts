// field-hiring task 9: HR's dashboard and mandates. Four lines, and nobody on two of them (FR-A12 in part).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { askException } from "../../src/lib/field/exceptions";
import { readyField } from "../../src/lib/field/lists";
import { linesFor, rowsOf, type LineKey, type Places } from "../../src/lib/home/lines";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { fieldBasics, mandate, passed, someone } from "../helpers/field";
import { ACTOR, asHome, peopleDb, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "f".repeat(64);
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, v: Viewer;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const ids = async (key: LineKey, f: Places = {}) => (await rowsOf(v, key, f)).map((r) => [r.id, r.late]);
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await fieldBasics(d.query);
  await asHome(async () => { await readyField(ACTOR); v = await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, TODAY); });
});
after(async () => { await d?.close(); });

t("mandates past their date, and those nobody has", async () => {
  const late = await mandate({ targetOn: new Date("2026-12-22") }), held = await mandate({ targetOn: new Date("2026-12-22"), state: "PAUSED" }), none = await mandate({ assigneeId: null }), gone = await mandate({ assigneeId: "neha", state: "PAUSED" });
  await mandate({ assigneeId: null, state: "CLOSED" });
  assert.deepEqual(await ids("mandates"), [[late, true]], "one on hold isn't late");
  assert.deepEqual((await ids("ungiven")).map(([id]) => id).sort(), [none, gone].sort(), "someone who can't be given one has none either");
  await d.query(`INSERT INTO "StaffRole"(id, name, levels) VALUES ('field', 'Field team', '{"FIELD":"MANAGE"}'), ('looks', 'Field looks', '{"FIELD":"SEE"}')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('works', 'Wes', 'STAFF', 'x'), ('looker', 'Lou', 'STAFF', 'x')`);
  await d.query(`INSERT INTO "StaffAccess"("userId", "roleId") VALUES ('works', 'field'), ('looker', 'looks')`);
  const theirs = await mandate({ assigneeId: "works", state: "PAUSED" }), notTheirs = await mandate({ assigneeId: "looker", state: "PAUSED" });
  assert.deepEqual((await ids("ungiven")).map(([id]) => id).sort(), [none, gone, notTheirs].sort(), "a role of the company's own that works on mandates has it");
  await prisma.mandate.updateMany({ where: { id: { in: [theirs, notTheirs] } }, data: { assigneeId: "ravi", targetOn: new Date("2027-01-31") } });
  const [row] = await rowsOf(v, "mandates", {});
  assert.deepEqual([row.what, row.who, row.lateBy, row.href], ["M-01001, A Bank, Mumbai", "Ravi", 3, `/console/mandates/${late}`]);
  assert.deepEqual([await ids("mandates", { location: "blr" }), (await ids("mandates", { location: "pune" })).length], [[], 1]);
  assert.deepEqual(await ids("jobs"), [], "a mandate isn't a job with places to fill as well");
  await prisma.mandate.updateMany({ where: { id: { in: [late, held, none, gone] } }, data: { assigneeId: "ravi", targetOn: new Date("2027-01-31") } });
});

t("whoever is late in a mandate is on one line", async () => {
  const k = await mandate({ days: 1 }), sourcing = await someone(k, { created: "2026-12-01T06:00:00Z" }), round = await someone(k, { moved: "2026-12-02T06:00:00Z" }), second = await someone(k, { moved: "2026-12-02T06:00:00Z" });
  await passed(`${k}r1`, second, "2026-12-03T06:00:00Z");
  await someone(k, { created: `${TODAY}T04:00:00Z` });
  const rows = await rowsOf(v, "stages", {});
  assert.deepEqual(rows.map((r) => r.id).sort(), [sourcing, round, second].map((x) => `${x}a`).sort());
  assert.ok(rows.every((r) => r.late && r.lateBy > 0));
  const at = rows.find((r) => r.id === `${second}a`)!;
  assert.match(at.detail!, /Round 2/);
  assert.equal(at.href, `/console/mandates/${k}/${second}a`);
  for (const key of ["applicants", "rounds"] as const) assert.deepEqual(await ids(key), [], `${key} leaves them out`);
});

t("exceptions wait for HR until they are answered", async () => {
  const k = await mandate(), who = await someone(k);
  const id = await askException({ id: "ravi", role: "RECRUITER" }, k, `${who}a`, "TIME:SOURCING", "Papers come on Monday", TODAY);
  const [row, ...more] = await rowsOf(v, "exceptions", {});
  assert.deepEqual([row.id, row.what, row.href, more.length], [id, who, "/console/mandates/exceptions", 0]);
  assert.match(row.detail!, /More time/);
});
