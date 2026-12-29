// time-and-exit release 15: a team's week, swaps, overtime and the limits, on a real database. Made-up people only.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { daysOf } from "../../src/lib/attendance/days";
import { askLieu } from "../../src/lib/attendance/fixes";
import { answerOvertime as answerHours, hoursWeek, type Extra } from "../../src/lib/attendance/overtime";
import { agreeSwap, answerSwaps, askSwap, cancelSwap, fillWeek, myRoster, publishWeek, rosterMenu, rosterTeams, rosterWeek, saveWeek, swapsFor, weekAsked, type Change } from "../../src/lib/attendance/rosters";
import { removeShift, saveAttendance, saveShift } from "../../src/lib/attendance/setup";
import { closeMonth, monthView, sheetBook } from "../../src/lib/attendance/sheet";
import { prisma } from "../../src/lib/db";
import { answer, ask } from "../../src/lib/leave/requests";
import { changeValues } from "../../src/lib/people/changes";
import { saveGroup } from "../../src/lib/people/groups";
import { readGrid } from "../../src/lib/sheets";
import { saveRule } from "../../src/lib/time/setup";
import { timelines } from "../../src/lib/time/timeline";
import { admin, as, form, HR, hrPune, left, leaveWorld, NOW, RULE, type World } from "../helpers/leave";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World, day: string, late: string;
const ist = (s: string) => new Date(`${s.replace(" ", "T")}:00+05:30`);
const WEEK = "2027-06-07"; // the Monday after NOW; Friday the 11th is a holiday
const kindOf = async (id: string, on: string) => (await timelines(prisma, [id], NOW)).people.get(id)!.days(on, on)[0];
const cell = async (id: string, on: string, monday = WEEK) => (await rosterWeek(await admin(), w.ids.mira, monday)).rows.find((r) => r.id === id)!.days.find((x) => x.day === on)!;
/** What the page sends: the cell as it was, and as it becomes. */
const change = async (id: string, on: string, to: Change["to"], monday = WEEK): Promise<Change> => ({ employeeId: id, day: on, was: (await cell(id, on, monday)).key, to });
let n = 0;
const marked = (id: string, inAt: string, outAt: string) => prisma.mark.createMany({ data: [[inAt, "IN"], [outAt, "OUT"]].map(([at, way]) => ({ employeeId: id, at: ist(at), receivedAt: ist(at), way, source: "APP", key: `k-${++n}` })) });

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await asHome(async () => {
    w = await leaveWorld(d);
    day = await saveShift(HR, null, { name: "Day", startsAt: 540, endsAt: 1080, breakMinutes: 60, grace: 10 });
    late = await saveShift(HR, null, { name: "Late", startsAt: 840, endsAt: 1380, breakMinutes: 60, grace: 10 });
    const acme = await saveGroup(HR, null, { name: "Acme", rules: { LEGAL_ENTITY: ["acme"] } });
    await saveAttendance({ ...HR, today: "2027-05-01" }, null, { groupId: acme, way: "APP", shiftId: day, startsOn: "2027-05-01", endsOn: null });
  });
});
after(async () => { await d?.close(); });
/** As the page sends it: with the answer it showed. */
const answerOvertime = async (v: Parameters<typeof answerHours>[0], rows: Omit<Extra, "was">[], yes: boolean, at: Date) =>
  answerHours(v, await Promise.all(rows.map(async (r) => { const o = await prisma.overtime.findUnique({ where: { employeeId_day: { employeeId: r.employeeId, day: new Date(r.day) } } }); return { ...r, was: o && o.minutes >= r.minutes ? (o.state as Extra["was"]) : null }; })), yes, at);
const home = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));

