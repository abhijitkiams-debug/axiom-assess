// openings task 3 (FR-A1 to FR-A3, AC-A2): a job from draft to closed, its last day in the company's own time zone, and the company's public name.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma, runAs } from "../../src/lib/db";
import { saveCompany } from "../../src/lib/company";
import { listOpenings, openingFor, saveOpening, setOpeningState, takesApplications, type OpeningInput } from "../../src/lib/openings/openings";
import { todayIn } from "../../src/lib/people/fields";
import { ACTOR, asHome, peopleDb, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const JOB: OpeningInput = { title: "Accounts Executive", roleId: "acc", description: "Look after the books.", entityId: "acme", locationId: "pune", departmentId: "sales", employmentType: "PERMANENT", places: 2, lastDay: "2027-01-31" };
const make = (x: Partial<OpeningInput> = {}) => saveOpening(ACTOR, null, { ...JOB, ...x });
const go = (id: string, to: Parameters<typeof setOpeningState>[2], today = TODAY) => setOpeningState({ ...ACTOR, today }, id, to);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name, active) VALUES ('acc', 'Accounts', true), ('old', 'Old role', false)`);
  await d.query(`INSERT INTO "OrgItem"(id, kind, name, "companyId") VALUES ('theirs', 'LOCATION', 'Elsewhere', 'other')`);
});
after(async () => { await d?.close(); });

test("no job opens as “Our company”; the name and address are the company's own to set, once each", opts, () => asHome(async () => {
  const id = await make();
  await refused(go(id, "OPEN"), /name and web address.*Settings/);
  for (const slug of ["", "a", "Has Space", "-dash", "dash-", "home", "x".repeat(41), "a/b"]) await refused(saveCompany(ACTOR, { name: "Acme", slug }), /web address/);
  await refused(saveCompany(ACTOR, { name: " ", slug: "acme" }), /company.s name/);
  await refused(saveCompany(ACTOR, { name: "Our company", slug: "acme" }), /company.s name/);
  await refused(saveCompany(ACTOR, { name: "Acme", slug: "other" }), /taken/);
  await saveCompany(ACTOR, { name: " Acme  India ", slug: "Acme" });
  assert.deepEqual(await prisma.company.findUnique({ where: { id: "home" }, select: { name: true, slug: true } }), { name: "Acme India", slug: "acme" });
  await go(id, "OPEN");
  assert.equal(await prisma.auditLog.count({ where: { action: "company.update" } }), 1);
}));

test("a job is a drive without colleges, and opens before it has rounds", opts, () => asHome(async () => {
  const id = await make({ title: "  Payroll   Lead " });
  const o = (await openingFor(id))!;
  assert.deepEqual([o.drive.title, o.drive.roleId, o.state, o.places, o.location?.name], ["Payroll Lead", "acc", "DRAFT", 2, "Pune"]);
  assert.deepEqual(await prisma.drive.findUnique({ where: { id: o.driveId }, select: { status: true, colleges: true, rounds: true } }), { status: "DRAFT", colleges: [], rounds: [] });
  await go(id, "OPEN");
  assert.equal(takesApplications((await openingFor(id))!, TODAY), true);
}));

test("a draft can be half done, but opens only with a description and a place", opts, () => asHome(async () => {
  const id = await make({ description: "", locationId: null, entityId: null, departmentId: null, employmentType: null, lastDay: null });
  await refused(go(id, "OPEN"), /description and a location/);
  await saveOpening(ACTOR, id, JOB);
  await go(id, "OPEN");
  await refused(saveOpening(ACTOR, id, { ...JOB, description: " " }), /description and a location/);
  await refused(saveOpening(ACTOR, id, { ...JOB, locationId: null }), /description and a location/);
}));

test("what is typed is checked", opts, () => asHome(async () => {
  for (const [x, why] of [
    [{ title: "A" }, /title/], [{ title: "x".repeat(121) }, /title/], [{ roleId: "old" }, /job role/], [{ roleId: "none" }, /job role/],
    [{ locationId: "acme" }, /location/], [{ locationId: "theirs" }, /location/], [{ entityId: "pune" }, /legal entity/], [{ departmentId: "g3" }, /department/],
    [{ employmentType: "OTHER" as never }, /employment type/], [{ places: 0 }, /places/], [{ places: 1.5 }, /places/], [{ places: 1001 }, /places/],
    [{ lastDay: "2026-12-24" }, /last day/], [{ description: "x".repeat(10_001) }, /description/],
  ] as const) await refused(make(x), why);
  await refused(saveOpening(ACTOR, "nothing", JOB), /not found/);
  await refused(go("nothing", "OPEN"), /not found/);
}));

test("draft, open, paused, closed, and open again; only an open one takes applications (AC-A2)", opts, () => asHome(async () => {
  const id = await make();
  const takes = async () => takesApplications((await openingFor(id))!, TODAY);
  assert.equal(await takes(), false);
  for (const to of ["PAUSED", "CLOSED", "DRAFT"] as const) await refused(go(id, to), /draft|already/i);
  await go(id, "OPEN");
  await go(id, "PAUSED");
  assert.equal(await takes(), false);
  await go(id, "OPEN");
  await refused(go(id, "OPEN"), /already open/);
  const first = (await openingFor(id))!.openedAt;
  await go(id, "CLOSED");
  assert.equal(await takes(), false);
  await refused(go(id, "PAUSED"), /closed/);
  await go(id, "OPEN");
  assert.deepEqual((await openingFor(id))!.openedAt, first, "the day it first opened stays");
  assert.equal(await prisma.auditLog.count({ where: { entityId: id, action: "opening.state" } }), 5);
}));

test("closing fixes when each application is deleted; opening it again does not move that", opts, () => asHome(async () => {
  const id = await make();
  await go(id, "OPEN");
  const apply = (x: string) => prisma.application.create({ data: { id: x, openingId: id, name: x, email: `${x}@example.test`, source: "Our site", consentText: "Yes", consentAt: new Date() } });
  const goes = async (x: string) => (await prisma.application.findUniqueOrThrow({ where: { id: x } })).deleteOn?.toISOString().slice(0, 10) ?? null;
  await apply("early");
  await go(id, "CLOSED", "2028-02-29");
  assert.equal(await goes("early"), "2029-02-28");
  await saveOpening({ ...ACTOR, today: "2028-03-01" }, id, { ...JOB, lastDay: null });
  await go(id, "OPEN", "2028-03-01");
  await apply("late");
  assert.equal(await goes("late"), null);
  await go(id, "CLOSED", "2028-06-10");
  assert.deepEqual([await goes("early"), await goes("late")], ["2029-02-28", "2029-06-10"]);
}));

test("past its last day a job takes nobody, and can't be opened until the day is moved", opts, () => asHome(async () => {
  const id = await make({ lastDay: TODAY });
  await go(id, "OPEN");
  const o = (await openingFor(id))!;
  // Midnight in India is 18:30 in London. The server's own clock and zone don't matter.
  assert.equal(takesApplications(o, todayIn("Asia/Kolkata", new Date("2026-12-25T18:29:59Z"))), true);
  assert.equal(takesApplications(o, todayIn("Asia/Kolkata", new Date("2026-12-25T18:30:00Z"))), false);
  await go(id, "PAUSED");
  await refused(go(id, "OPEN", "2026-12-26"), /last day/);
  await saveOpening({ ...ACTOR, today: "2026-12-26" }, id, { ...JOB, lastDay: TODAY, places: 3 }); // left as it was
}));

test("a retired place keeps the job up and is pointed out, but can't be chosen anew", opts, () => asHome(async () => {
  const id = await make({ locationId: "blr" });
  await go(id, "OPEN");
  await prisma.orgItem.update({ where: { id: "blr" }, data: { retiredOn: new Date(TODAY) } });
  await saveOpening(ACTOR, id, { ...JOB, locationId: "blr", places: 5 });
  const o = (await openingFor(id))!;
  assert.deepEqual([o.state, o.places, o.retired], ["OPEN", 5, ["Bengaluru"]]);
  await refused(make({ locationId: "blr" }), /location/);
}));

test("two people opening and closing at once: one is told", opts, () => asHome(async () => {
  const id = await make();
  const r = await Promise.allSettled([go(id, "OPEN"), go(id, "OPEN"), go(id, "OPEN")]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
}));

test("the list counts applicants and is the company's own", opts, async () => {
  const rows = await asHome(() => listOpenings({ q: "account", state: "all", page: 1 }));
  assert.ok(rows.rows.length > 3 && rows.rows.every((o) => o.drive.title === "Accounts Executive"));
  assert.ok(rows.rows.some((o) => o._count.applications === 2));
  assert.equal((await asHome(() => listOpenings({ q: "%", state: "all", page: 1 }))).total, 0, "% is a letter, not a pattern");
  assert.equal((await runAs("other", () => listOpenings({ q: "", state: "all", page: 1 }))).total, 0);
  const id = rows.rows[0].id;
  assert.equal(await runAs("other", () => openingFor(id)), null);
});
