// field-hiring FR-A2, D2, section 5: switching it on and off, HR's lists, which details are required, and the days each stage may take.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { fieldLists, required, retireFieldItem, roleOf, saveFieldItem, setRequired, setStageDays, switchField } from "../../src/lib/field/lists";
import { fieldOn } from "../../src/lib/field/reach";
import { stageDays } from "../../src/lib/field/stage";
import { planOf } from "../../src/lib/plan/plans";
import { ACTOR, asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => { if (hasTestDb) d = await peopleDb(); });
after(async () => { await d?.close(); });
const names = async (kind: string) => (await fieldLists()).filter((i) => i.kind === kind).map((i) => i.name);

test("switched on: 36 states and union territories, and two roles whose two interviews ask for a picture; again adds nothing", opts, () => asHome(async () => {
  assert.equal(await fieldOn(), false);
  assert.equal((await names("STATE")).length, 0);
  await switchField(ACTOR, true);
  assert.equal(await fieldOn(), true);
  assert.equal((await names("STATE")).length, 36);
  for (const [kind, name] of [["FIELD", "Field officer"], ["CALLING", "Calling agent"]] as const) {
    const role = await prisma.jobRole.findUniqueOrThrow({ where: { id: (await roleOf(kind))! } });
    assert.equal(role.name, name);
    assert.deepEqual((await planOf(role.id)).map((r) => [r.order, r.title, r.kind, r.proof, r.moves]), [[1, "Round 1", "INTERVIEW", true, null], [2, "Round 2", "INTERVIEW", true, null]]);
  }
  await prisma.planRound.deleteMany({ where: { order: 2, role: { name: "Calling agent" } } });
  await prisma.jobRole.updateMany({ where: { name: "Field officer" }, data: { name: "Field executive" } });
  await switchField(ACTOR, false);
  assert.equal(await fieldOn(), false);
  await switchField(ACTOR, true);
  assert.equal(await prisma.jobRole.count(), 2, "a renamed role is still the same one");
  assert.equal((await planOf((await roleOf("CALLING"))!)).length, 1, "a changed plan stays as HR left it");
  assert.equal((await names("STATE")).length, 36);
  assert.equal(await prisma.auditLog.count({ where: { action: "field.switch" } }), 3);
}));

test("a role of that name that exists already is used; its own plan stays, and without one it gets the two rounds", opts, () => asHome(async () => {
  await prisma.setting.deleteMany({ where: { key: { startsWith: "field." } } });
  await prisma.jobRole.updateMany({ where: { name: "Field executive" }, data: { name: "field OFFICER" } });
  await prisma.planRound.deleteMany({ where: { role: { name: "field OFFICER" } } });
  await switchField(ACTOR, true);
  assert.equal(await prisma.jobRole.count(), 2);
  assert.deepEqual([(await planOf((await roleOf("FIELD"))!)).length, (await planOf((await roleOf("CALLING"))!)).length], [2, 1]);
}));

test("lists: a city needs its state, a name is there once, and case doesn't make another", opts, () => asHome(async () => {
  const mh = (await fieldLists()).find((i) => i.name === "Maharashtra")!, gj = (await fieldLists()).find((i) => i.name === "Gujarat")!;
  const pune = await saveFieldItem(ACTOR, null, { kind: "CITY", name: "  Pune ", parentId: mh.id });
  assert.deepEqual((await fieldLists()).filter((i) => i.id === pune).map((i) => [i.name, i.parentId]), [["Pune", mh.id]]);
  await refused(saveFieldItem(ACTOR, null, { kind: "CITY", name: "pune", parentId: mh.id }), /already on the list/);
  await saveFieldItem(ACTOR, null, { kind: "CITY", name: "Pune", parentId: gj.id });
  await refused(saveFieldItem(ACTOR, null, { kind: "CITY", name: "Nashik", parentId: null }), /state/);
  await refused(saveFieldItem(ACTOR, null, { kind: "CITY", name: "Nashik", parentId: pune }), /state/);
  await refused(saveFieldItem(ACTOR, null, { kind: "LENDER", name: "   ", parentId: null }), /name/);
  await refused(saveFieldItem(ACTOR, null, { kind: "OTHER" as never, name: "X", parentId: null }), /list/);
  const bank = await saveFieldItem(ACTOR, null, { kind: "LENDER", name: "A Bank", parentId: null });
  await saveFieldItem(ACTOR, bank, { kind: "LENDER", name: "A Bank Ltd", parentId: null });
  assert.deepEqual(await names("LENDER"), ["A Bank Ltd"]);
  await saveFieldItem(ACTOR, bank, { kind: "LENDER", name: "A BANK Ltd", parentId: null });
}));

test("taken off the list it stays where it is used, and can come back", opts, () => asHome(async () => {
  const bank = (await fieldLists()).find((i) => i.kind === "LENDER")!;
  await retireFieldItem(ACTOR, bank.id, true);
  assert.equal((await fieldLists()).find((i) => i.id === bank.id)!.off, true);
  await retireFieldItem(ACTOR, bank.id, false);
  assert.equal((await fieldLists()).find((i) => i.id === bank.id)!.off, false);
  await refused(retireFieldItem(ACTOR, "nobody", true), /not found/);
}));

test("which details are required, and never without phone and email", opts, () => asHome(async () => {
  assert.ok((await required()).includes("phone") && (await required()).includes("birthDate"));
  await setRequired(ACTOR, ["education"]);
  assert.deepEqual(await required(), ["name", "phone", "email", "education"]);
  await refused(setRequired(ACTOR, ["shoes"]), /list/);
}));

test("days for each stage, 1 to 60", opts, () => asHome(async () => {
  assert.deepEqual(await stageDays(), { SOURCING: 3, ROUND: 2, PAPERS: 3, OFFER: 2, FIRST_VISIT: 3 });
  await setStageDays(ACTOR, { SOURCING: 5, ROUND: 1, OFFER: 60, FIRST_VISIT: 4 });
  assert.deepEqual(await stageDays(), { SOURCING: 5, ROUND: 1, PAPERS: 3, OFFER: 60, FIRST_VISIT: 4 });
  for (const bad of [0, 61, 1.5, NaN]) await refused(setStageDays(ACTOR, { SOURCING: bad, ROUND: 1, OFFER: 1, FIRST_VISIT: 1 }), /from 1 to 60/);
}));

test("with a mandate still open it can't be switched off", opts, () => asHome(async () => {
  const [state] = await fieldLists(), city = (await fieldLists()).find((i) => i.kind === "CITY")!, lender = (await fieldLists()).find((i) => i.kind === "LENDER")!;
  assert.ok(state);
  await prisma.drive.create({ data: { id: "m", title: "m", roleId: (await roleOf("FIELD"))!, createdById: "admin", opening: { create: { id: "mo", state: "PAUSED", createdById: "admin", description: "x", locationId: "pune", openedAt: new Date(), mandate: { create: { id: "m", number: 1, kind: "FIELD", cityId: city.id, lenderId: lender.id, openOn: new Date("2026-12-01"), targetOn: new Date("2027-01-31") } } } } } });
  await refused(switchField(ACTOR, false), /1 mandate/);
  await prisma.opening.update({ where: { id: "mo" }, data: { state: "CLOSED", closedAt: new Date() } });
  await switchField(ACTOR, false);
}));