home("a manager fills a week from the pattern; only whoever makes it sees it (FR-C7)", async () => {
  const mira = await as("mira"), dev = await as("dev");
  assert.deepEqual((await rosterTeams(mira)).map((t) => t.name), ["Mira"]);
  assert.deepEqual((await rosterTeams(await as("ceo"))).map((t) => t.name), ["Ceo", "Mira"], "and those of the managers below");
  assert.deepEqual(await rosterTeams(dev), []);
  await refused(rosterWeek(dev, w.ids.mira, WEEK), /not found/);
  await refused(rosterWeek(await hrPune(), w.ids.mira, WEEK), /not found/);
  await refused(fillWeek(dev, w.ids.mira, WEEK), /not found/);

  assert.equal(await fillWeek(mira, w.ids.mira, WEEK), 21, "three people, seven days");
  assert.equal(await fillWeek(mira, w.ids.mira, WEEK), 0, "again changes nothing");
  const week = await rosterWeek(mira, w.ids.mira, WEEK), row = week.rows.find((r) => r.id === w.ids.dev)!;
  assert.deepEqual(week.rows.map((r) => r.name), ["Bala", "Chitra", "Dev"]);
  assert.deepEqual(row.days.map((x) => [x.state, x.work, x.shiftId]), [...Array(5).fill(["draft", 2, day]), ["draft", 0, null], ["draft", 0, null]]);
  assert.equal(row.days[4].holiday, "Founders’ day");
  assert.equal(week.drafts, 21);
  assert.deepEqual((await myRoster(dev)).days, [], "nobody else sees a draft");
  assert.equal((await kindOf(w.ids.dev, "2027-06-12")).work, 0);
});

home("days are changed, and what someone else changed meanwhile is not overwritten", async () => {
  const mira = await as("mira"), c = await change(w.ids.dev, "2027-06-12", { work: 2, shiftId: late });
  await saveWeek(mira, w.ids.mira, WEEK, [c, await change(w.ids.dev, "2027-06-07", { work: 0, shiftId: null })]);
  assert.deepEqual([(await cell(w.ids.dev, "2027-06-12")).shiftId, (await cell(w.ids.dev, "2027-06-07")).work], [late, 0]);
  await refused(saveWeek(mira, w.ids.mira, WEEK, [c]), /changed meanwhile/);
  const to = { work: 2, shiftId: day } as const;
  await refused(saveWeek(mira, w.ids.mira, WEEK, [{ employeeId: w.ids.pune, day: "2027-06-08", was: "", to }]), /not found/);
  await refused(saveWeek(mira, w.ids.mira, WEEK, [{ employeeId: w.ids.dev, day: "2027-06-15", was: "", to }]), /this week/);
  await refused(saveWeek(mira, w.ids.mira, "2027-05-31", [{ employeeId: w.ids.dev, day: "2027-05-31", was: "", to }]), /has passed/);
  await refused(saveWeek(mira, w.ids.mira, WEEK, [await change(w.ids.dev, "2027-06-08", { work: 2, shiftId: "nope" })]), /shift from the list/);
  await refused(saveWeek(mira, w.ids.mira, WEEK, [await change(w.ids.dev, "2027-06-08", { work: 3 as 2, shiftId: day })]), /list/);
  await saveWeek(mira, w.ids.mira, WEEK, [await change(w.ids.chitra, "2027-06-13", null)]);
  assert.equal((await cell(w.ids.chitra, "2027-06-13")).state, "none", "a draft can be cleared");
  assert.equal(await fillWeek(mira, w.ids.mira, WEEK), 1);
});

home("publishing makes it theirs: the calendar, the shift of a mark, and leave already approved (FR-C7)", async () => {
  const mira = await as("mira"), dev = await as("dev");
  const id = await ask(dev, form(w.types.casual, "2027-06-07", "2027-06-08"));
  await answer(mira, [id], true);
  const casual = () => left(w.ids.dev, w.types.casual, "2027-06-10"), before = await casual();
  assert.equal(await publishWeek(mira, w.ids.mira, WEEK), 21);
  assert.equal(await casual(), before + 100, "Monday became a day off, so its leave came back");
  assert.deepEqual([(await kindOf(w.ids.dev, "2027-06-07")).work, (await kindOf(w.ids.dev, "2027-06-12")).work, (await kindOf(w.ids.dev, "2027-06-11")).holiday], [0, 2, "Founders’ day"]);
  assert.equal((await timelines(prisma, [w.ids.dev], NOW)).people.get(w.ids.dev)!.marksBy("2027-06-12")!.shift!.name, "Late");
  const mine = await myRoster(dev);
  assert.deepEqual(mine.days.slice(0, 6).map((x) => x.shift?.name ?? x.holiday ?? "Off"), ["Off", "Day", "Day", "Day", "Day", "Late"]);
  assert.equal(mine.days.some((x) => x.changed), false);
  assert.equal(await publishWeek(mira, w.ids.mira, WEEK), 0);
});

