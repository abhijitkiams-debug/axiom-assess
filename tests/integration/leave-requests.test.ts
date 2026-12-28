// time-and-exit tasks 7 and 8: asking, answering, cancelling and recounting (FR-A7 to FR-A12, FR-A17, AC-A4, AC-A6, BR-1, BR-3, BR-4).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { answer, answerCancel, ask, cancelLeave, needMore, plan, recount, teamAway, waitingFor } from "../../src/lib/leave/requests";
import { changeValues } from "../../src/lib/people/changes";
import { removeHoliday, saveHoliday, saveRule } from "../../src/lib/time/setup";
import { admin, as, form, HR, hrPune, leaveWorld, left, NOW, RULE, saturdays, type World } from "../helpers/leave";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
before(async () => { if (hasTestDb) { d = await peopleDb(); w = await asHome(() => leaveWorld(d)); } });
after(async () => d?.close());
/** Asked today, in the story's time and not the clock's. */
const askedNow = () => prisma.leaveRequest.updateMany({ data: { createdAt: new Date(`${NOW}T04:00:00Z`) } });
const state = async (id: string) => (await prisma.leaveRequest.findUniqueOrThrow({ where: { id } })).state;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));

t("before asking: the days it uses, the free ones by name, and what is left after", async () => {
  const p = await plan(await as("dev"), form(w.types.casual, "2027-06-10", "2027-06-14"));
  assert.deepEqual([p.days, p.after, p.free.map((f) => [f.day, f.holiday])], [2, 600, [["2027-06-11", "Founders’ day"], ["2027-06-12", undefined], ["2027-06-13", undefined]]]);
  assert.equal(p.problem, null);
  await saturdays();
  assert.equal((await plan(await as("chitra"), form(w.types.casual, "2027-06-10", "2027-06-14"))).days, 2.5, "Saturday morning is work for her");
});

let id: string;
t("asked twice with one form is one request; the days are held at once; the same day can't be asked for again (AC-A6, BR-3)", async () => {
  const x = form(w.types.casual, "2027-06-10", "2027-06-14"), v = await as("dev");
  const [a, b] = await Promise.all([ask(v, x), ask(v, x)]);
  assert.equal(a, b);
  id = a;
  assert.equal(await left(w.ids.dev, w.types.casual, "2027-06-30"), 600);
  await refused(ask(v, form(w.types.sick, "2027-06-14")), /already have leave/);
  const half = await ask(v, form(w.types.casual, "2027-06-15", "2027-06-15", { toHalf: true }));
  await ask(v, form(w.types.sick, "2027-06-15", "2027-06-15", { fromHalf: true }));
  assert.equal(await left(w.ids.dev, w.types.casual, "2027-06-30"), 550, "two halves of one day may be two leaves");
  assert.equal(await cancelLeave(v, half), "cancelled");
  assert.equal(await left(w.ids.dev, w.types.casual, "2027-06-30"), 600);
});

t("a policy's own limits are said in words", async () => {
  const v = await as("dev"), no = (x: ReturnType<typeof form>, why: RegExp) => refused(ask(v, x), why);
  await no(form(w.types.casual, "2027-07-05", "2027-07-08"), /at most 3 days/);
  await no(form(w.types.earned, "2027-06-02"), /2 days before/);
  await no(form(w.types.maternity, "2027-07-05"), /Ask HR/);
  await no(form(w.types.casual, "2027-06-12", "2027-06-13"), /already free/);
  await no(form(w.types.casual, "2027-07-08", "2027-07-05"), /ends before/);
  await no(form(w.types.casual, "2027-02-30"), /real date/);
  await no(form("nothing", "2027-07-05"), /Choose/);
  await no(form(w.types.lieu, "2027-07-05"), /don’t have enough/);
});

t("not enough: the rest may be unpaid (FR-A9), and the balance never goes below zero (BR-4)", async () => {
  const v = await as("bala"), long = form(w.types.earned, "2027-06-14", "2027-06-28");
  assert.equal((await plan(v, long)).short, 2);
  await refused(ask(v, long), /don’t have enough/);
  const r = await ask(v, { ...long, restUnpaid: true });
  assert.equal(await left(w.ids.bala, w.types.earned, "2027-06-30"), 0);
  assert.equal(await prisma.leaveDay.count({ where: { requestId: r, typeId: w.types.unpaid } }), 4);
  await cancelLeave(v, r);
  assert.equal(await left(w.ids.bala, w.types.earned, "2027-06-30"), 900);
});

