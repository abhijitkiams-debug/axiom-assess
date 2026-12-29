// time-and-exit tasks 4 and 5: whose pattern, holidays and policy apply on a day, and keeping them (FR-A1 to FR-A5, AC-A3, BR-2).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { balanceOn, policyOn } from "../../src/lib/leave/balance";
import { viewerFor } from "../../src/lib/people/access";
import { changeValues } from "../../src/lib/people/changes";
import { deleteGroup, membersOf, saveGroup, type Rules } from "../../src/lib/people/groups";
import { givePattern, copyHolidays, copyPolicy, move, movedBy, removeHoliday, removePattern, removePolicy, saveHoliday, savePattern, savePolicy, saveRule, saveType, startingPolicy, switchPolicy, warnings, withoutPolicy } from "../../src/lib/time/setup";
import { fits, timelines } from "../../src/lib/time/timeline";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => { if (hasTestDb) d = await peopleDb(); });
after(async () => d?.close());
const boss = () => viewerFor({ id: "admin", role: "SUPER_ADMIN", email: "asha@example.test" }, TODAY);
const group = (name: string, rules: Rules) => saveGroup(ACTOR, null, { name, rules });
const RULE = { offered: true, give: "YEARLY" as const, days: 800, workedPer: null, workedAfter: null, canAsk: true, halfDays: true, mostAtOnce: null, noticeDays: 0, documentAfter: null, carry: 0, rest: "LAPSE" as const, lapseDays: null, waitMonths: 0, countsOff: false, forWorking: false };
const change = async (id: string, values: Record<string, string>, startsOn: string) => {
  const { version } = await prisma.employee.findUniqueOrThrow({ where: { id } });
  await changeValues(ACTOR, id, version, { values, startsOn, reason: "Move" });
};
let ids: Record<"asha" | "bala" | "chitra" | "dev", string>;

test("who fits a group is the same answer the group page gives, for any rules", opts, () => asHome(async () => {
  await prisma.orgItem.create({ data: { id: "fraud", kind: "DEPARTMENT", name: "Fraud", parentId: "risk" } });
  ids = {
    asha: await person("Asha", { DEPARTMENT: "risk", GRADE: "g3" }), bala: await person("Bala", { LEGAL_ENTITY: "beta", LOCATION: "pune", DEPARTMENT: "fraud" }),
    chitra: await person("Chitra", { EMPLOYMENT_TYPE: "CONTRACTOR" }), dev: await person("Dev", { DEPARTMENT: "sales", GRADE: "g4" }),
  };
  const [v, all] = [await boss(), await timelines(prisma, null, TODAY)];
  for (const rules of [{}, { DEPARTMENT: ["risk"] }, { DEPARTMENT: ["fraud", "sales"], LEGAL_ENTITY: ["beta"] }, { LOCATION: ["blr"], EMPLOYMENT_TYPE: ["PERMANENT"] }, { GRADE: ["g3", "g4"] }, { EMPLOYMENT_TYPE: ["INTERN"] }] as Rules[]) {
    const mine = [...all.people.values()].filter((p) => fits(rules, p.at(TODAY), all.above)).map((p) => p.name).sort();
    assert.deepEqual(mine, (await membersOf(v, rules)).names, JSON.stringify(rules));
  }
}));

