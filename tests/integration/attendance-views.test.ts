// time-and-exit release 14: who sees whose days, places and leave (DESIGN section 8), on a real database. Made-up people only.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mark, type MarkInput } from "../../src/lib/attendance/marks";
import { closeMonth, monthView } from "../../src/lib/attendance/sheet";
import { saveAttendance, saveSite } from "../../src/lib/attendance/setup";
import { askTimes } from "../../src/lib/attendance/fixes";
import { attendanceSheet, fixesOf, markedDays, personMonth } from "../../src/lib/attendance/views";
import { prisma } from "../../src/lib/db";
import { answer, ask } from "../../src/lib/leave/requests";
import { saveGroup } from "../../src/lib/people/groups";
import { admin, as, form, HR, hrPune, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
const ist = (s: string) => new Date(`${s.replace(" ", "T")}:00+05:30`), now = ist("2027-06-04 20:00"), TO = "2027-06-04";
const month = { from: "2027-06-01", to: TO };
let n = 0;
const press = async (who: "dev" | "chitra", way: "IN" | "OUT", at: string, place: MarkInput["place"] = null) => mark(await as(who, at.slice(0, 10)), { who: w.ids[who], way, key: `view-key-${++n}`, waitedSince: null, place }, ist(at));

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await asHome(async () => {
    w = await leaveWorld(d);
    await saveAttendance(HR, null, { groupId: await saveGroup(HR, null, { name: "Acme", rules: { LEGAL_ENTITY: ["acme"] } }), way: "PLACE", shiftId: null, startsOn: NOW, endsOn: null });
    await saveSite(HR, null, { name: "Office", lat: 12.9716, lng: 77.5946, metres: 200 });
    const [near, far] = [{ lat: 12.9716, lng: 77.5946, accuracy: 20 }, { lat: 13.05, lng: 77.6, accuracy: 20 }];
    await press("dev", "IN", "2027-06-01 09:00", near);
    await press("dev", "OUT", "2027-06-01 18:00", far);
    await press("chitra", "IN", "2027-06-02 09:00", near);
    await prisma.leaveType.update({ where: { id: w.types.casual }, data: { private: true } });
    await ask(await as("bala"), form(w.types.casual, "2027-06-03"));
    assert.equal((await answer(await as("mira"), (await prisma.leaveRequest.findMany({ select: { id: true } })).map((r) => r.id), true)).done, 1);
  });
});
after(async () => { await d?.close(); });
const home = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const names = (rows: { name: string }[]) => [...new Set(rows.map((r) => r.name))];

home("a manager sees those under them, HR those they look after, nobody sees anyone else", async () => {
  assert.deepEqual(names(await markedDays(await as("mira", TO), { ...month, team: true }, now)), ["Bala", "Chitra", "Dev"]);
  assert.deepEqual(names(await markedDays(await as("ceo", TO), { ...month, team: true }, now)), ["Bala", "Chitra", "Dev", "Mira"], "and those under them");
  assert.deepEqual(await markedDays(await as("mira", TO), month, now), [], "without looking after anyone, nothing of HR's");
  assert.deepEqual(await markedDays(await as("dev", TO), { ...month, team: true }, now), []);
  assert.deepEqual(names(await markedDays(await admin(TO), month, now)), ["Bala", "Ceo", "Chitra", "Dev", "Mira"], "Pune is in no group that marks");
  assert.deepEqual(await markedDays(await hrPune(TO), month, now), []);
  assert.deepEqual(names(await markedDays(await admin(TO), { ...month, q: "chi" }, now)), ["Chitra"]);
  assert.deepEqual(await markedDays(await admin(TO), { ...month, q: "%" }, now), [], "typed signs are only signs");
});

home("one person's month opens for HR and those above them, never for themselves", async () => {
  const see = async (v: Awaited<ReturnType<typeof as>>, id = w.ids.dev) => personMonth(v, id, "2027-06", now);
  assert.equal((await see(await admin(TO)))!.hr, true);
  assert.equal((await see(await as("mira", TO)))!.hr, false);
  assert.equal((await see(await as("ceo", TO)))!.days.length, 4, "up to today");
  for (const v of [await as("dev", TO), await as("bala", TO), await hrPune(TO)]) assert.equal(await see(v), null);
  assert.equal(await see(await as("mira", TO), w.ids.pune), null);
});

home("HR sees every place, a manager only one outside every site (D10)", async () => {
  assert.deepEqual(Object.values((await personMonth(await admin(TO), w.ids.dev, "2027-06", now))!.places).sort(), ["13.05000, 77.60000, within 20 m", "Office"]);
  assert.deepEqual(Object.values((await personMonth(await as("mira", TO), w.ids.dev, "2027-06", now))!.places), ["13.05000, 77.60000, within 20 m"]);
});

home("a manager sees that someone is away, not which private leave it is (AC-A8)", async () => {
  const leaveOf = (rows: { day: { leave: { name: string }[] } }[]) => names(rows.flatMap((r) => r.day.leave)); // a day is two halves
  const mira = await as("mira", TO), one = { from: "2027-06-03", to: "2027-06-03", q: "bala" };
  assert.deepEqual(leaveOf(await markedDays(mira, { ...one, team: true }, now)), ["Leave"]);
  assert.deepEqual(leaveOf(await markedDays(await admin(TO), one, now)), ["Casual"]);
  assert.doesNotMatch(JSON.stringify([await markedDays(mira, { ...one, team: true }, now), await personMonth(mira, w.ids.bala, "2027-06", now)]), /Casual/, "in no field of it");
});

home("corrections are told in words, the latest first", async () => {
  await askTimes(await as("chitra", TO), { day: "2027-06-02", inAt: 540, outAt: 1080 }, "Battery died", now);
  assert.deepEqual((await fixesOf(w.ids.chitra, NOW, TO)).map((x) => [x.day, x.state, x.reason, x.by]), [["2027-06-02", "WAITING", "Battery died", null]]);
});

home("the full export has a row a person and closed month, with the sheet's own totals", async () => {
  assert.deepEqual((await attendanceSheet()).rows, []);
  await prisma.dayFix.updateMany({ where: { state: "WAITING" }, data: { state: "APPROVED", answeredById: "admin", answeredAt: new Date() } });
  const hr = await admin("2027-07-02"), then = ist("2027-07-02 12:00");
  await closeMonth(hr, "acme", "2027-06", then);
  const { columns, rows } = await attendanceSheet(), m = await monthView(hr, "acme", "2027-06", then);
  assert.equal(rows.length, m.people.length);
  const at = (h: string) => columns.indexOf(h);
  for (const p of m.people) {
    const r = rows.find((x) => x[0] === p.number)!;
    assert.deepEqual(["Days", "Present", "Absent", "On leave", "Days off", "Holidays"].map((h) => r[at(h)]), [p.days, p.present / 100, p.absent / 100, p.onLeave / 100, p.off / 100, p.holiday / 100], p.name);
  }
});