t("two requests at the same moment can't both spend the last day", async () => {
  const v = await as("bala"), r = await Promise.allSettled(["2027-08-02", "2027-08-09", "2027-08-16", "2027-08-23"].map((day) => ask(v, form(w.types.casual, day, day.replace(/\d\d$/, (x) => String(Number(x) + 2).padStart(2, "0"))))));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 2, "8 days are two times three");
  assert.equal(await left(w.ids.bala, w.types.casual, "2027-08-31"), 200);
});

t("who may answer: anyone above and HR in scope, never the person, a colleague or HR elsewhere (AC-A4, BR-1)", async () => {
  for (const who of [await as("dev"), await as("bala"), await as("pune"), await hrPune()]) {
    assert.deepEqual((await answer(who, [id], true)).done, 0);
    assert.equal(await state(id), "WAITING");
  }
  await refused(answer(await as("mira"), [id], false, " "), /why/);
  await askedNow();
  assert.deepEqual((await waitingFor(await as("mira"))).map((r) => r.id).includes(id), true);
  assert.deepEqual((await waitingFor(await as("ceo"))).map((r) => r.id).includes(id), false, "the direct manager is here, so it isn't the next one's yet");
  const [a, b] = await Promise.all([answer(await as("mira"), [id], true), answer(await admin(), [id], false, "Too busy")]);
  assert.equal(a.done + b.done, 1, "one answer");
  assert.match([...a.refused, ...b.refused][0].why, /already/);
  if ((await state(id)) === "DECLINED") { id = await ask(await as("dev"), form(w.types.casual, "2027-06-10", "2027-06-14")); await answer(await as("mira"), [id], true); }
});

t("a manager sees the note and what is left, and who else is away; several are answered at once", async () => {
  const a = await ask(await as("bala"), form(w.types.casual, "2027-06-14", "2027-06-14", { note: "Bank" })), b = await ask(await as("chitra"), form(w.types.casual, "2027-06-14"));
  const row = (await waitingFor(await as("mira"))).find((r) => r.id === a)!;
  assert.deepEqual([row.name, row.type, row.note, row.days], ["Bala", "Casual", "Bank", 1]);
  assert.deepEqual(row.away.map((x) => x.name), ["Dev"], "only approved leave counts as away");
  assert.deepEqual(await answer(await as("mira"), [a, b, "nothing"], true).then((r) => [r.done, r.refused.length]), [2, 1]);
});

t("no manager, a manager who is away, or three days without an answer: the next one and HR see it", async () => {
  const m = await ask(await as("mira"), form(w.types.casual, NOW));
  await askedNow();
  assert.ok((await waitingFor(await as("ceo"))).some((r) => r.id === m));
  await answer(await as("ceo"), [m], true);
  const r = await ask(await as("dev"), form(w.types.casual, "2027-07-01"));
  await askedNow();
  assert.ok((await waitingFor(await as("ceo"))).some((x) => x.id === r), "Mira is away today");
  assert.ok(!(await waitingFor(await as("ceo", "2027-06-02"))).some((x) => x.id === r), "she is back tomorrow");
  await prisma.leaveRequest.update({ where: { id: r }, data: { createdAt: new Date("2027-05-29T04:00:00Z") } });
  assert.ok((await waitingFor(await as("ceo", "2027-06-02"))).some((x) => x.id === r), "it has waited three days");
  const top = await ask(await as("ceo"), form(w.types.casual, "2027-07-01"));
  assert.ok((await waitingFor(await admin())).some((x) => x.id === top), "nobody above: HR");
  await answer(await as("mira"), [r], false, "Release week");
  assert.equal(await left(w.ids.dev, w.types.casual, "2027-07-31"), 600);
});