test("the first pattern that fits is theirs; one of their own comes before it; nobody set: Monday to Friday", opts, () => asHome(async () => {
  const week = async (id: string, from: string) => (await timelines(prisma, [id], TODAY)).people.get(id)!.days(from, `${from.slice(0, 8)}${Number(from.slice(8)) + 6}`).map((x) => x.work).join("");
  assert.equal(await week(ids.asha, "2027-01-04"), "2222200");
  const risk = await group("Risk", { DEPARTMENT: ["risk"] });
  const all = await savePattern(ACTOR, null, { name: "Everyone", groupId: null, forAll: true, startsOn: "2024-01-01", days: [2, 2, 2, 2, 2, 1, 0] });
  const crew = await savePattern(ACTOR, null, { name: "Crew", groupId: risk, forAll: false, startsOn: "2024-01-01", days: [0, 2, 2, 2, 2, 2, 0] });
  const own = await savePattern(ACTOR, null, { name: "Three days", groupId: null, forAll: false, startsOn: "2024-01-01", days: [2, 2, 2, 0, 0, 0, 0] });
  assert.equal(await week(ids.asha, "2027-01-04"), "0222220", "her group's");
  assert.equal(await week(ids.dev, "2027-01-04"), "2222210", "everyone's, though it was made first");
  await givePattern(await boss(), ids.asha, own, "2027-01-06");
  assert.equal(await week(ids.asha, "2027-01-04"), "0220000", "her own from Wednesday");
  await givePattern(await boss(), ids.asha, null, "2027-01-11");
  assert.equal(await week(ids.asha, "2027-01-11"), "0222220", "back to her group's");
  await refused(givePattern({ ...(await boss()), scope: { entityIds: ["beta"], locationIds: [] } }, ids.asha, own, "2027-02-01"), /not found/);
  await refused(givePattern({ ...(await boss()), selves: [ids.asha] }, ids.asha, own, "2027-02-01"), /your own/);
  await refused(removePattern(ACTOR, own), /someone has/);
  await refused(savePattern(ACTOR, null, { name: "Odd", groupId: null, forAll: false, startsOn: "2024-01-02", days: [2, 2, 2, 2, 2, 0, 0] }), /Monday/);
  await refused(savePattern(ACTOR, null, { name: "Never", groupId: null, forAll: false, startsOn: "2024-01-01", days: [0, 0, 0, 0, 0, 0, 0] }), /at least one/);
  await refused(savePattern(ACTOR, null, { name: "Second", groupId: null, forAll: true, startsOn: "2024-01-01", days: [2, 2, 2, 2, 2, 0, 0] }), /already/);
  await refused(deleteGroup(ACTOR, risk), /used by/);
  await removePattern(ACTOR, crew);
  await removePattern(ACTOR, all);
  await deleteGroup(ACTOR, risk);
}));

test("holidays are those of where they work that day; an optional one counts once picked", opts, () => asHome(async () => {
  const pongal = await saveHoliday(ACTOR, null, { locationId: "blr", day: "2027-01-15", name: "Pongal", optional: false });
  await saveHoliday(ACTOR, null, { locationId: "pune", day: "2027-02-19", name: "Shivaji Jayanti", optional: false });
  const eid = await saveHoliday(ACTOR, null, { locationId: "blr", day: "2027-03-10", name: "Eid", optional: true });
  await change(ids.dev, { LOCATION: "pune" }, "2027-02-01");
  const dev = async () => (await timelines(prisma, [ids.dev], TODAY)).people.get(ids.dev)!;
  assert.deepEqual((await dev()).days("2027-01-01", "2027-03-31").filter((x) => x.holiday).map((x) => x.holiday), ["Pongal", "Shivaji Jayanti"]);
  await prisma.holidayPick.create({ data: { holidayId: eid, employeeId: ids.asha } });
  assert.deepEqual((await timelines(prisma, [ids.asha], TODAY)).people.get(ids.asha)!.days("2027-01-01", "2027-03-31").filter((x) => x.holiday).map((x) => x.holiday), ["Pongal", "Eid"]);
  await refused(saveHoliday(ACTOR, null, { locationId: "blr", day: "2027-01-15", name: "Again", optional: false }), /already/);
  await refused(saveHoliday(ACTOR, null, { locationId: "acme", day: "2027-01-16", name: "Not a place", optional: false }), /location/);
  assert.equal(await copyHolidays(ACTOR, "blr", 2027, 2028), 2);
  assert.equal(await copyHolidays(ACTOR, "blr", 2027, 2028), 0, "only what is missing");
  await removeHoliday(ACTOR, pongal);
  assert.equal(await prisma.holiday.count({ where: { locationId: "blr" } }), 3);
}));