home("a later change shows at once, marked as changed; a published day can't be taken out", async () => {
  const mira = await as("mira");
  await saveWeek(mira, w.ids.mira, WEEK, [await change(w.ids.dev, "2027-06-09", { work: 2, shiftId: late })]);
  const x = (await myRoster(await as("dev"))).days.find((y) => y.day === "2027-06-09")!;
  assert.deepEqual([x.shift!.name, x.changed], ["Late", true]);
  await refused(saveWeek(mira, w.ids.mira, WEEK, [await change(w.ids.dev, "2027-06-09", null)]), /published/);
  assert.equal(await prisma.auditLog.count({ where: { action: "attendance.roster", entityId: w.ids.dev } }), 1);
});

home("a shift on a published roster keeps its times and can't be removed", async () => {
  await refused(saveShift(HR, late, { name: "Late", startsAt: 900, endsAt: 1380, breakMinutes: 60, grace: 10 }), /being used/);
  await refused(removeShift(HR, late), /being used/);
});

home("two people swap a day once both agree and the manager approves; never one's own (FR-C7, BR-1)", async () => {
  const [mira, dev, bala] = [await as("mira"), await as("dev"), await as("bala")], on = "2027-06-09"; // Dev: Late, Bala: Day
  const offered = (await myRoster(dev)).days.find((x) => x.day === on)!.with;
  assert.deepEqual(offered.map((p) => [p.name, p.says]), [["Bala", "Day, 09:00 to 18:00"], ["Chitra", "Day, 09:00 to 18:00"]]);
  await refused(askSwap(dev, on, w.ids.pune), /can’t swap/);
  await refused(askSwap(dev, "2027-06-10", w.ids.bala), /can’t swap/); // the same shift
  await refused(askSwap(dev, NOW, w.ids.bala), /can’t swap/);
  const id = await askSwap(dev, on, w.ids.bala);
  await refused(askSwap(dev, on, w.ids.chitra), /already asked/);
  assert.deepEqual(await swapsFor(mira), [], "not before the other has agreed");
  await refused(agreeSwap(dev, id, true), /not found/);
  await refused(agreeSwap(await as("chitra"), id, true), /not found/);
  assert.equal((await myRoster(bala)).asked[0].id, id);
  await agreeSwap(bala, id, true);
  assert.deepEqual((await swapsFor(mira)).map((s) => [s.from.name, s.from.says, s.to.name, s.to.says]), [["Dev", "Late, 14:00 to 23:00", "Bala", "Day, 09:00 to 18:00"]]);
  assert.deepEqual(await swapsFor(bala), []);
  assert.equal((await answerSwaps(dev, [id], true)).done, 0);
  assert.equal((await answerSwaps(await hrPune(), [id], true)).done, 0);
  assert.deepEqual(await answerSwaps(mira, [id], true), { done: 1, refused: [] });
  assert.deepEqual([(await cell(w.ids.dev, on)).shiftId, (await cell(w.ids.bala, on)).shiftId], [day, late]);
  assert.equal((await myRoster(bala)).days.find((x) => x.day === on)!.changed, true);
  assert.match((await answerSwaps(mira, [id], true)).refused[0].why, /already/);
});

home("a swap ends when it is taken back, refused, or the roster changes under it", async () => {
  const [mira, dev, bala] = [await as("mira"), await as("dev"), await as("bala")], on = "2027-06-09";
  const state = async (id: string) => (await prisma.swap.findUniqueOrThrow({ where: { id } })).state;
  const one = await askSwap(dev, on, w.ids.bala);
  await refused(cancelSwap(await as("chitra"), one), /not found/);
  await cancelSwap(dev, one);
  const two = await askSwap(dev, on, w.ids.bala);
  await agreeSwap(bala, two, false);
  const three = await askSwap(dev, on, w.ids.bala);
  await agreeSwap(bala, three, true);
  await refused(answerSwaps(mira, [three], false, ""), /why/i);
  assert.equal((await answerSwaps(mira, [three], false, "We need you there")).done, 1);
  const four = await askSwap(dev, on, w.ids.bala);
  await agreeSwap(bala, four, true);
  await saveWeek(mira, w.ids.mira, WEEK, [await change(w.ids.bala, on, { work: 0, shiftId: null })]);
  assert.deepEqual([await state(one), await state(two), await state(three), await state(four)], ["CANCELLED", "DECLINED", "DECLINED", "CANCELLED"]);
});

