// time-and-exit release 14: who marks, marks, corrections and the month's sheet, on a real database. Made-up people only.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { daysOf } from "../../src/lib/attendance/days";
import { answerFixes, askLieu, askTimes, cancelFix, fixesFor, lieuOffered, settleDays } from "../../src/lib/attendance/fixes";
import { mark, myAttendance, purgePlaces, type MarkInput } from "../../src/lib/attendance/marks";
import { closeMonth, monthsOf, monthView, sheetBook } from "../../src/lib/attendance/sheet";
import { endAttendance, removeAttendance, removeShift, removeSite, saveAttendance, saveShift, saveSite } from "../../src/lib/attendance/setup";
import { prisma } from "../../src/lib/db";
import { answer, ask } from "../../src/lib/leave/requests";
import { deleteGroup, groupUses, saveGroup } from "../../src/lib/people/groups";
import { readGrid } from "../../src/lib/sheets";
import { movedBy, move, saveHoliday, saveRule } from "../../src/lib/time/setup";
import { timelines } from "../../src/lib/time/timeline";
import { admin, as, form, HR, hrPune, left, leaveWorld, NOW, RULE, type World } from "../helpers/leave";
import { asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
let day: string, night: string, risk: string, sales: string, acme: string, dayRule: string, placeRule: string;
const g: Record<string, string> = {};
/** A moment on the company's clock (Asia/Kolkata). */
const ist = (s: string) => new Date(`${s.replace(" ", "T")}:00+05:30`);
let n = 0;
const press = (who: string, way: "IN" | "OUT", more: Partial<MarkInput> = {}): MarkInput => ({ who, way, key: `key-0000-${++n}`, waitedSince: null, place: null, ...more });
const on = async (id: string, date: string, now = "2027-07-20 12:00") => (await daysOf(prisma, [id], date, date, now.slice(0, 10), ist(now))).get(id)!.days[0];

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await asHome(async () => {
    w = await leaveWorld(d);
    acme = await saveGroup(HR, null, { name: "Acme", rules: { LEGAL_ENTITY: ["acme"] } });
    risk = await saveGroup(HR, null, { name: "Risk", rules: { DEPARTMENT: ["risk"] } });
    sales = await saveGroup(HR, null, { name: "In sales", rules: { DEPARTMENT: ["sales"] } });
  });
});
after(async () => { await d?.close(); });
const home = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));

home("HR sets up shifts, sites and who marks; the first rule that fits decides (FR-C1, FR-C6)", async () => {
  day = await saveShift(HR, null, { name: "Day", startsAt: 540, endsAt: 1080, breakMinutes: 60, grace: 10 });
  night = await saveShift(HR, null, { name: "Night", startsAt: 1320, endsAt: 360, breakMinutes: 0, grace: 10 });
  await refused(saveShift(HR, null, { name: "day", startsAt: 540, endsAt: 1080, breakMinutes: 0, grace: 0 }), /already a shift/);
  await refused(saveShift(HR, null, { name: "Odd", startsAt: 540, endsAt: 540, breakMinutes: 0, grace: 0 }), /start and the end/);
  await refused(saveShift(HR, null, { name: "Odd", startsAt: 540, endsAt: 600, breakMinutes: 60, grace: 0 }), /break/);
  await refused(saveAttendance(HR, null, { groupId: acme, way: "APP", shiftId: day, startsOn: "2027-05-31", endsOn: null }), /today or later/);
  await refused(saveAttendance(HR, null, { groupId: "nope", way: "APP", shiftId: day, startsOn: NOW, endsOn: null }), /group from the list/);
  await refused(saveAttendance(HR, null, { groupId: acme, way: "APP", shiftId: "nope", startsOn: NOW, endsOn: null }), /shift from the list/);
  dayRule = await saveAttendance(HR, null, { groupId: acme, way: "APP", shiftId: day, startsOn: NOW, endsOn: null });
  placeRule = await saveAttendance(HR, null, { groupId: sales, way: "PLACE", shiftId: day, startsOn: NOW, endsOn: null });
  const ruleOf = async (id: string, on: string) => (await timelines(prisma, [id], NOW)).people.get(id)!.marksBy(on);
  assert.equal((await ruleOf(w.ids.chitra, NOW))!.id, dayRule, "the first in the list");
  await move(HR, "attendance", placeRule, -1);
  assert.equal((await ruleOf(w.ids.chitra, NOW))!.id, placeRule);
  assert.equal((await ruleOf(w.ids.chitra, "2027-05-31")), null, "not before it starts");
  assert.equal((await ruleOf(w.ids.dev, NOW))!.shift!.name, "Day");
  assert.equal(await ruleOf(w.ids.pune, NOW), null, "in no group that marks");
  assert.equal(await prisma.auditLog.count({ where: { entity: "attendance" } }) >= 5, true, "each change is in the audit log");
});

