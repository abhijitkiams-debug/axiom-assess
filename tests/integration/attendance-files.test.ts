// time-and-exit release 14: marks from a device's file (FR-C5), on a real database. Made-up people only.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { daysOf } from "../../src/lib/attendance/days";
import { cancelFile, confirmFile, deviceView, listFiles, matchFile, previewFile, startFile } from "../../src/lib/attendance/device";
import { saveAttendance, saveShift } from "../../src/lib/attendance/setup";
import { prisma } from "../../src/lib/db";
import { saveGroup } from "../../src/lib/people/groups";
import { listImports, loadImport } from "../../src/lib/people/import";
import { readGrid } from "../../src/lib/sheets";
import { admin, HR, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
const no: Record<string, string> = {};
const now = new Date("2027-06-05T12:00:00+05:30"), TODAY = "2027-06-05", ME = { id: "admin", today: TODAY };
const csv = (rows: string[][]) => Buffer.from(rows.map((r) => r.join(",")).join("\n"));
const on = async (id: string, day: string) => (await daysOf(prisma, [id], day, day, TODAY, now)).get(id)!.days[0];
/** Upload, match as suggested, and look. */
const upload = async (rows: string[][], order: "dmy" | "mdy" = "dmy") => {
  const id = await startFile(ME, csv(rows), "device.csv"), view = (await deviceView(id))!;
  await matchFile(ME, id, { columns: view.columns, order });
  return { id, p: await previewFile(await admin(TODAY), id, now) };
};

before(async () => {
  if (!hasTestDb) return;
  process.env.SETTINGS_KEY = "test-only-settings-key-0123456789abcdef";
  d = await peopleDb();
  await asHome(async () => {
    w = await leaveWorld(d);
    for (const p of await prisma.employee.findMany({ select: { name: true, number: true } })) no[p.name] = p.number;
    const day = await saveShift(HR, null, { name: "Day", startsAt: 540, endsAt: 1080, breakMinutes: 60, grace: 10 });
    const night = await saveShift(HR, null, { name: "Night", startsAt: 1320, endsAt: 360, breakMinutes: 0, grace: 10 });
    const group = (name: string, rules: Record<string, string[]>) => saveGroup(HR, null, { name, rules });
    await saveAttendance(HR, null, { groupId: await group("Pressing", { DEPARTMENT: ["sales"] }), way: "APP", shiftId: day, startsOn: NOW, endsOn: null });
    await saveAttendance(HR, null, { groupId: await group("Acme all", { LEGAL_ENTITY: ["acme"] }), way: "FILE", shiftId: day, startsOn: NOW, endsOn: null });
    await saveAttendance(HR, null, { groupId: await group("Beta all", { LEGAL_ENTITY: ["beta"] }), way: "FILE", shiftId: night, startsOn: NOW, endsOn: null });
  });
});
after(async () => { await d?.close(); });
const home = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));

home("a file with a time and In or Out in each row; the same file twice adds nothing", async () => {
  const rows = [["Emp Code", "Name", "Punch Time", "Direction", "Bank account"],
    [no.Dev, "Dev", "02/06/2027 09:05", "IN", "1"], [no.Dev, "Dev", "02/06/2027 18:02:30", "Check-Out", "1"],
    [no.Bala.toLowerCase(), "Bala", "02/06/2027 9:20 PM", "", "1"], ["E-999", "Nobody", "02/06/2027 09:00", "IN", "1"], ["E-999", "Nobody", "03/06/2027 09:00", "IN", "1"],
    [no.Chitra, "Chitra", "02/06/2027 09:00", "IN", "1"], [no.Dev, "Dev", "31/05/2027 09:00", "IN", "1"], [no.Dev, "Dev", "nine", "IN", "1"], [no.Dev, "Dev", "02/07/2027 09:00", "IN", "1"]];
  const id = await startFile(ME, csv(rows), "device.csv");
  const v = (await deviceView(id))!;
  assert.deepEqual(v.columns, ["number", "", "at", "way", ""]);
  assert.deepEqual(v.samples[4], [], "a bank column is never shown");
  await refused(matchFile(ME, id, { columns: ["", "", "at", "", ""], order: "dmy" }), /employee number/);
  await refused(matchFile(ME, id, { columns: ["number", "", "", "way", ""], order: "dmy" }), /date and the time/);
  await refused(matchFile(ME, id, { columns: ["number", "", "at", "way", "time"], order: "dmy" }), /pay, bank/);
  await matchFile(ME, id, { columns: v.columns, order: "mdy" }); // 31/05 can only be day first
  const p = await previewFile(await admin(TODAY), id, now);
  assert.deepEqual([p.add, p.known, p.people.map((x) => x.name), p.from, p.to, p.unsaid], [3, 0, ["Bala", "Dev"], "2027-06-02", "2027-06-02", 1]);
  assert.deepEqual(p.left.map((l) => [l.number, l.rows, l.why]).sort(), [
    ["E-999", 2, "No employee has this number."], [no.Chitra, 1, "Doesn’t mark with a device on that day."], [no.Dev, 1, "Doesn’t mark with a device on that day."],
    [no.Dev, 1, "The date or time can’t be read."], [no.Dev, 1, "This is in the future."],
  ].sort());
  await refused(confirmFile(await admin(TODAY), ME, id, "stale", now), /changed since/);
  await confirmFile(await admin(TODAY), ME, id, p.digest, now);
  const dev = await on(w.ids.dev, "2027-06-02");
  assert.deepEqual([dev.state, dev.why, dev.odd, dev.marks.map((m) => m.source)], ["PRESENT", "In 09:05, out 18:02", [], ["FILE", "FILE"]]);
  assert.equal((await on(w.ids.bala, "2027-06-02")).state, "INCOMPLETE");
  const batch = await prisma.importBatch.findUniqueOrThrow({ where: { id } });
  assert.deepEqual([batch.status, batch.file], ["DONE", null], "the file is gone");
  const again = await upload(rows);
  assert.deepEqual([again.p.add, again.p.known], [0, 3]);
  await refused(confirmFile(await admin(TODAY), ME, again.id, again.p.digest, now), /nothing new/);
  await cancelFile(ME, again.id);
  assert.equal(await prisma.mark.count(), 3);
  assert.deepEqual((await listFiles()).map((f) => f.status), ["DONE"]);
});