home("someone on leave that day can't swap it, also when it was approved after the swap was asked", async () => {
  const [mira, dev, bala] = [await as("mira"), await as("dev"), await as("bala")], on = "2027-06-12"; // Dev works, Bala is off
  const id = await askSwap(bala, on, w.ids.dev);
  await agreeSwap(dev, id, true);
  const leave = await ask(dev, form(w.types.casual, on));
  await answer(mira, [leave], true);
  assert.match((await answerSwaps(mira, [id], true)).refused[0].why, /no longer/);
  await refused(askSwap(bala, on, w.ids.dev), /can’t swap/);
});

home("hours past the shift count once the manager approves them, and never more than there are (FR-C10, BR-1)", async () => {
  const past = await as("mira", "2027-06-15"), at = ist("2027-06-15 12:00"), id = w.ids.dev;
  await marked(id, "2027-06-10 09:00", "2027-06-10 20:00"); // 10 hours of 8
  await marked(id, "2027-06-13 09:00", "2027-06-13 13:00"); // a day off
  const on = async (x: string) => (await daysOf(prisma, [id], x, x, "2027-06-15", at)).get(id)!.days[0];
  assert.deepEqual([(await on("2027-06-10")).extra, (await on("2027-06-13")).extra, (await on("2027-06-10")).overtime], [120, 240, 0]);
  const row = { employeeId: id, day: "2027-06-10", minutes: 120 };
  assert.match((await answerOvertime(await as("dev", "2027-06-15"), [row], true, at)).refused[0].why, /not found/);
  assert.match((await answerOvertime(await as("bala", "2027-06-15"), [row], true, at)).refused[0].why, /not found/);
  assert.match((await answerOvertime(past, [{ ...row, minutes: 100 }], true, at)).refused[0].why, /changed/);
  assert.equal((await answerOvertime(past, [row], true, at)).done, 1);
  assert.equal((await on("2027-06-10")).overtime, 120);
  assert.equal((await answerOvertime(past, [row], false, at)).done, 1, "the answer can be changed");
  assert.equal((await on("2027-06-10")).overtime, 0);
  await answerOvertime(past, [row], true, at);
  await prisma.dayFix.create({ data: { employeeId: id, day: new Date("2027-06-10"), kind: "TIMES", inAt: 540, outAt: 1140, reason: "x", state: "APPROVED", createdById: "x", answeredById: "x", answeredAt: at } });
  assert.equal((await on("2027-06-10")).overtime, 60, "a correction left less");
});

home("a day off that was worked gives a day back or overtime, not both", async () => {
  const at = ist("2027-06-15 12:00"), dev = await as("dev", "2027-06-15"), mira = await as("mira", "2027-06-15"), id = w.ids.dev, on = "2027-06-13";
  await saveRule(HR, w.policy, w.types.lieu, NOW, { ...RULE, give: "HAND", days: 0, lapseDays: 60, forWorking: true });
  await answerOvertime(mira, [{ employeeId: id, day: on, minutes: 240 }], true, at);
  await refused(askLieu(dev, { day: on, amount: 50, typeId: w.types.lieu }, "Stock count", at), /overtime/);
  await answerOvertime(mira, [{ employeeId: id, day: on, minutes: 240 }], false, at);
  await askLieu(dev, { day: on, amount: 50, typeId: w.types.lieu }, "Stock count", at);
  assert.match((await answerOvertime(mira, [{ employeeId: id, day: on, minutes: 240 }], true, at)).refused[0].why, /changed/);
});

home("HR is warned at 48 hours, a week without rest, and 144 hours a quarter (FR-C10)", async () => {
  const at = ist("2027-06-22 12:00"), hr = await admin("2027-06-22");
  for (let i = 14; i <= 20; i++) await marked(w.ids.bala, `2027-06-${i} 09:00`, `2027-06-${i} 18:00`);
  await prisma.overtime.createMany({ data: Array.from({ length: 12 }, (_, i) => ({ employeeId: w.ids.chitra, day: new Date(`2027-05-${i + 10}`), minutes: 720, state: "APPROVED", answeredById: "x" })) });
  const { warnings } = await hoursWeek(hr, "2027-06-14", at);
  assert.deepEqual(warnings.map((x) => [x.name, x.why]), [["Bala", ["56 h in the week", "No day of rest"]], ["Chitra", ["144 h of overtime this quarter"]]]);
  assert.deepEqual((await hoursWeek(await hrPune("2027-06-22"), "2027-06-14", at)).warnings, []);
  assert.deepEqual((await hoursWeek(await as("mira", "2027-06-22"), "2027-06-14", at)).warnings, [], "HR only");
});