home("what a started rule says stays; only its end can change", async () => {
  await refused(saveAttendance(HR, dayRule, { groupId: acme, way: "FILE", shiftId: day, startsOn: NOW, endsOn: null }), /has started/);
  await refused(saveShift(HR, day, { name: "Day", startsAt: 600, endsAt: 1080, breakMinutes: 60, grace: 10 }), /being used/);
  assert.equal(await saveShift(HR, day, { name: "Office day", startsAt: 540, endsAt: 1080, breakMinutes: 60, grace: 10 }), day);
  await refused(removeShift(HR, day), /being used/);
  await refused(removeAttendance(HR, dayRule), /has started/);
  await refused(endAttendance(HR, dayRule, "2027-05-31"), /today or later/);
  const later = await saveAttendance(HR, null, { groupId: risk, way: "FILE", shiftId: night, startsOn: "2027-08-01", endsOn: null });
  await saveAttendance(HR, later, { groupId: risk, way: "FILE", shiftId: null, startsOn: "2027-08-02", endsOn: null });
  await removeAttendance(HR, later);
  assert.deepEqual(await groupUses(acme), ["an attendance rule"]);
  await refused(deleteGroup(HR, sales), /an attendance rule/);
  assert.equal(await movedBy(acme, { LEGAL_ENTITY: ["beta"] }, NOW) > 0, true, "people who would mark another way are counted");
});

home("a mark sent twice counts once (AC-C1); someone whose group doesn't mark is refused", async () => {
  const v = await as("dev"), x = press(w.ids.dev, "IN");
  const now = ist("2027-06-01 09:05");
  assert.deepEqual(await mark(v, x, now), { again: false });
  assert.deepEqual(await mark(v, x, now), { again: true });
  assert.equal(await prisma.mark.count({ where: { employeeId: w.ids.dev } }), 1);
  await refused(mark(v, press(w.ids.dev, "IN"), ist("2027-06-01 09:07")), /already marked In at 09:05/);
  await refused(mark(await as("pune"), press(w.ids.pune, "IN"), now), /don’t mark/);
  await refused(mark(v, press(w.ids.bala, "IN"), now), /someone else/);
  assert.equal(await prisma.mark.count(), 1);
  await mark(v, press(w.ids.dev, "OUT"), ist("2027-06-01 18:02"));
  const row = await on(w.ids.dev, NOW);
  assert.deepEqual([row.state, row.minutes, row.odd], ["PRESENT", 477, []]);
});

home("a mark that waited keeps both times and lands on its own day (FR-C3)", async () => {
  const v = await as("bala", "2027-06-03"), now = ist("2027-06-03 10:00");
  await mark(v, press(w.ids.bala, "IN", { waitedSince: ist("2027-06-02 09:00").toISOString() }), now);
  await mark(v, press(w.ids.bala, "OUT", { waitedSince: ist("2027-06-02 18:00").toISOString() }), now);
  const row = await on(w.ids.bala, "2027-06-02");
  assert.deepEqual([row.state, row.odd, row.marks.map((m) => m.late)], ["PRESENT", ["Sent late"], [true, true]]);
  await refused(mark(v, press(w.ids.bala, "IN", { waitedSince: ist("2027-06-03 10:20").toISOString() }), now), /clock/);
  await refused(mark(v, press(w.ids.bala, "IN", { waitedSince: ist("2027-05-20 09:00").toISOString() }), now), /too old/);
  await refused(mark(v, press(w.ids.bala, "IN", { waitedSince: "yesterday" }), now), /Reload/);
});

