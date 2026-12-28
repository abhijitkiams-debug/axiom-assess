// time-and-exit tasks 6 and 9: the hourly grants, corrections, given days, optional holidays and year end (FR-A2, FR-A12, FR-A14, AC-A2, AC-A5, BR-4, BR-5).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { confirmYear, correct, give, leaveOf, pickHoliday, runLeave, yearEnd } from "../../src/lib/leave/entries";
import { balanceOn } from "../../src/lib/leave/balance";
import { ask, cancelLeave } from "../../src/lib/leave/requests";
import { setLeaving } from "../../src/lib/people/changes";
import { todayIn } from "../../src/lib/people/fields";
import { saveHoliday } from "../../src/lib/time/setup";
import { admin, as, form, HR, hrPune, leaveWorld, left, type World } from "../helpers/leave";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
before(async () => { if (hasTestDb) { d = await peopleDb(); w = await asHome(() => leaveWorld(d)); } });
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const rows = () => prisma.leaveEntry.findMany({ orderBy: [{ employeeId: "asc" }, { typeId: "asc" }, { on: "asc" }, { id: "asc" }] });
const version = async (id: string) => (await prisma.employee.findUniqueOrThrow({ where: { id } })).version;

t("the job run hourly, twice at once, or after three days off gives the same (AC-A2)", async () => {
  await runLeave("2026-12-31");
  assert.equal((await rows()).length, 0);
  await Promise.all([runLeave("2027-01-03"), runLeave("2027-01-03")]);
  const once = await rows();
  assert.equal(once.length, 6 * 3, "six people: casual, sick and one month of earned");
  await runLeave("2027-01-03");
  assert.deepEqual(await rows(), once);
  const promised = await left(w.ids.dev, w.types.earned, "2027-04-10");
  await runLeave("2027-04-10");
  const dev = (await rows()).filter((r) => r.employeeId === w.ids.dev && r.typeId === w.types.earned);
  assert.deepEqual([dev.length, dev.reduce((n, r) => n + r.amount, 0)], [4, promised]);
});

t("the day is the company's: at 19:00 UTC on 31 December it is already the new year in India (BR-5)", async () => {
  assert.equal(todayIn("Asia/Kolkata", new Date("2026-12-31T19:00:00Z")), "2027-01-01");
});

t("HR corrects with a reason and gives days with an end date, for others only (FR-A12, BR-1)", async () => {
  const boss = await admin("2027-04-10");
  await refused(correct(boss, w.ids.dev, w.types.casual, 100, " "), /why/);
  await refused(correct(boss, w.ids.dev, w.types.casual, 0, "Nothing"), /days/);
  await refused(correct(boss, w.ids.dev, w.types.unpaid, 100, "No"), /no balance/);
  await correct(boss, w.ids.dev, w.types.casual, -150, "Taken before Axiom");
  assert.equal(await left(w.ids.dev, w.types.casual, "2027-04-10"), 650);
  await give(boss, w.ids.dev, w.types.lieu, 100, "Worked on Sunday", null);
  const [g] = await prisma.leaveEntry.findMany({ where: { kind: "GIVEN" } });
  assert.equal(g.lapsesOn?.toISOString().slice(0, 10), "2027-06-09", "60 days, as the policy says");
  assert.equal(await left(w.ids.dev, w.types.lieu, "2027-06-10"), 0);
  await runLeave("2027-06-20"); await runLeave("2027-06-20");
  assert.equal(await prisma.leaveEntry.count({ where: { kind: "LAPSED" } }), 1);
  for (const [v, id] of [[await as("dev", "2027-04-10"), w.ids.dev], [await as("mira", "2027-04-10"), w.ids.dev], [await hrPune("2027-04-10"), w.ids.dev], [{ ...boss, selves: [w.ids.dev] }, w.ids.dev]] as [typeof boss, string][]) {
    await refused(correct(v, id, w.types.casual, 100, "Please"), /not found|your own/);
    await refused(give(v, id, w.types.lieu, 100, "Please", null), /not found|your own/);
  }
});

t("optional holidays: as many as the policy says, ahead of time, at their own place (FR-A2)", async () => {
  const [a, b, there] = [await saveHoliday(HR, null, { locationId: "blr", day: "2027-08-20", name: "Onam", optional: true }), await saveHoliday(HR, null, { locationId: "blr", day: "2027-10-20", name: "Dussehra", optional: true }), await saveHoliday(HR, null, { locationId: "pune", day: "2027-10-21", name: "Pune’s", optional: true })];
  const v = await as("dev", "2027-07-01");
  await Promise.allSettled([pickHoliday(v, a, true), pickHoliday(v, b, true)]);
  assert.equal(await prisma.holidayPick.count({ where: { employeeId: w.ids.dev } }), 1, "one a year");
  const [{ holidayId }] = await prisma.holidayPick.findMany({ where: { employeeId: w.ids.dev } });
  await refused(pickHoliday(v, holidayId === a ? b : a, true), /1 optional/);
  await refused(pickHoliday(v, there, true), /not found/);
  await pickHoliday(v, holidayId, false);
  await pickHoliday(v, a, true);
  await refused(pickHoliday(await as("dev", "2027-08-20"), a, false), /has passed|started/);
});

