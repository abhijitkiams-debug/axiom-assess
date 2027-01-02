// employee-profile FR-14: a line each of leave, attendance and policies, as the person's own pages say it.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { saveAttendance, saveShift } from "../../src/lib/attendance/setup";
import { mark } from "../../src/lib/attendance/marks";
import { glanceOf } from "../../src/lib/people/glance";
import { saveGroup } from "../../src/lib/people/groups";
import { as, HR, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
before(async () => { if (!hasTestDb) return; d = await peopleDb(); await asHome(async () => { w = await leaveWorld(d); }); });
after(async () => { await d?.close(); });
const ist = (s: string) => new Date(`${s}:00+05:30`);

test("leave left, this month's days, and nothing where nothing is kept or asked", opts, () => asHome(async () => {
  const before = await glanceOf(w.ids.dev, NOW, { time: true, policies: true });
  assert.match(before.leave!, /^Casual \d/);
  assert.deepEqual([before.attendance, before.policies], [null, 0], "nobody marks here yet, and there is no policy");
  assert.deepEqual(await glanceOf(w.ids.dev, NOW, { time: false, policies: false }), { leave: null, attendance: null, policies: null });

  const shift = await saveShift(HR, null, { name: "Day", startsAt: 540, endsAt: 1080, breakMinutes: 60, grace: 10 }), group = await saveGroup(HR, null, { name: "Acme", rules: { LEGAL_ENTITY: ["acme"] } });
  await saveAttendance(HR, null, { groupId: group, way: "APP", shiftId: shift, startsOn: NOW, endsOn: null });
  const press = async (way: "IN" | "OUT", at: string) => mark(await as("dev", at.slice(0, 10)), { who: w.ids.dev, way, key: `key-${at.replace(/\W/g, "")}-${way}`, waitedSince: null, place: null }, ist(at));
  await press("IN", "2027-06-01T09:00"); await press("OUT", "2027-06-01T18:00");
  await press("IN", "2027-06-02T09:00");
  const at = await glanceOf(w.ids.dev, "2027-06-04", { time: true, policies: false }, ist("2027-06-04T12:00"));
  assert.equal(at.attendance, "1 present, 1 absent, 1 incomplete", "today isn't over, so it counts for nothing");
}));