home("place is kept only for a group that needs it, and flagged, never refused (FR-C4, AC-C5)", async () => {
  const site = { name: "Office", lat: 12.9716, lng: 77.5946, metres: 200 }, near = { lat: 12.972, lng: 77.595, accuracy: 20 }, far = { lat: 13.05, lng: 77.6, accuracy: 20 };
  const v = await as("chitra"), at = (s: string) => ist(`2027-06-0${s}`);
  await mark(v, press(w.ids.chitra, "IN", { place: near }), at("1 09:00"));
  const office = await saveSite(HR, null, site);
  await refused(saveSite(HR, null, { ...site, name: "office" }), /already a site/);
  await refused(saveSite(HR, null, { ...site, name: "Moon", lat: 99 }), /real place/);
  await mark(v, press(w.ids.chitra, "OUT", { place: near }), at("1 18:00"));
  await mark(v, press(w.ids.chitra, "IN", { place: far }), at("2 09:00"));
  await mark(v, press(w.ids.chitra, "OUT"), at("2 18:00"));
  assert.deepEqual((await prisma.mark.findMany({ where: { employeeId: w.ids.chitra }, orderBy: { at: "asc" }, select: { place: true } })).map((m) => m.place), ["KEPT", "SITE", "OUTSIDE", "MISSING"]);
  assert.deepEqual([(await on(w.ids.chitra, NOW)).odd, (await on(w.ids.chitra, "2027-06-02")).odd], [[], ["Outside every site", "Place not sent"]]);
  await refused(mark(v, press(w.ids.chitra, "IN", { place: { lat: 200, lng: 0, accuracy: 1 } }), at("3 09:00")), /Reload/);
  await mark(await as("dev", "2027-06-02"), press(w.ids.dev, "IN", { place: near }), at("2 09:00"));
  assert.equal(await prisma.markPlace.count({ where: { mark: { employeeId: w.ids.dev } } }), 0, "sent for a group that doesn't need it: dropped");
  assert.equal(await prisma.markPlace.count(), 3);
  await prisma.markPlace.updateMany({ where: { mark: { place: "OUTSIDE" } }, data: { createdAt: new Date(Date.now() - 91 * 86_400_000) } });
  assert.equal((await purgePlaces()).count, 1, "gone after 90 days");
  assert.deepEqual((await on(w.ids.chitra, "2027-06-02")).odd[0], "Outside every site", "what was found stays");
  await removeSite(HR, office);
  assert.equal(await prisma.mark.count({ where: { place: "SITE" } }), 1);
});

home("the page shows today, the week, and what is missing (FR-C2)", async () => {
  const me = (await myAttendance(await as("dev", "2027-06-03"), ist("2027-06-03 09:30")))!;
  assert.deepEqual([me.next, me.place, me.today.state, me.week[0].day, me.missing.map((m) => [m.day, m.state])], ["IN", false, "OPEN", "2027-06-03", [["2027-06-02", "INCOMPLETE"]]]);
  assert.equal((await myAttendance(await as("chitra", "2027-06-03"), ist("2027-06-03 09:30")))!.place, true);
  assert.equal(await myAttendance(await as("pune", "2027-06-03"), ist("2027-06-03 09:30")), null);
});