let P: Record<"acme" | "beta" | "casual", string>;
test("two entities, two policies: each follows its own, and a move changes it on that day only (AC-A3)", opts, () => asHome(async () => {
  const [acme, beta] = [await group("Acme", { LEGAL_ENTITY: ["acme"], EMPLOYMENT_TYPE: ["PERMANENT"] }), await group("Beta", { LEGAL_ENTITY: ["beta"] })];
  const casual = await saveType(ACTOR, null, { name: "Casual", paid: true, private: false });
  P = { casual, acme: await savePolicy(ACTOR, null, { name: "Acme", groupId: acme, yearMonth: 1, optionalHolidays: 0 }), beta: await savePolicy(ACTOR, null, { name: "Beta", groupId: beta, yearMonth: 1, optionalHolidays: 1 }) };
  await saveRule(ACTOR, P.acme, casual, null, RULE);
  await saveRule(ACTOR, P.beta, casual, null, { ...RULE, days: 1200 });
  const asha = async () => (await timelines(prisma, [ids.asha], TODAY)).people.get(ids.asha)!;
  assert.equal(policyOn(await asha(), "2027-01-01"), null, "not switched on");
  await switchPolicy(ACTOR, P.acme, "2027-01-01");
  await switchPolicy(ACTOR, P.beta, "2027-01-01");
  const before = await asha();
  assert.equal(policyOn(before, "2026-12-31"), null);
  assert.equal(balanceOn(before, [], "2027-03-31").get(casual), 800);
  await change(ids.asha, { LEGAL_ENTITY: "beta" }, "2027-04-01");
  const moved = await asha();
  assert.deepEqual([policyOn(moved, "2027-03-31")?.id, policyOn(moved, "2027-04-01")?.id], [P.acme, P.beta]);
  assert.equal(balanceOn(moved, [], "2027-03-31").get(casual), 800, "the past does not change");
  assert.equal(balanceOn(moved, [], "2027-04-01").get(casual), 1100);
  assert.deepEqual((await withoutPolicy(await boss(), "2027-01-01")).map((p) => p.name), [], "a contractor gets no leave, so is not listed");
  await person("Esha", { EMPLOYMENT_TYPE: "INTERN" });
  assert.deepEqual((await withoutPolicy(await boss(), "2027-01-01")).map((p) => p.name), ["Esha"]);
  assert.deepEqual(await withoutPolicy({ ...(await boss()), scope: { entityIds: ["beta"], locationIds: [] } }, "2027-01-01"), [], "HR for one place sees their own people");
  assert.equal((await prisma.peopleGroup.findMany({ where: { id: { in: [acme, beta] } } })).length, 2);
  await refused(deleteGroup(ACTOR, acme), /used by/);
  assert.equal(await movedBy(acme, { LEGAL_ENTITY: ["acme"], EMPLOYMENT_TYPE: ["PERMANENT", "INTERN"] }, "2027-01-01"), 1, "Esha would get a policy");
  assert.equal(await movedBy(acme, { LEGAL_ENTITY: ["acme"], EMPLOYMENT_TYPE: ["PERMANENT"] }, "2027-01-01"), 0);
}));

test("the first that fits wins, and the order can be changed", opts, () => asHome(async () => {
  const all = await savePolicy(ACTOR, null, { name: "Everyone else", groupId: null, yearMonth: 1, optionalHolidays: 0 });
  await saveRule(ACTOR, all, P.casual, null, { ...RULE, days: 300 });
  await switchPolicy(ACTOR, all, "2027-01-01");
  const mine = async (id: string) => policyOn((await timelines(prisma, [id], TODAY)).people.get(id)!, "2027-01-01")?.id ?? null;
  assert.equal(await mine(ids.dev), P.acme);
  assert.equal(await mine(ids.chitra), null, "a policy for everyone leaves contractors out");
  await move(ACTOR, "policy", all, -1);
  await move(ACTOR, "policy", all, -1);
  await move(ACTOR, "policy", all, -1); // it is first already
  assert.equal(await mine(ids.dev), all);
  await switchPolicy(ACTOR, all, null);
  assert.equal(await mine(ids.dev), P.acme, "switched off before it began");
  await removePolicy(ACTOR, all);
}));