home("the sheet holds approved overtime, and a later answer comes as a correction (FR-C12, FR-C13)", async () => {
  const hr = await admin("2027-07-05"), at = ist("2027-07-05 12:00");
  // Everything else about June is settled at once: this is about hours.
  await prisma.dayFix.updateMany({ where: { state: "WAITING" }, data: { state: "CANCELLED" } });
  const june = await monthView(hr, "acme", "2027-06", at), dev = june.people.find((p) => p.id === w.ids.dev)!;
  assert.equal(dev.overtime, 60);
  assert.ok(june.unanswered > 0, "Bala’s weekend waits for an answer");
  await closeMonth(hr, "acme", "2027-06", at);
  assert.equal((await monthView(hr, "acme", "2027-06", at)).people.find((p) => p.id === w.ids.dev)!.overtime, 60);
  const sheets = await readGrid(await sheetBook(hr, "acme", "2027-06", at), "x.xlsx", { maxRows: 5000 });
  assert.match(JSON.stringify(sheets), /Overtime, hours/);
  await answerOvertime(hr, [{ employeeId: w.ids.bala, day: "2027-06-19", minutes: 480 }], true, at);
  const july = await monthView(hr, "acme", "2027-07", at), c = july.corrections.find((x) => x.id === w.ids.bala)!;
  assert.deepEqual([c.day, c.was!.overtime, c.overtime], ["2027-06-19", 0, 480]);
  assert.equal(july.corrections.length, 1);
});

home("a week in the address is a Monday, and never past 26 weeks ahead; the menu knows who has a roster", async () => {
  const hr = await admin();
  assert.equal(weekAsked(hr, "2027-06-10"), WEEK);
  assert.equal(weekAsked(hr, "not a day"), weekAsked(hr, NOW));
  const last = weekAsked(hr, "2099-01-01");
  assert.ok(last > "2027-11-01" && last < "2027-12-31", last);
  assert.deepEqual(await rosterMenu(await as("top")), { has: false, asked: 0 });
  await prisma.rosterDay.createMany({ data: [w.ids.dev, w.ids.bala].map((employeeId) => ({ employeeId, day: new Date("2027-08-02"), work: 0, publishedAt: new Date() })) });
  await prisma.swap.create({ data: { fromId: w.ids.bala, toId: w.ids.dev, day: new Date("2027-08-02"), state: "ASKED" } });
  const menu = await rosterMenu(await as("dev"));
  assert.deepEqual([menu.has, menu.asked], [true, 1]);
});

/* ------------------------------ From the reviews ------------------------------ */

const LATER = "2027-07-20", later = ist("2027-07-20 12:00");
const dayOf = async (id: string, on: string) => (await daysOf(prisma, [id], on, on, LATER, later)).get(id)!.days[0];

home("with half a day's leave, only the other half is owed before hours count as past the shift", async () => {
  const mira = await as("mira"), leave = await ask(await as("dev"), form(w.types.casual, "2027-07-06", "2027-07-06", { toHalf: true }));
  await answer(mira, [leave], true);
  await marked(w.ids.dev, "2027-07-06 13:00", "2027-07-06 20:00"); // 6 hours after the break; 4 are owed
  assert.equal((await dayOf(w.ids.dev, "2027-07-06")).extra, 120);
});