home("someone asks to correct a day, their manager answers, and the first marks stay (FR-C9, BR-1)", async () => {
  const dev = await as("dev", "2027-06-04"), now = ist("2027-06-04 12:00"), times = { day: "2027-06-02", inAt: 540, outAt: 1080 };
  await refused(askTimes(dev, times, "", now), /Say/);
  await refused(askTimes(dev, { ...times, day: "2027-06-04", outAt: 1200 }, "x", now), /not over|future/);
  await refused(askTimes(dev, { ...times, day: "2027-01-04" }, "x", now), /too long ago/);
  await refused(askTimes(await as("pune", "2027-06-04"), times, "x", now), /don’t mark/);
  const id = await askTimes(dev, times, "Forgot to mark Out", now);
  await refused(askTimes(dev, times, "again", now), /already waits/);
  assert.equal((await on(w.ids.dev, "2027-06-02")).asked!.id, id);
  assert.equal((await on(w.ids.dev, "2027-06-02")).state, "INCOMPLETE", "until someone says yes");
  assert.deepEqual((await fixesFor(dev)).length, 0);
  assert.deepEqual((await answerFixes(dev, [id], true)).refused.map((r) => r.why), ["That request was not found. Reload the page."], "never one's own");
  assert.equal((await answerFixes(await as("bala", "2027-06-04"), [id], true)).done, 0);
  const mira = await as("mira", "2027-06-04");
  const [row] = await fixesFor(mira, false, now);
  assert.deepEqual([row.name, row.day, row.kind, row.reason, row.was], ["Dev", "2027-06-02", "TIMES", "Forgot to mark Out", "In 09:00, and no Out"]);
  assert.equal((await answerFixes(mira, [id], true)).done, 1);
  const fixed = await on(w.ids.dev, "2027-06-02");
  assert.deepEqual([fixed.state, fixed.why, fixed.marks.length], ["PRESENT", "Corrected: in 09:00, out 18:00", 1]);
  assert.deepEqual((await answerFixes(mira, [id], false, "no")).refused.map((r) => r.why), ["This was already approved."]);
  const second = await askTimes(dev, { ...times, inAt: 600 }, "It was ten", now);
  await cancelFix(dev, second);
  assert.equal((await on(w.ids.dev, "2027-06-02")).state, "PRESENT");
  const third = await askTimes(dev, { ...times, inAt: 600 }, "It was ten", now);
  await refused(answerFixes(mira, [third], false, ""), /Say why/);
  assert.equal((await answerFixes(mira, [third], false, "It wasn’t")).done, 1);
});

home("a day worked on a holiday gives a day back, once, that lapses (FR-C11)", async () => {
  const day = "2027-06-11"; // Founders' day
  const dev = await as("dev", "2027-06-12"), now = ist("2027-06-12 12:00");
  await mark(await as("dev", day), press(w.ids.dev, "IN"), ist(`${day} 09:00`));
  await mark(await as("dev", day), press(w.ids.dev, "OUT"), ist(`${day} 18:00`));
  assert.deepEqual([(await on(w.ids.dev, day)).state, (await on(w.ids.dev, day)).odd], ["HOLIDAY", ["Worked on a holiday"]]);
  assert.deepEqual(await lieuOffered(dev), []);
  await refused(askLieu(dev, { day, amount: 100, typeId: w.types.lieu }, "Stock count", now), /policy/);
  await saveRule(HR, w.policy, w.types.lieu, NOW, { ...RULE, give: "HAND", days: 0, lapseDays: 60, forWorking: true });
  assert.deepEqual(await lieuOffered(dev), [{ id: w.types.lieu, name: "Day in lieu" }]);
  await refused(askLieu(dev, { day: "2027-06-02", amount: 100, typeId: w.types.lieu }, "x", now), /working day/);
  await refused(askLieu(dev, { day: "2027-06-05", amount: 100, typeId: w.types.lieu }, "x", now), /no marks/i);
  await refused(askLieu(dev, { day, amount: 70, typeId: w.types.lieu }, "x", now), /whole day or half/);
  const id = await askLieu(dev, { day, amount: 100, typeId: w.types.lieu }, "Stock count", now);
  const mira = await as("mira", "2027-06-12");
  assert.equal((await answerFixes(mira, [id], true)).done, 1);
  assert.equal(await left(w.ids.dev, w.types.lieu, "2027-06-12"), 100);
  const [e] = await prisma.leaveEntry.findMany({ where: { employeeId: w.ids.dev, typeId: w.types.lieu } });
  assert.deepEqual([e.kind, e.lapsesOn!.toISOString().slice(0, 10)], ["GIVEN", "2027-08-11"]);
  await refused(askLieu(dev, { day, amount: 100, typeId: w.types.lieu }, "again", now), /already/);
});