t("cancelling: free before it starts; after that the approver agrees, and only the days from then on go back (FR-A11)", async () => {
  const v = await as("dev", "2027-06-14");
  await refused(cancelLeave(await as("bala"), id), /not found/);
  assert.equal(await cancelLeave(v, id, "2027-06-14"), "asked");
  assert.equal(await left(w.ids.dev, w.types.casual, "2027-06-30"), 600, "nothing goes back yet");
  assert.ok((await waitingFor(await as("mira", "2027-06-14"))).some((r) => r.id === id && r.cancelFrom === "2027-06-14"));
  await refused(answerCancel(v, id, true), /not found/);
  await answerCancel(await as("mira", "2027-06-14"), id, true);
  assert.equal(await left(w.ids.dev, w.types.casual, "2027-06-30"), 700);
  const r = await prisma.leaveRequest.findUniqueOrThrow({ where: { id }, include: { days: true } });
  assert.deepEqual([r.state, r.toDay.toISOString().slice(0, 10), r.days.length, r.cancelFrom], ["APPROVED", "2027-06-13", 2, null]);
});

t("HR records leave for someone, private leave gives its own days, and going below zero needs a reason (FR-A12, D6)", async () => {
  const boss = await admin();
  const m = await ask(boss, form(w.types.maternity, "2027-09-01", "2028-02-29"), w.ids.chitra);
  assert.equal(await state(m), "APPROVED");
  assert.equal(await prisma.leaveDay.count({ where: { requestId: m } }), 364, "26 weeks, every day of them");
  assert.equal(await left(w.ids.chitra, w.types.maternity, "2028-02-29"), 0);
  await refused(ask(boss, form(w.types.lieu, "2027-07-06"), w.ids.dev), /reason/);
  await ask(boss, form(w.types.lieu, "2027-07-06", "2027-07-06", { note: "Agreed by phone" }), w.ids.dev);
  assert.equal(await left(w.ids.dev, w.types.lieu, "2027-07-06"), -100);
  await refused(ask(await hrPune(), form(w.types.casual, "2027-07-07"), w.ids.dev), /not found/i);
  await refused(ask({ ...boss, selves: [w.ids.dev] }, form(w.types.casual, "2027-07-07"), w.ids.dev), /your own/);
  await cancelLeave(boss, m);
  assert.equal(await left(w.ids.chitra, w.types.maternity, "2028-02-29"), 0, "what was given for it goes too");
});

t("a new holiday gives the day back, says so, and past leave stays; one that goes away takes nothing (FR-A17)", async () => {
  const v = await as("dev"), r = await ask(v, form(w.types.casual, "2027-07-12", "2027-07-13"));
  await answer(await as("mira"), [r], true);
  const before = await left(w.ids.dev, w.types.casual, "2027-07-31");
  const h = await saveHoliday(HR, null, { locationId: "blr", day: "2027-07-13", name: "Rath Yatra", optional: false });
  assert.deepEqual((await recount("2027-07-12")).changed, [r]);
  assert.deepEqual((await recount("2027-07-12")).changed, [], "once");
  assert.equal(await left(w.ids.dev, w.types.casual, "2027-07-31"), before + 100);
  assert.ok((await prisma.leaveRequest.findUniqueOrThrow({ where: { id: r } })).recountedAt);
  await removeHoliday(HR, h);
  assert.deepEqual((await recount("2027-07-12")).changed, []);
  assert.deepEqual((await needMore(await admin("2027-07-12"))).map((x) => [x.id, x.days]), [[r, 1]], "HR gets a list");
  assert.equal(await left(w.ids.dev, w.types.casual, "2027-07-31"), before + 100);
  await saveHoliday(HR, null, { locationId: "blr", day: "2027-07-12", name: "Late news", optional: false });
  assert.deepEqual((await recount("2027-07-14")).changed, [], "it is over");
});

t("moving to a place with another holiday recounts what is ahead", async () => {
  const r = await ask(await as("dev"), form(w.types.earned, "2027-10-04", "2027-10-05"));
  await saveHoliday(HR, null, { locationId: "pune", day: "2027-10-05", name: "Pune day", optional: false });
  const { version } = await prisma.employee.findUniqueOrThrow({ where: { id: w.ids.dev } });
  await changeValues(HR, w.ids.dev, version, { values: { LOCATION: "pune" }, startsOn: "2027-10-01", reason: "Move" });
  assert.ok((await recount(NOW)).changed.includes(r));
  assert.equal(await prisma.leaveDay.count({ where: { requestId: r } }), 2);
});