home("hours that grow after an answer wait again, and those approved go on counting", async () => {
  const mira = await as("mira", LATER), id = w.ids.dev, on = "2027-07-07", row = (minutes: number) => ({ employeeId: id, day: on, minutes });
  await marked(id, `${on} 09:00`, `${on} 20:00`);
  await answerOvertime(mira, [row(120)], true, later);
  await prisma.dayFix.create({ data: { employeeId: id, day: new Date(on), kind: "TIMES", inAt: 540, outAt: 1260, reason: "x", state: "APPROVED", createdById: "x", answeredById: "x", answeredAt: later } });
  let x = await dayOf(id, on);
  assert.deepEqual([x.extra, x.answered, x.overtime], [180, null, 120]);
  assert.equal((await answerOvertime(mira, [row(180)], true, later)).done, 1);
  x = await dayOf(id, on);
  assert.deepEqual([x.answered, x.overtime], ["APPROVED", 180]);
});

home("an answer someone else gave meanwhile is not overwritten", async () => {
  const mira = await as("mira", LATER), hr = await admin(LATER), row = { employeeId: w.ids.dev, day: "2027-07-08", minutes: 120 };
  await marked(w.ids.dev, "2027-07-08 09:00", "2027-07-08 20:00");
  assert.equal((await answerHours(hr, [{ ...row, was: null }], false, later)).done, 1);
  assert.match((await answerHours(mira, [{ ...row, was: null }], true, later)).refused[0].why, /answered meanwhile/);
  assert.equal((await dayOf(w.ids.dev, "2027-07-08")).overtime, 0);
  assert.equal((await answerHours(mira, [{ ...row, was: "DECLINED" }], true, later)).done, 1, "seen, and answered the other way");
});

home("a week over the end of a quarter still warns about the quarter that ends", async () => {
  const { warnings } = await hoursWeek(await admin(LATER), "2027-06-28", later);
  assert.deepEqual(warnings.find((x) => x.name === "Chitra")?.why, ["144 h of overtime this quarter"]);
});

home("a day without an Out is no day of rest", async () => {
  for (const i of [12, 13, 15, 16, 17, 18]) await marked(w.ids.bala, `2027-07-${i} 09:00`, `2027-07-${i} 15:00`);
  await prisma.mark.create({ data: { employeeId: w.ids.bala, at: ist("2027-07-14 09:00"), receivedAt: ist("2027-07-14 09:00"), way: "IN", source: "APP", key: "no-out" } });
  const { warnings } = await hoursWeek(await admin(LATER), "2027-07-12", later);
  assert.deepEqual(warnings.find((x) => x.name === "Bala")?.why, ["No day of rest"]);
});

home("a swap is looked at again when it is approved: both still here, still colleagues, no holiday", async () => {
  const [mira, dev, bala] = [await as("mira"), await as("dev"), await as("bala")], on = "2027-08-10", WEEK2 = "2027-08-09", b = w.ids.bala;
  await fillWeek(mira, w.ids.mira, WEEK2);
  await saveWeek(mira, w.ids.mira, WEEK2, [await change(w.ids.dev, on, { work: 2, shiftId: late }, WEEK2)]);
  await publishWeek(mira, w.ids.mira, WEEK2);
  const id = await askSwap(dev, on, b);
  await agreeSwap(bala, id, true);
  const no = async (what: string) => assert.match((await answerSwaps(mira, [id], true)).refused[0]?.why ?? "", /no longer possible/, what);

  await prisma.employmentPeriod.updateMany({ where: { employeeId: b }, data: { lastDay: new Date("2027-08-05") } });
  await no("gone by then");
  await prisma.employmentPeriod.updateMany({ where: { employeeId: b }, data: { lastDay: null } });

  const holiday = await prisma.holiday.create({ data: { locationId: "blr", day: new Date(on), name: "Late holiday", optional: false } });
  await no("a holiday");
  await prisma.holiday.delete({ where: { id: holiday.id } });

  const under = async (managerId: string, startsOn: string) => changeValues(HR, b, (await prisma.employee.findUniqueOrThrow({ where: { id: b } })).version, { values: { MANAGER: managerId }, startsOn, reason: "x" });
  await under(w.ids.ceo, "2027-07-20");
  assert.match((await answerSwaps(await admin("2027-07-20"), [id], true)).refused[0]?.why ?? "", /no longer possible/, "another manager");
  assert.equal((await myRoster(await as("dev", "2027-07-20"))).swaps.find((x) => x.id === id)!.takes, "", "nor is a former colleague’s shift shown");
  await under(w.ids.mira, "2027-07-21");
  assert.equal((await myRoster(await as("dev", "2027-07-21"))).swaps.find((x) => x.id === id)!.takes, "Day, 09:00 to 18:00");
  assert.equal((await answerSwaps(mira, [id], true)).done, 1);
});