home("HR settles days for people they look after, never their own, with a reason", async () => {
  const hr = await admin("2027-06-20"), now = ist("2027-06-20 12:00");
  const rows = [{ employeeId: w.ids.bala, day: "2027-06-04" }, { employeeId: w.ids.bala, day: "2027-06-07" }];
  await refused(settleDays(hr, rows, { amount: 100 }, " ", now), /Say why/);
  await refused(settleDays(await hrPune("2027-06-20"), rows, { amount: 100 }, "x", now), /not found/);
  await refused(settleDays({ ...hr, selves: [w.ids.bala] }, rows, { amount: 100 }, "x", now), /own/);
  assert.equal(await settleDays(hr, rows, { amount: 100 }, "System was down", now), 2);
  assert.deepEqual([(await on(w.ids.bala, "2027-06-04")).state, (await on(w.ids.bala, "2027-06-04")).why], ["PRESENT", "Counted as present by HR"]);
  await settleDays(hr, [rows[0]], { inAt: 540, outAt: 780 }, "Left at lunch", now);
  assert.equal((await on(w.ids.bala, "2027-06-04")).state, "HALF", "the latest one counts");
});

home("a month closes in order, only when nothing is unclear, and its totals are its days (FR-C12, AC-C4)", async () => {
  const hr = await admin("2027-07-02"), now = ist("2027-07-02 12:00");
  await refused(closeMonth(hr, "acme", "2027-07", now), /not over/);
  await refused(closeMonth(await hrPune("2027-07-02"), "acme", "2027-06", now), /not found/);
  await mark(await as("bala", "2027-06-30"), press(w.ids.bala, "IN"), ist("2027-06-30 09:00"));
  let m = await monthView(hr, "acme", "2027-06", now);
  assert.deepEqual([m.problems.map((p) => [p.name, p.day, p.why]), m.closed, m.canClose], [[["Bala", "2027-06-30", "In 09:00, and no Out"]], false, false]);
  await refused(closeMonth(hr, "acme", "2027-06", now), /1 day/);
  await settleDays(hr, [{ employeeId: w.ids.bala, day: "2027-06-30" }], { amount: 50 }, "Left early", now);
  await ask(await as("dev", "2027-06-20"), form(w.types.casual, "2027-06-28"));
  assert.equal((await answer(await as("mira", "2027-06-20"), (await prisma.leaveRequest.findMany({ select: { id: true } })).map((r) => r.id), true)).done, 1);
  m = await monthView(hr, "acme", "2027-06", now);
  assert.equal(m.canClose, true);
  await closeMonth(hr, "acme", "2027-06", now);
  await refused(closeMonth(hr, "acme", "2027-06", now), /already closed/);
  m = await monthView(hr, "acme", "2027-06", now);
  assert.equal(m.closed, true);
  const rows = await prisma.sheetDay.findMany({ where: { sheet: { entityId: "acme" } } });
  assert.equal(rows.length, 5 * 30, "five people, every day");
  for (const p of m.people) {
    const mine = rows.filter((r) => r.employeeId === p.id), sum = (k: "present" | "absent" | "onLeave" | "off" | "holiday") => mine.reduce((a, r) => a + r[k], 0);
    assert.deepEqual([p.present, p.absent, p.onLeave, p.off, p.holiday], [sum("present"), sum("absent"), sum("onLeave"), sum("off"), sum("holiday")], p.name);
    assert.equal(p.present + p.absent + p.onLeave + p.off + p.holiday, 3000, p.name);
  }
  assert.deepEqual(m.people.find((p) => p.id === w.ids.dev)!.leave, { [w.types.casual]: 100 });
  assert.equal(m.people.some((p) => p.name === "Pune"), false, "another legal entity");
  assert.deepEqual((await monthsOf(hr, "acme", now)).map((x) => [x.month, x.state]).slice(0, 2), [["2027-07", "running"], ["2027-06", "closed"]]);
});