home("a file with the date apart, and an In and an Out column; a night ends on the next day", async () => {
  const { id, p } = await upload([["Employee ID", "Date", "In Time", "Out Time"], [no.Dev, "2027-06-03", "09:00", "18:00"], [no.Pune, "2027-06-02", "21:58", "06:04"], [no.Dev, "2027-06-04", "", "--"]]);
  assert.deepEqual([p.add, p.unsaid, p.left], [4, 0, []]);
  await confirmFile(await admin(TODAY), ME, id, p.digest, now);
  assert.deepEqual([(await on(w.ids.dev, "2027-06-03")).why, (await on(w.ids.pune, "2027-06-02")).why], ["In 09:00, out 18:00", "In 21:58, out 06:04 the next day"]);
});

home("times without In or Out: the first and the last of the day count", async () => {
  const { id, p } = await upload([["User ID", "Date", "Time"], [no.Mira, "3/6/2027", "9:00"], [no.Mira, "3/6/2027", "13:00"], [no.Mira, "3/6/2027", "18:10"]]);
  assert.deepEqual([p.add, p.unsaid], [3, 3]);
  await confirmFile(await admin(TODAY), ME, id, p.digest, now);
  assert.equal((await on(w.ids.mira, "2027-06-03")).why, "In 09:00, out 18:10");
});

home("one's own rows are for someone else to bring in", async () => {
  const { id } = await upload([["Employee ID", "Date", "Time"], [no.Dev, "2027-06-04", "09:00"]]);
  const p = await previewFile({ ...(await admin(TODAY)), selves: [w.ids.dev] }, id, now);
  assert.deepEqual([p.add, p.left[0].why], [0, "This is you. Someone else has to bring in your marks."]);
});

home("an Excel file keeps its times, and the employee importer leaves these files alone", async () => {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Log");
  ws.addRow(["Employee ID", "Date", "In Time", "Out Time", "Punch"]);
  ws.addRow([no.Bala, new Date("2027-06-04T00:00:00Z"), new Date("1899-12-30T09:10:00Z"), new Date("1899-12-30T18:00:00Z"), new Date("2027-06-04T09:10:07Z")]);
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  assert.deepEqual((await readGrid(buf, "x.xlsx", { maxRows: 10 }))[0].rows[1].cells, [no.Bala, "2027-06-04", "09:10:00", "18:00:00", "2027-06-04 09:10:07"]);
  const id = await startFile(ME, buf, "device.xlsx");
  await matchFile(ME, id, { columns: ["number", "date", "in", "out", ""], order: "dmy" });
  const p = await previewFile(await admin(TODAY), id, now);
  assert.equal(p.add, 2);
  assert.equal(await loadImport(id), null);
  assert.deepEqual(await listImports(), []);
  await confirmFile(await admin(TODAY), ME, id, p.digest, now);
  assert.equal((await on(w.ids.bala, "2027-06-04")).why, "In 09:10, out 18:00");
});

home("a device's zeros are no marks, and one punch in both columns is one mark, never a day", async () => {
  const { id, p } = await upload([["Employee ID", "Date", "In Time", "Out Time"], [no.Mira, "2027-06-04", "00:00", "00:00"], [no.Mira, "2027-06-02", "09:00", "00:00:00"], [no.Bala, "2027-06-03", "09:00", "09:00"]]);
  assert.deepEqual([p.add, p.unsaid, p.left], [2, 1, []]);
  await confirmFile(await admin(TODAY), ME, id, p.digest, now);
  assert.deepEqual([(await on(w.ids.mira, "2027-06-04")).state, (await on(w.ids.mira, "2027-06-02")).why, (await on(w.ids.bala, "2027-06-03")).why], ["ABSENT", "In 09:00, and no Out", "Only one mark, at 09:00"]);
  assert.equal((await on(w.ids.bala, "2027-06-04")).marks.length, 2, "nothing strayed into the next day");
});