home("two answers at once: one swap happens, once", async () => {
  const [mira, hr, dev, bala] = [await as("mira"), await admin(), await as("dev"), await as("bala")], on = "2027-08-12", M = "2027-08-09";
  await saveWeek(mira, w.ids.mira, M, [await change(w.ids.dev, on, { work: 2, shiftId: late }, M)]);
  const id = await askSwap(dev, on, w.ids.bala);
  await agreeSwap(bala, id, true);
  const all = await Promise.all([answerSwaps(mira, [id], true), answerSwaps(hr, [id], true)]);
  assert.deepEqual(all.map((x) => x.done).sort(), [0, 1]);
  assert.deepEqual([(await cell(w.ids.dev, on, M)).shiftId, (await cell(w.ids.bala, on, M)).shiftId], [day, late]);
});

home("a rostered night over midnight is one day’s hours", async () => {
  const night = await saveShift(HR, null, { name: "Night", startsAt: 1320, endsAt: 360, breakMinutes: 60, grace: 10 }), on = "2027-07-01";
  await prisma.rosterDay.create({ data: { employeeId: w.ids.dev, day: new Date(on), work: 2, shiftId: night, publishedAt: new Date() } });
  await marked(w.ids.dev, `${on} 22:00`, "2027-07-02 07:00");
  assert.deepEqual([(await dayOf(w.ids.dev, on)).extra, (await dayOf(w.ids.dev, "2027-07-02")).marks.length], [60, 0]);
});

home("a colleague’s leave that nobody has approved doesn’t show in who can be asked", async () => {
  const dev = await as("dev"), on = "2027-08-10", offered = async () => (await myRoster(await as("dev", "2027-07-25"))).days.find((x) => x.day === on)!.with.map((p) => p.name);
  assert.ok((await offered()).includes("Bala"));
  const leave = await ask(await as("bala"), form(w.types.earned, on));
  assert.ok((await offered()).includes("Bala"));
  await refused(askSwap(dev, on, w.ids.bala), /You can’t swap that day with them/);
  await answer(await as("mira"), [leave], true);
  assert.equal((await offered()).includes("Bala"), false, "approved leave shows in the team’s calendar anyway");
});

home("each swap a roster change ends is in the log", async () => {
  const mira = await as("mira"), on = "2027-08-11", WEEK2 = "2027-08-09";
  await saveWeek(mira, w.ids.mira, WEEK2, [await change(w.ids.dev, on, { work: 2, shiftId: late }, WEEK2)]);
  const id = await askSwap(await as("dev"), on, w.ids.bala);
  await saveWeek(mira, w.ids.mira, WEEK2, [await change(w.ids.dev, on, { work: 0, shiftId: null }, WEEK2)]);
  assert.equal(await prisma.auditLog.count({ where: { action: "attendance.swap.end", entityId: id } }), 1);
});

home("a draft whose day has passed doesn’t keep a shift", async () => {
  const old = await saveShift(HR, null, { name: "Old", startsAt: 600, endsAt: 1140, breakMinutes: 60, grace: 10 });
  await prisma.rosterDay.create({ data: { employeeId: w.ids.dev, day: new Date("2027-09-06"), work: 2, shiftId: old } });
  await refused(removeShift(HR, old), /being used/);
  await removeShift({ ...HR, today: "2027-09-07" }, old);
  assert.equal(await prisma.shift.count({ where: { id: old } }), 0);
});

home("taking work off a published day gives its approved leave back; putting it back doesn’t take it again", async () => {
  const mira = await as("mira"), on = "2027-08-13", M = "2027-08-09", mine = () => left(w.ids.chitra, w.types.casual, on);
  const before = await mine();
  await answer(mira, [await ask(await as("chitra"), form(w.types.casual, on))], true);
  assert.equal(await mine(), before - 100);
  await saveWeek(mira, w.ids.mira, M, [await change(w.ids.chitra, on, { work: 0, shiftId: null }, M)]);
  assert.equal(await mine(), before);
  await saveWeek(mira, w.ids.mira, M, [await change(w.ids.chitra, on, { work: 2, shiftId: day }, M)]);
  assert.equal(await mine(), before);
});