home("a closed month never changes: later corrections come in the next sheet, once (FR-C13, AC-C3)", async () => {
  const hr = await admin("2027-08-03"), now = ist("2027-08-03 12:00");
  const june = JSON.stringify(await prisma.sheetDay.findMany({ orderBy: [{ employeeId: "asc" }, { day: "asc" }] }));
  await ask(hr, form(w.types.casual, "2027-06-09", "2027-06-09", { note: "late" }), w.ids.dev); // a day of leave, recorded late
  await saveHoliday(HR, null, { locationId: "blr", day: "2027-06-15", name: "Added late", optional: false });
  const late = await person("Late", {}, "2027-06-28"); // joined in a month that is closed
  let m = await monthView(hr, "acme", "2027-07", now);
  const has = (id: string, day: string) => m.corrections.find((c) => c.employeeId === id && c.day === day);
  assert.deepEqual([has(w.ids.dev, "2027-06-09")!.was!.state, has(w.ids.dev, "2027-06-09")!.state], ["ABSENT", "LEAVE"]);
  assert.equal(has(w.ids.dev, "2027-06-15")!.state, "HOLIDAY");
  assert.deepEqual([has(late, "2027-06-28")!.was, m.corrections.filter((c) => c.employeeId === late).length], [null, 3]);
  // July: nobody pressed; settle what is unclear, then close.
  assert.deepEqual(m.problems, []);
  await closeMonth(hr, "acme", "2027-07", now);
  assert.equal(JSON.stringify(await prisma.sheetDay.findMany({ where: { sheet: { month: new Date("2027-06-01") } }, orderBy: [{ employeeId: "asc" }, { day: "asc" }] })), june, "June is as it was");
  m = await monthView(hr, "acme", "2027-07", now);
  assert.equal(m.corrections.length > 3, true);
  const later = ist("2027-09-02 12:00"), sept = await admin("2027-09-02");
  assert.deepEqual((await monthView(sept, "acme", "2027-08", later)).corrections, [], "said once");
});

home("the sheet downloads with a row a person and every day behind it", async () => {
  const hr = await admin("2027-08-03");
  const sheets = await readGrid(await sheetBook(hr, "acme", "2027-07", ist("2027-08-03 12:00")), "s.xlsx", { maxRows: 5000 });
  assert.deepEqual(sheets.map((s) => s.name), ["July 2027", "Corrections", "Days"]);
  const [head, first] = sheets[0].rows;
  assert.deepEqual(head.cells.slice(0, 5), ["Employee number", "Name", "Days in the sheet", "Present", "Absent"]);
  assert.equal(Number(first.cells[2]), 31);
  assert.equal(sheets[2].rows.length, 1 + 31 * 6);
  await refused(sheetBook(await hrPune("2027-08-03"), "acme", "2027-07", ist("2027-08-03 12:00")), /not found/);
});

home("night shifts over a month end count on the day they started, and wait for the morning before closing", async () => {
  const beta = await saveGroup(HR, null, { name: "Beta nights", rules: { LEGAL_ENTITY: ["beta"] } });
  await saveAttendance({ ...HR, today: "2027-07-30" }, null, { groupId: beta, way: "APP", shiftId: night, startsOn: "2027-07-30", endsOn: null });
  await mark(await as("pune", "2027-07-31"), press(w.ids.pune, "IN"), ist("2027-07-30 21:55"));
  await mark(await as("pune", "2027-07-31"), press(w.ids.pune, "OUT"), ist("2027-07-31 06:05"));
  await mark(await as("pune", "2027-07-31"), press(w.ids.pune, "IN"), ist("2027-07-31 21:55"));
  await mark(await as("pune", "2027-08-01"), press(w.ids.pune, "OUT"), ist("2027-08-01 06:05"));
  const row = await on(w.ids.pune, "2027-07-31", "2027-08-03 12:00");
  assert.deepEqual([row.state, row.minutes, row.odd], ["OFF", 490, ["Worked on a day off"]]); // a Saturday
  assert.equal((await on(w.ids.pune, "2027-07-30", "2027-08-03 12:00")).state, "PRESENT");
  const hr = await hrPune("2027-08-03");
  assert.equal((await monthView(hr, "beta", "2027-07", ist("2027-08-03 12:00"))).canClose, true, "HR for this entity may close it");
});

/* ------------------------------ From the review of release 14 ------------------------------ */

home("a change to a group or the order of the rules can't rewrite days that have passed", async () => {
  const later = { ...HR, today: "2027-08-03" };
  await refused(saveGroup(later, sales, { name: "In sales", rules: { DEPARTMENT: ["sales", "risk"] } }), /marks attendance/);
  assert.equal(await saveGroup(later, sales, { name: "Sales people", rules: { DEPARTMENT: ["sales"] } }), sales, "a name is only a name");
  await refused(move(later, "attendance", dayRule, -1), /order stays/);
  const fresh = await saveAttendance(later, null, { groupId: risk, way: "APP", shiftId: null, startsOn: "2027-08-03", endsOn: null });
  await move(later, "attendance", fresh, -1);
  assert.equal((await prisma.attendanceRule.findMany({ orderBy: { position: "asc" }, select: { id: true } })).findIndex((r) => r.id === fresh), 2, "one that starts today can still be placed");
  await saveGroup(later, risk, { name: "Risk", rules: { DEPARTMENT: ["risk", "sales"] } });
});