t("a request keeps the rule it was made under", async () => {
  const r = await ask(await as("bala"), form(w.types.casual, "2027-12-01"));
  await saveRule(HR, w.policy, w.types.casual, "2027-07-01", { ...RULE, days: 100, mostAtOnce: 1 });
  await answer(await as("mira"), [r], true);
  assert.equal(await state(r), "APPROVED");
});

t("the team calendar says Away and never which kind (AC-A4, D5)", async () => {
  const boss = await admin();
  await ask(boss, form(w.types.maternity, "2027-11-01", "2027-11-05"), w.ids.chitra);
  const { rows } = await teamAway(await as("bala"), "2027-11", "colleagues", 1);
  assert.deepEqual(rows.map((r) => r.name), ["Bala", "Chitra", "Dev", "Mira"]);
  assert.equal(rows.find((r) => r.name === "Chitra")!.days[0].is, "away");
  assert.doesNotMatch(JSON.stringify(rows), new RegExp(["Maternity", ...Object.values(w.types)].join("|")));
  const mira = await as("mira"), all = await teamAway(mira, "2027-11", "reports", 1), second = await teamAway(mira, "2027-11", "reports", 2, 2);
  assert.deepEqual([all.total, all.rows.map((r) => r.name)], [3, ["Bala", "Chitra", "Dev"]]);
  assert.deepEqual([second.total, second.rows.map((r) => r.name)], [3, ["Dev"]], "a page at a time");
  assert.deepEqual(await teamAway(await as("bala"), "2027-11", "reports", 1), { total: 0, rows: [] });
});

t("asked on is the company's own day (BR-5)", async () => {
  const id = await ask(await as("bala"), form(w.types.unpaid, "2027-11-02"));
  await prisma.leaveRequest.update({ where: { id }, data: { createdAt: new Date("2027-05-31T20:30:00Z") } });
  assert.equal((await waitingFor(await admin(), true)).find((x) => x.id === id)!.askedOn, NOW, "02:00 in India");
  await cancelLeave(await as("bala"), id);
});

t("nobody can ask or record more than two years ahead, which would also make every later sum slow", async () => {
  const v = await as("bala");
  for (const p of [await plan(v, form(w.types.casual, "2199-01-04")), await plan(await admin(), form(w.types.casual, "2030-01-02"), w.ids.bala)]) assert.match(p.problem!, /too far ahead/);
  await refused(ask(v, form(w.types.unpaid, "2199-01-04")), /too far ahead/);
});

t("of private leave a manager doesn't learn that a document is missing or that part is unpaid (D6)", async () => {
  const id = await ask(await admin(), form(w.types.maternity, "2028-02-01", "2028-02-04"), w.ids.dev);
  await prisma.leaveRule.updateMany({ where: { typeId: w.types.maternity }, data: { documentAfter: 1 } });
  await prisma.leaveRequest.update({ where: { id }, data: { cancelFrom: new Date("2028-02-03") } });
  await prisma.leaveDay.updateMany({ where: { requestId: id, day: new Date("2028-02-04") }, data: { typeId: w.types.unpaid } });
  const seen = async (v: Awaited<ReturnType<typeof as>>, all = false) => { const r = (await waitingFor(v, all)).find((x) => x.id === id)!; return [r.type, r.needsDocument, r.unpaid]; };
  assert.deepEqual(await seen(await admin(), true), ["Maternity", true, 1]);
  assert.deepEqual(await seen(await as("mira")), ["Away", false, 0]);
});

t("every decision is in the log with who, whose and what (BR-12)", async () => {
  const actions = new Set((await prisma.auditLog.findMany({ where: { entity: "leave-request" }, select: { action: true } })).map((a) => a.action));
  for (const a of ["ask", "record", "approve", "decline", "cancel", "cancel.ask", "cancel.approve", "recount"]) assert.ok(actions.has(`leave.${a}`), a);
});