t("an optional holiday inside leave can't be given up, or its day would be free and not counted (BR-1)", async () => {
  const day = await saveHoliday(HR, null, { locationId: "blr", day: "2027-09-08", name: "Local", optional: true }), v = await as("chitra", "2027-07-01");
  await pickHoliday(v, day, true);
  const r = await ask(v, form(w.types.unpaid, "2027-09-07", "2027-09-09"));
  await refused(pickHoliday(v, day, false), /leave over that day/);
  await cancelLeave(v, r);
  await pickHoliday(v, day, false);
  assert.equal(await prisma.holidayPick.count({ where: { employeeId: w.ids.chitra } }), 0);
});

t("a last day takes back what isn't earned; taking the last day away returns it", async () => {
  const v = { id: "admin", today: "2027-06-20" };
  await setLeaving(v, w.ids.bala, await version(w.ids.bala), { noticeFrom: null, lastDay: "2027-06-30", reason: "Moving" });
  await runLeave("2027-07-01");
  assert.equal(await left(w.ids.bala, w.types.casual, "2027-07-01"), 400);
  await setLeaving({ ...v, today: "2027-07-01" }, w.ids.bala, await version(w.ids.bala), { noticeFrom: null, lastDay: null, reason: null });
  await runLeave("2027-07-02");
  assert.equal(await left(w.ids.bala, w.types.casual, "2027-07-02"), 800);
});

t("year end: a list to check, one confirm, HR's own number for one person, and the second time nothing (AC-A5)", async () => {
  await runLeave("2027-12-31");
  assert.deepEqual(await yearEnd(await admin("2027-12-31")), []);
  const boss = await admin("2028-01-03"), list = await yearEnd(boss);
  const dev = list.find((x) => x.employeeId === w.ids.dev && x.typeId === w.types.earned)!;
  assert.deepEqual([dev.left, dev.carry, dev.encash, dev.lapse], [1800, 1800, 0, 0]);
  assert.deepEqual(list.filter((x) => x.typeId === w.types.casual).map((x) => x.carry), [0, 0, 0, 0, 0, 0]);
  assert.equal(await left(w.ids.dev, w.types.earned, "2028-01-03"), 1950, "usable before HR confirms");
  await ask(await as("dev", "2028-01-03"), form(w.types.earned, "2028-01-10", "2028-01-21"));
  assert.ok((await yearEnd(await hrPune("2028-01-03"))).every((x) => x.employeeId === w.ids.pune), "each HR user confirms their own people");
  await refused(confirmYear(boss, [w.ids.dev], { [`${w.ids.dev} ${w.types.earned} 2027-01-01`]: 9900 }), /more than/);
  const done = await Promise.all([confirmYear(boss, null, { [`${w.ids.dev} ${w.types.earned} 2027-01-01`]: 1000 }), confirmYear(boss, null, { [`${w.ids.dev} ${w.types.earned} 2027-01-01`]: 1000 })]);
  assert.equal(done[0] + done[1], 6);
  assert.deepEqual(await yearEnd(boss), []);
  const all = await rows();
  assert.equal(await confirmYear(boss, null, {}), 0);
  assert.deepEqual(await rows(), all);
  assert.equal(await left(w.ids.dev, w.types.earned, "2028-01-31"), 150 + 1000 - 1000);
  assert.deepEqual(all.filter((r) => r.kind === "ENCASH").map((r) => r.amount), [-800]);
});

t("nobody confirms their own year, and a manager can't at all", async () => {
  const boss = { ...(await admin("2029-01-02")), selves: [w.ids.mira] };
  assert.ok(!(await yearEnd(boss)).some((x) => x.employeeId === w.ids.mira));
  assert.equal(await confirmYear(boss, [w.ids.mira], {}), 0);
  assert.equal(await confirmYear(await as("mira", "2029-01-02"), [w.ids.dev], {}), 0);
});

t("every balance equals the sum of the entries it shows, on any date (AC-A2)", async () => {
  const day = "2028-03-15";
  await runLeave(day);
  for (const l of (await leaveOf(prisma, null, day)).values()) for (const [type, n] of balanceOn(l.person, l.entries, day)) {
    assert.equal(l.entries.filter((e) => e.typeId === type && e.year === "2028-01-01" && e.on <= day).reduce((s, e) => s + e.amount, 0), n);
  }
});