test("rules are settings: checked, changed from a date, and never under a request that uses them", opts, () => asHome(async () => {
  await refused(saveRule(ACTOR, P.acme, P.casual, "2027-06-01", { ...RULE, give: "WORKED" }), /worked/);
  await refused(saveRule(ACTOR, P.acme, P.casual, "2027-06-01", { ...RULE, days: 40000 }), /366/);
  await refused(saveRule(ACTOR, P.acme, P.casual, TODAY.replace("25", "24"), RULE), /today or later/);
  await refused(saveRule(ACTOR, P.acme, P.casual, null, RULE), /from which day/);
  await saveRule(ACTOR, P.acme, P.casual, "2027-06-01", { ...RULE, days: 1000 });
  await saveRule(ACTOR, P.acme, P.casual, "2027-06-01", { ...RULE, days: 900 });
  await refused(saveRule(ACTOR, P.acme, P.casual, "2027-07-01", { ...RULE, give: "MONTHLY" }), /first day of a leave year/);
  const rules = await prisma.leaveRule.findMany({ where: { policyId: P.acme }, orderBy: { startsOn: "asc" } });
  assert.deepEqual(rules.map((r) => r.days), [800, 900]);
  await prisma.leaveRequest.create({ data: { employeeId: ids.dev, typeId: P.casual, ruleId: rules[1].id, fromDay: new Date("2027-06-07"), toDay: new Date("2027-06-07"), createdById: "admin" } });
  await refused(saveRule(ACTOR, P.acme, P.casual, "2027-06-01", RULE), /already uses/);
  await refused(savePolicy(ACTOR, P.acme, { name: "Acme", groupId: null, yearMonth: 4, optionalHolidays: 0 }), /year/);
  await refused(switchPolicy(ACTOR, P.acme, null), /used/);
  await refused(removePolicy(ACTOR, P.acme), /used/);
  await refused(saveType(ACTOR, null, { name: "casual ", paid: true, private: false }), /already/);
  assert.ok((await prisma.auditLog.count({ where: { action: { startsWith: "leave." } } })) > 10, "every change is logged");
}));

test("the starting policy: HR's to change, not switched on, copied for the next entity, and warned about below the minimum", opts, () => asHome(async () => {
  const id = await startingPolicy(ACTOR);
  const p = await prisma.leavePolicy.findUniqueOrThrow({ where: { id }, include: { rules: { include: { type: true } } } });
  assert.equal(p.startsOn, null);
  assert.equal(p.optionalHolidays, 2);
  const rule = (name: string) => p.rules.find((r) => r.type.name === name)!;
  assert.deepEqual([rule("Earned").days, rule("Earned").give, rule("Earned").carry, rule("Earned").rest], [1800, "MONTHLY", 4500, "ENCASH"]);
  assert.deepEqual([rule("Casual").typeId, rule("Casual").mostAtOnce, rule("Sick").documentAfter, rule("Day in lieu").lapseDays], [P.casual, 3, 2, 60]);
  assert.deepEqual([rule("Maternity").days, rule("Maternity").canAsk, rule("Maternity").countsOff, rule("Maternity").type.private], [18200, false, true, true]);
  assert.deepEqual(await warnings(id), []);
  const copy = await copyPolicy(ACTOR, id);
  assert.equal(await prisma.leaveRule.count({ where: { policyId: copy } }), p.rules.length);
  await saveRule(ACTOR, copy, rule("Earned").typeId, null, { ...RULE, give: "MONTHLY", days: 1000, carry: 1000 });
  await saveRule(ACTOR, copy, rule("Maternity").typeId, null, { ...RULE, give: "HAND", days: 8400, canAsk: false, countsOff: true });
  const said = (await warnings(copy)).join(" ");
  assert.match(said, /one day for every 20/); assert.match(said, /30 days/); assert.match(said, /26 weeks/);
  assert.ok(await prisma.auditLog.findFirst({ where: { action: "leave.rule", entityId: copy, meta: { path: ["below"], not: "null" } } }) , "saving it is logged");
}));