home("of two people closing different first months at once, one is told; a month with nobody can still be closed", async () => {
  const hr = await admin("2027-09-02"), now = ist("2027-09-02 12:00");
  await prisma.employmentPeriod.updateMany({ where: { employeeId: w.ids.pune }, data: { lastDay: new Date("2027-07-31") } });
  assert.equal((await monthView(hr, "beta", "2027-08", now)).not, "Nobody worked in this legal entity then.", "not as the first");
  const both = await Promise.allSettled(["2027-07", "2027-06"].map((m) => closeMonth(hr, "beta", m, now)));
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  if (both[1].status === "fulfilled") await closeMonth(hr, "beta", "2027-07", now);
  const m = await monthView(hr, "beta", "2027-08", now);
  assert.deepEqual([m.canClose, m.not, m.people], [true, null, []]);
  await closeMonth(hr, "beta", "2027-08", now);
  assert.equal((await readGrid(await sheetBook(hr, "beta", "2027-08", now), "s.xlsx", { maxRows: 10 })).length > 0, true);
});

home("a day no sheet will ever compare again can't be settled; settling answers what waited for it", async () => {
  const hr = await admin("2027-08-03"), now = ist("2027-08-03 12:00");
  await refused(settleDays(hr, [{ employeeId: w.ids.bala, day: "2027-05-20" }], { amount: 0 }, "x", now), /payroll/);
  const id = await askTimes(await as("dev", "2027-08-03"), { day: "2027-08-02", inAt: 540, outAt: 1080 }, "Forgot", now);
  await settleDays(hr, [{ employeeId: w.ids.dev, day: "2027-08-02" }], { amount: 50 }, "Left at lunch", now);
  const f = await prisma.dayFix.findUniqueOrThrow({ where: { id } });
  assert.deepEqual([f.state, f.answeredById, f.answer], ["DECLINED", hr.userId, "HR settled this day: Left at lunch"]);
  assert.equal((await answerFixes(await as("mira", "2027-08-03"), [id], true)).done, 0);
  assert.equal((await on(w.ids.dev, "2027-08-02", "2027-08-03 12:00")).state, "HALF");
});

home("marks can't be made up by the thousand, ahead of time, or under a device's name", async () => {
  const v = await as("chitra", "2027-08-05"), now = ist("2027-08-05 09:00"), waited = (m: number) => new Date(+now + m * 60_000).toISOString();
  await refused(mark(v, press(w.ids.chitra, "IN", { key: "file:2027-08-05T09:00:00" }), now), /Reload/);
  await mark(v, press(w.ids.chitra, "IN", { key: "ahead-0001", waitedSince: waited(4) }), now);
  assert.deepEqual((await prisma.mark.findFirstOrThrow({ where: { key: "ahead-0001" } })).at, now, "a phone a little ahead gets the server's time");
  await refused(mark(v, press(w.ids.chitra, "IN"), new Date(+now - 2000)), /already marked In/);
  await mark(v, press(w.ids.chitra, "OUT", { key: "place-0001", waitedSince: waited(-120), place: { lat: 1, lng: 1, accuracy: 5 } }), now);
  assert.deepEqual((await prisma.markPlace.findFirstOrThrow({ where: { mark: { key: "place-0001" } } })).createdAt, new Date(waited(-120)), "90 days from when it was pressed");
  for (let i = 0; i < 38; i++) await mark(v, press(w.ids.chitra, i % 2 ? "OUT" : "IN", { waitedSince: waited(-i - 1) }), now);
  await refused(mark(v, press(w.ids.chitra, "IN", { waitedSince: waited(-60) }), now), /too many times/);
  await mark(v, press(w.ids.chitra, "IN", { waitedSince: waited(-3 * 1440) }), now);
});
