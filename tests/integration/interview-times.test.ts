// hiring-plan tasks 13 to 15 (FR-B2 to FR-B9, BR-2, BR-3, AC-4, AC-5): the plan holds a time, both say yes, and every way out ends somewhere.
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { claimBooking, releaseClaim } from "../../src/lib/interview-claim";
import { setInterview } from "../../src/lib/interviews-server";
import { hoursOf, saveHours } from "../../src/lib/interview-times/hours";
import { answer, arrange, missed, propose, timesFor, type Answered, type By } from "../../src/lib/interview-times/times";
import { fingerprint } from "../../src/lib/openings/applicants";
import { withdraw } from "../../src/lib/openings/apply";
import { turnDown } from "../../src/lib/openings/deciding";
import { runPlans } from "../../src/lib/plan/run";
import { ACTOR, asHome, peopleDb, person as employee, refused } from "../helpers/people";
import { job as plainJob, person, planBasics } from "../helpers/plan";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const D = (n: number) => `2030-01-${String(n).padStart(2, "0")}`;
const on = (n: number, time: string) => new Date(`${D(n)}T${time}:00+05:30`);
const NOW = on(7, "11:00"); // a Monday. Tuesday the 8th is the next working day.
const PEOPLE = ["neha", "omar", "asha"];

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await planBasics(d.query);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('omar', 'Omar Ali', 'INTERVIEWER', 'x'), ('asha', 'Asha Rao', 'INTERVIEWER', 'x'), ('viewer', 'V', 'VIEWER', 'x')`);
  await d.query(`UPDATE "Company" SET slug = 'acme' WHERE id = 'home'`);
});
after(async () => { await d?.close(); });
beforeEach(async () => {
  if (!hasTestDb) return;
  await d.query(`TRUNCATE "InterviewBooking", "InterviewHours", "LeaveRequest" CASCADE`);
  await d.query(`UPDATE "Drive" SET status = 'CLOSED'`); // the jobs of earlier tests
  await d.query(`UPDATE "User" SET active = true WHERE id IN ('neha', 'omar', 'asha')`);
});

/** They take interviews on Tuesdays and Thursdays, 2 to 5, unless told otherwise. */
const takes = (id: string, x: { hours?: object[]; most?: number; link?: string } = {}) =>
  saveHours(id, { hours: x.hours ?? [{ day: 2, from: "14:00", to: "17:00" }, { day: 4, from: "14:00", to: "17:00" }], most: x.most ?? 4, link: x.link ?? `https://meet.example.test/${id}` });
async function job(who: string[] = ["neha"], x: Parameters<typeof plainJob>[0] = {}) {
  const k = await plainJob(x);
  await prisma.driveRound.update({ where: { id: `${k}r2` }, data: { interviewerIds: who, minutes: 45 } });
  return k;
}
/** Someone who has passed the test and is in the interview round. */
async function inTalk(k: string) {
  const id = await person(k, 120);
  await prisma.roundDecision.create({ data: { roundId: `${k}r1`, userId: id, decision: "SHORTLISTED", decidedById: "plan" } });
  return id;
}
const hold = (k: string, id: string, now = NOW) => propose(`${k}r2`, id, now);
const row = (k: string, id: string) => prisma.interviewBooking.findUnique({ where: { roundId_studentId: { roundId: `${k}r2`, studentId: id } } });
const says = async (k: string, id: string) => { const b = await row(k, id); return b && [b.status, b.why, b.interviewerId, new Date(+b.startsAt + 330 * 60_000).toISOString().slice(8, 16)].filter((x) => x !== null).join(" "); };
const T = (t: Date) => t.toISOString();
/** What a page knows of the time it shows. */
const page = (b: { startsAt: Date; askedAt: Date | null }) => ({ startsAt: T(b.startsAt), asked: b.askedAt?.toISOString() ?? "" });
const yes = async (who: By, k: string, id: string, now = NOW): Promise<Answered> => { const b = (await row(k, id))!; return answer(who, b.id, { say: "yes", ...page(b) }, now); };
const other = async (who: By, k: string, id: string, to: Date, now = NOW): Promise<Answered> => { const b = (await row(k, id))!; return answer(who, b.id, { say: "other", ...page(b), to: T(to) }, now); };
const NEHA: By = { interviewer: "neha" };
/** A job with one person in its interview round, whose time is held with the first of these on Tuesday at 2. */
async function asked(who = ["neha"], x: Parameters<typeof takes>[1] = {}) {
  for (const id of who) await takes(id, x);
  const k = await job(who), id = await inTalk(k);
  assert.equal(await hold(k, id), "held");
  return { k, id, me: { candidate: id } as By };
}
async function away(name: string, day: number, part: 1 | 2) {
  const e = await prisma.employee.findFirstOrThrow({ where: { userId: name } });
  await prisma.leaveType.upsert({ where: { id: "annual" }, create: { id: "annual", name: "Annual" }, update: {} });
  await prisma.leaveRequest.create({ data: { employeeId: e.id, typeId: "annual", fromDay: new Date(D(day)), toDay: new Date(D(day)), state: "APPROVED", answeredById: "admin", answeredAt: new Date(), createdById: "admin", days: { create: { employeeId: e.id, typeId: "annual", day: new Date(D(day)), part } } } });
}
const byHand = (k: string, id: string, x: object = {}) => setInterview("admin", { roundId: `${k}r2`, studentId: id, interviewerId: "neha", date: D(8), time: "14:00", minutes: 45, link: "", ...x });

test("hours: saved, read back, and refused with a reason", opts, () => asHome(async () => {
  await takes("neha");
  assert.deepEqual(await hoursOf("neha"), { hours: [{ day: 2, from: 840, to: 1020 }, { day: 4, from: 840, to: 1020 }], most: 4, link: "https://meet.example.test/neha" });
  assert.equal(await hoursOf("omar"), null);
  await refused(takes("neha", { most: 0 }), /1 to 12/);
  assert.equal((await hoursOf("neha"))!.most, 4);
}));

test("a time is held, both say yes to it, and then it is booked with the interviewer's own link", opts, () => asHome(async () => {
  const { k, id, me } = await asked();
  assert.equal(await says(k, id), "HELD neha 08T14:00");
  assert.equal(await hold(k, id), "nobody", "they have a time already");
  assert.deepEqual(await yes(me, k, id), { state: "waiting" });
  assert.equal((await row(k, id))!.status, "HELD", "one yes books nothing (AC-5)");
  assert.deepEqual(await yes(me, k, id), { state: "waiting" }, "said twice");
  assert.deepEqual(await yes(NEHA, k, id), { state: "booked" });
  const b = (await row(k, id))!;
  assert.deepEqual([b.status, b.meetUrl, b.changes, b.eventId], ["BOOKED", "https://meet.example.test/neha", 0, null]);
  assert.deepEqual(await yes(me, k, id), { state: "booked" });
  const log = await prisma.auditLog.findMany({ where: { action: { startsWith: "interview." }, entityId: k }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  assert.deepEqual(log.map((l) => [l.action, l.actorId]), [["interview.hold", "plan"], ["interview.yes", id], ["interview.yes", "neha"], ["interview.book", "neha"]]);
}));

test("both say yes in the same second: booked once", opts, () => asHome(async () => {
  for (let i = 0; i < 5; i++) {
    const { k, id, me } = await asked();
    const r: Answered[] = await Promise.all([yes(me, k, id), yes(NEHA, k, id)]);
    assert.deepEqual(r.map((x) => ("state" in x ? x.state : "?")).sort(), ["booked", "waiting"]);
    assert.equal(await prisma.auditLog.count({ where: { action: "interview.book", entityId: k } }), 1);
    await d.query(`UPDATE "InterviewBooking" SET status = 'CANCELLED'`);
  }
}));

test("a yes names its time: from an old page it is refused and the new time shown", opts, () => asHome(async () => {
  const { k, id, me } = await asked(), old = (await row(k, id))!;
  assert.deepEqual(await other(NEHA, k, id, on(10, "15:30")), { state: "waiting" });
  assert.deepEqual(await answer(me, old.id, { say: "yes", ...page(old) }, NOW), { changed: on(10, "15:30") });
  const b = (await row(k, id))!;
  assert.deepEqual([b.status, b.studentYesAt, b.changes, +b.interviewerYesAt!], ["HELD", null, 1, +NOW], "their pick is their yes");
  assert.deepEqual(await yes(me, k, id), { state: "booked" });
}));

test("only the two of them can answer", opts, () => asHome(async () => {
  const { k, id } = await asked(["neha"]), k2 = await job(), stranger = await inTalk(k2), b = (await row(k, id))!;
  for (const who of [{ interviewer: "omar" }, { interviewer: id }, { candidate: stranger }, { candidate: "neha" }, { candidate: id, openingId: `${k2}o` }] as By[]) {
    await refused(answer(who, b.id, { say: "yes", ...page(b) }, NOW), /not found/);
    await refused(timesFor(who, b.id, NOW), /not found/);
  }
  await refused(answer({ candidate: id }, "nope", { say: "yes", startsAt: "x", asked: "" }, NOW), /not found/);
  assert.deepEqual(await yes({ candidate: id, openingId: `${k}o` }, k, id), { state: "waiting" });
}));

test("another time: up to six, each free for both; one that isn't is refused", opts, () => asHome(async () => {
  const { k, id, me } = await asked(), b = (await row(k, id))!;
  assert.deepEqual(await timesFor(me, b.id, NOW), [on(8, "14:45"), on(8, "15:30"), on(10, "14:00"), on(10, "14:45"), on(15, "14:00"), on(15, "14:45")]);
  for (const to of [T(on(9, "14:00")), T(on(8, "14:00")), T(on(8, "14:50")), T(new Date(+on(8, "14:45") + 1)), "x", ""]) await refused(answer(me, b.id, { say: "other", ...page(b), to }, NOW), /no longer free/);
  await prisma.interviewBooking.create({ data: { roundId: `${await job()}r2`, studentId: id, interviewerId: "omar", startsAt: on(10, "14:00"), minutes: 60, createdById: "admin" } });
  assert.deepEqual((await timesFor(me, b.id, NOW)).slice(2, 4), [on(10, "15:00"), on(10, "15:45")], "not while they are in another interview");
  await refused(other(NEHA, k, id, on(10, "14:30")), /no longer free/);
}));

test("three changes; after the third it goes to HR", opts, () => asHome(async () => {
  const { k, id, me } = await asked();
  await other(me, k, id, on(8, "14:45"));
  await other(NEHA, k, id, on(8, "15:30"));
  await other(me, k, id, on(10, "14:00"));
  assert.equal((await row(k, id))!.changes, 3);
  assert.deepEqual(await timesFor(NEHA, (await row(k, id))!.id, NOW), []);
  await refused(other(NEHA, k, id, on(10, "14:45")), /three times/);
  assert.equal(await says(k, id), "HELD neha 10T14:00", "it can still be agreed");
  const b = (await row(k, id))!;
  assert.deepEqual(await answer(me, b.id, { say: "none", ...page(b) }, NOW), { state: "hr" });
  assert.equal(await says(k, id), "CANCELLED CHANGES neha 10T14:00");
  await arrange(NOW);
  assert.equal(await says(k, id), "CANCELLED CHANGES neha 10T14:00", "the plan leaves it to HR");
}));

test("none of these suits the interviewer: the next one is asked", opts, () => asHome(async () => {
  const { k, id } = await asked(["neha", "omar"]), b = (await row(k, id))!;
  assert.deepEqual(await answer(NEHA, b.id, { say: "none", ...page(b) }, NOW), { state: "next" });
  await arrange(NOW);
  assert.equal(await says(k, id), "HELD omar 08T14:00");
}));

test("a booked interview moves until 4 hours before, to the minute; the old time is given up at once", opts, () => asHome(async () => {
  const { k, id, me } = await asked();
  await yes(me, k, id); await yes(NEHA, k, id);
  const last = on(8, "10:00");
  await refused(other(me, k, id, on(10, "14:00"), new Date(+last + 60_000)), /4 hours/);
  assert.equal((await row(k, id))!.status, "BOOKED");
  assert.deepEqual(await other(me, k, id, on(10, "14:00"), last), { state: "waiting" });
  const b = (await row(k, id))!;
  assert.deepEqual([b.status, +b.startsAt, b.interviewerYesAt, b.meetUrl], ["HELD", +on(10, "14:00"), null, null]);
  const next = await inTalk(k);
  await hold(k, next);
  assert.equal(await says(k, next), "HELD neha 08T14:00", "someone else can have the old time");
}));

test("an interview HR set by hand is not theirs to move", opts, () => asHome(async () => {
  await takes("neha");
  const k = await job(), id = await inTalk(k);
  await byHand(k, id);
  await refused(other({ candidate: id }, k, id, on(10, "14:00")), /HR set/);
  assert.deepEqual(await timesFor({ candidate: id }, (await row(k, id))!.id, NOW), []);
}));

test("the last free time wanted by two at once: one gets it, the other the next, or nobody", opts, () => asHome(async () => {
  await takes("neha", { hours: [{ day: 2, from: "14:00", to: "14:45" }] });
  const k = await job(), k2 = await job(), [a, b] = [await inTalk(k), await inTalk(k2)];
  assert.deepEqual(await Promise.all([hold(k, a), hold(k2, b)]), ["held", "held"]);
  assert.deepEqual([await says(k, a), await says(k2, b)].sort(), ["HELD neha 08T14:00", "HELD neha 15T14:00"]);
  const c = await inTalk(k);
  assert.equal(await hold(k, c), "nobody", "two Tuesdays in ten working days");
}));

test("two choose the same other time in the same second: one gets it", opts, () => asHome(async () => {
  await takes("neha");
  const k = await job(), k2 = await job(), [a, b] = [await inTalk(k), await inTalk(k2)];
  await hold(k, a); await hold(k2, b);
  const r = await Promise.allSettled([other({ candidate: a }, k, a, on(10, "15:30")), other({ candidate: b }, k2, b, on(10, "15:30"))]);
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
}));

test("their most a day holds for the plan, also at once", opts, () => asHome(async () => {
  await takes("neha", { most: 1 });
  const ks = [await job(), await job(), await job()], ids = [await inTalk(ks[0]), await inTalk(ks[1]), await inTalk(ks[2])];
  await Promise.all(ks.map((k, i) => hold(k, ids[i])));
  assert.deepEqual((await Promise.all(ks.map((k, i) => says(k, ids[i])))).sort(), ["HELD neha 08T14:00", "HELD neha 10T14:00", "HELD neha 15T14:00"]);
}));

test("nobody interviews someone they referred, and only those who interview are asked", opts, () => asHome(async () => {
  for (const id of [...PEOPLE, "viewer"]) await takes(id);
  const e = await employee("Neha"), k = await job(["neha", "viewer", "omar"]), id = await inTalk(k);
  await prisma.employee.update({ where: { id: e }, data: { userId: "neha" } });
  await prisma.application.update({ where: { id: `${id}a` }, data: { referredById: e } });
  await hold(k, id);
  assert.equal(await says(k, id), "HELD omar 08T14:00");
}));

test("approved leave and a last day are kept free; leave after the time was held proposes another, and a booked one goes to HR", opts, () => asHome(async () => {
  await takes("neha");
  const k = await job(), a = await inTalk(k);
  await away("neha", 8, 1);
  await hold(k, a);
  assert.equal(await says(k, a), "HELD neha 08T14:00", "away in the morning only");
  await away("neha", 8, 2);
  await arrange(NOW);
  assert.equal(await says(k, a), "HELD neha 10T14:00");
  await yes({ candidate: a }, k, a); await yes(NEHA, k, a);
  await away("neha", 10, 2);
  await arrange(NOW);
  assert.equal(await says(k, a), "CANCELLED GONE neha 10T14:00");
  const k2 = await job(), b = await inTalk(k2);
  await prisma.employmentPeriod.updateMany({ where: { employee: { userId: "neha" } }, data: { lastDay: new Date(D(12)) } });
  assert.equal(await hold(k2, b), "nobody", "the 15th is after their last day");
  await prisma.employmentPeriod.updateMany({ where: { employee: { userId: "neha" } }, data: { lastDay: null } });
}));

test("an interviewer who is switched off: held goes to the next, booked to HR, and one HR set by hand stays", opts, () => asHome(async () => {
  await takes("neha");
  await takes("omar", { hours: [{ day: 4, from: "14:00", to: "17:00" }] });
  const k = await job(["neha", "omar"]), [a, b, c] = [await inTalk(k), await inTalk(k), await inTalk(k)];
  await hold(k, a); await hold(k, b);
  await yes({ candidate: b }, k, b); await yes(NEHA, k, b);
  await byHand(k, c, { time: "18:00" });
  await prisma.user.update({ where: { id: "neha" }, data: { active: false } });
  await arrange(NOW);
  assert.deepEqual([await says(k, a), await says(k, b), await says(k, c)], ["HELD omar 10T14:00", "CANCELLED GONE neha 08T14:45", "BOOKED neha 08T18:00"]);
}));

test("an interviewer silent for one working day: the next one is asked, and with none left it waits for HR", opts, () => asHome(async () => {
  const { k, id, me } = await asked(["neha", "omar"], { hours: [{ day: 5, from: "14:00", to: "17:00" }] });
  assert.equal(await says(k, id), "HELD neha 11T14:00");
  await yes(me, k, id);
  await arrange(on(8, "23:00"));
  assert.equal(await says(k, id), "HELD neha 11T14:00", "they have until the end of the next working day");
  await arrange(on(9, "00:01"));
  assert.equal(await says(k, id), "HELD omar 11T14:00");
  assert.deepEqual((await row(k, id))!.tried, ["neha"]);
  await yes(me, k, id, on(9, "09:00"));
  await arrange(on(10, "23:59"));
  assert.equal(await says(k, id), "HELD omar 11T14:00", "asked on the 9th: until the end of the 10th");
  await arrange(on(11, "00:01"));
  assert.equal(await says(k, id), "CANCELLED AGAIN omar 11T14:00");
  assert.equal(await hold(k, id, on(11, "00:01")), "nobody");
}));

test("a candidate silent for two working days, over a weekend: the time is given back and HR told", opts, () => asHome(async () => {
  const friday = on(11, "17:00"), k = await job(), id = await inTalk(k);
  await takes("neha", { hours: [{ day: 4, from: "14:00", to: "17:00" }] });
  await hold(k, id, friday);
  await yes(NEHA, k, id, friday);
  await arrange(on(15, "23:59"));
  assert.equal(await says(k, id), "HELD neha 17T14:00", "Monday and Tuesday are theirs");
  await arrange(on(16, "00:01"));
  assert.equal(await says(k, id), "CANCELLED SILENT neha 17T14:00");
}));

const DAILY = { hours: [1, 2, 3, 4, 5].map((day) => ({ day, from: "14:00", to: "17:00" })) };
test("silence is noticed though the time comes first: whoever takes interviews every day is asked for the next one, and is passed over a day after the first", opts, () => asHome(async () => {
  const { k, id, me } = await asked(["neha", "omar"], DAILY);
  await yes(me, k, id);
  await arrange(on(8, "14:00"));
  assert.equal(await says(k, id), "HELD neha 09T14:00");
  await yes(me, k, id, on(8, "15:00"));
  await arrange(on(8, "23:59"));
  assert.equal(await says(k, id), "HELD neha 09T14:00");
  await arrange(on(9, "00:01"));
  assert.equal(await says(k, id), "HELD omar 10T14:00");
  assert.deepEqual((await row(k, id))!.tried, ["neha"]);
}));

test("so is a candidate's: HR is told after two working days, not after three times that came and went", opts, () => asHome(async () => {
  const { k, id } = await asked(["neha"], DAILY);
  await yes(NEHA, k, id);
  await arrange(on(8, "14:00"));
  await yes(NEHA, k, id, on(8, "15:00"));
  await arrange(on(9, "14:00"));
  await yes(NEHA, k, id, on(9, "15:00"));
  await arrange(on(9, "23:59"));
  assert.equal(await says(k, id), "HELD neha 10T14:00");
  await arrange(on(10, "00:01"));
  assert.equal(await says(k, id), "CANCELLED SILENT neha 10T14:00");
}));

test("someone who was not being asked for a while starts afresh", opts, () => asHome(async () => {
  const { k, id } = await asked(["neha"], DAILY);
  await prisma.drive.update({ where: { id: k }, data: { movesPausedAt: new Date() } });
  await arrange(on(8, "14:00"));
  assert.equal(await says(k, id), "CANCELLED AGAIN neha 08T14:00");
  await prisma.drive.update({ where: { id: k }, data: { movesPausedAt: null } });
  await arrange(on(16, "10:00"));
  await arrange(on(16, "10:01"));
  assert.equal(await says(k, id), "HELD neha 17T14:00");
}));

test("an old page doesn't say yes to somebody else at the same time", opts, () => asHome(async () => {
  const { k, id, me } = await asked(["neha", "omar"]), old = (await row(k, id))!;
  await answer(NEHA, old.id, { say: "none", ...page(old) }, NOW);
  await arrange(new Date(+NOW + 60_000));
  assert.equal(await says(k, id), "HELD omar 08T14:00");
  assert.deepEqual(await answer(me, old.id, { say: "yes", ...page(old) }, NOW), { changed: on(8, "14:00") });
  assert.equal((await row(k, id))!.studentYesAt, null);
}));

test("a referral that came to light after the time was held: neither yes books it, and someone else is asked (BR-2)", opts, () => asHome(async () => {
  for (const first of ["interviewer", "candidate"]) {
    const { k, id, me } = await asked(["neha", "omar"]);
    const neha = await prisma.employee.findFirstOrThrow({ where: { userId: "neha" } });
    await prisma.application.update({ where: { id: `${id}a` }, data: { referredById: neha.id } });
    assert.deepEqual(await yes(first === "interviewer" ? NEHA : me, k, id), first === "interviewer" ? { state: "next" } : { changed: null });
    await arrange(NOW);
    assert.equal(await says(k, id), "HELD omar 08T14:00");
    await d.query(`UPDATE "InterviewBooking" SET status = 'CANCELLED'`);
  }
}));

test("interviews already done count towards the fewest that week", opts, () => asHome(async () => {
  await prisma.interviewBooking.create({ data: { roundId: `${await job()}r2`, studentId: await inTalk(await job()), interviewerId: "neha", startsAt: on(7, "09:00"), minutes: 30, status: "DONE", createdById: "admin" } });
  const { k, id } = await asked(["omar", "neha"]);
  assert.equal(await says(k, id), "HELD omar 08T14:00");
}));

test("a booking that fails at Google puts the held time back as it was, answers and all", opts, () => asHome(async () => {
  const { k, id, me } = await asked(), key = { roundId: `${k}r2`, studentId: id };
  await yes(me, k, id);
  const was = await row(k, id), slot = { interviewerId: "omar", startsAt: on(9, "10:00"), minutes: 30, createdById: "admin" };
  const claim = await claimBooking(prisma, key, slot);
  assert.ok(!("error" in claim));
  const mid = (await row(k, id))!;
  assert.deepEqual([mid.status, mid.interviewerId, mid.askedAt, mid.studentYesAt, mid.changes, mid.tried, mid.why], ["BOOKED", "omar", null, null, null, [], null]);
  await releaseClaim(prisma, claim);
  assert.deepEqual(await row(k, id), was);
  // Someone else got the held time meanwhile: the plan proposes another.
  const two = await claimBooking(prisma, key, slot);
  assert.ok(!("error" in two));
  await prisma.interviewBooking.create({ data: { roundId: `${await job()}r2`, studentId: await inTalk(await job()), interviewerId: "neha", startsAt: on(8, "14:00"), minutes: 45, createdById: "admin" } });
  await releaseClaim(prisma, two);
  assert.deepEqual([(await row(k, id))!.status, (await row(k, id))!.why], ["CANCELLED", "AGAIN"]);
}));

test("the time comes before both answered: proposed again, and it counts as a change", opts, () => asHome(async () => {
  const { k, id } = await asked();
  await yes(NEHA, k, id);
  await arrange(on(8, "14:00"));
  assert.equal(await says(k, id), "HELD neha 10T14:00");
  assert.equal((await row(k, id))!.changes, 1);
  await prisma.interviewBooking.updateMany({ where: { studentId: id }, data: { changes: 3, startsAt: on(8, "15:00") } });
  await arrange(on(8, "15:00"));
  assert.equal(await says(k, id), "CANCELLED CHANGES neha 08T15:00");
}));

test("withdrawn, turned down or decided: the time is given back and nobody can say yes to it", opts, () => asHome(async () => {
  await takes("neha");
  const k = await job(), [a, b, c, e] = [await inTalk(k), await inTalk(k), await inTalk(k), await inTalk(k)];
  for (const id of [a, b, c, e]) await hold(k, id);
  await yes({ candidate: b }, k, b); await yes(NEHA, k, b);
  await prisma.application.update({ where: { id: `${a}a` }, data: { statusHash: fingerprint("code-a") } });
  assert.equal(await withdraw("acme", "code-a"), true);
  await turnDown(ACTOR, `${k}o`, [`${b}a`], "SKILLS");
  await prisma.roundDecision.create({ data: { roundId: `${k}r2`, userId: c, decision: "PASS", decidedById: "admin" } });
  assert.deepEqual(await yes(NEHA, k, c), { changed: null });
  await arrange(NOW);
  for (const id of [a, b, c]) assert.match((await says(k, id))!, /^CANCELLED AGAIN/);
  assert.match((await says(k, e))!, /^HELD/, "nobody else's");
}));

test("paused: nobody new is asked, and whoever was asked can still answer", opts, () => asHome(async () => {
  const { k, id, me } = await asked(), late = await inTalk(k);
  await prisma.drive.update({ where: { id: k }, data: { movesPausedAt: new Date() } });
  await arrange(NOW);
  assert.equal(await row(k, late), null);
  await yes(me, k, id);
  assert.deepEqual(await yes(NEHA, k, id), { state: "booked" });
  await prisma.drive.update({ where: { id: k }, data: { movesPausedAt: null } });
  await prisma.application.update({ where: { id: `${late}a` }, data: { movesPausedAt: new Date() } });
  await arrange(NOW);
  assert.equal(await row(k, late), null);
}));

test("where HR decides everywhere, nothing is arranged (AC-7)", opts, () => asHome(async () => {
  await takes("neha");
  const k = await job(["neha"], { one: null, two: null }), id = await inTalk(k);
  await arrange(NOW);
  assert.equal(await row(k, id), null);
  const k2 = await job(["neha"], { two: null }), b = await inTalk(k2);
  await arrange(NOW);
  assert.equal(await says(k2, b), "HELD neha 08T14:00", "the plan runs, and HR decides after the interview");
}));

test("didn't come: the interviewer or HR says so once it has begun; HR decides, and nobody is turned down", opts, () => asHome(async () => {
  const { k, id, me } = await asked();
  await yes(me, k, id); await yes(NEHA, k, id);
  const b = (await row(k, id))!, neha = { id: "neha", role: "INTERVIEWER" as const };
  await refused(missed(neha, b.id, on(8, "13:59")), /starts/);
  await refused(missed({ id: "omar", role: "INTERVIEWER" }, b.id, on(8, "14:20")), /not found/);
  await missed(neha, b.id, on(8, "14:20"));
  assert.equal(await says(k, id), "CANCELLED MISSED neha 08T14:00");
  await arrange(on(8, "14:21"));
  assert.equal(await says(k, id), "CANCELLED MISSED neha 08T14:00");
  assert.equal(await prisma.roundDecision.count({ where: { roundId: `${k}r2`, userId: id } }), 0, "BR-1");
  await refused(missed(neha, b.id, on(8, "14:30")), /not found/);
}));

test("HR sets it by hand: that ends the asking, also over a held time", opts, () => asHome(async () => {
  const { k, id, me } = await asked(["neha", "omar"]);
  await yes(me, k, id);
  await byHand(k, id, { interviewerId: "omar", date: D(9), time: "10:00" });
  const b = (await row(k, id))!;
  assert.deepEqual([b.status, b.interviewerId, b.askedAt, b.studentYesAt, b.changes, b.createdById], ["BOOKED", "omar", null, null, null, "admin"]);
  await arrange(on(12, "10:00"));
  assert.equal(await says(k, id), "BOOKED omar 09T10:00");
}));

test("HR adds a link to an agreed interview: it stays agreed, and theirs to move", opts, () => asHome(async () => {
  const { k, id, me } = await asked(["neha"], { link: "" });
  await yes(me, k, id); await yes(NEHA, k, id);
  assert.equal((await row(k, id))!.meetUrl, null, "link to follow");
  await byHand(k, id, { link: "https://meet.example.test/hr" });
  const b = (await row(k, id))!;
  assert.deepEqual([b.meetUrl, !!b.askedAt, !!b.studentYesAt], ["https://meet.example.test/hr", true, true]);
  assert.deepEqual(await other(me, k, id, on(10, "14:00")), { state: "waiting" });
}));

test("by hand, a held time is as taken as a booked one, for either of the two (AC-4)", opts, () => asHome(async () => {
  const { id } = await asked(), k2 = await job(), b = await inTalk(k2);
  await refused(byHand(k2, b, { time: "14:30" }), /Neha has another interview then/);
  await prisma.application.create({ data: { id: `${id}b`, openingId: `${k2}o`, name: id, phone: "9", source: "x", consentText: "Yes", consentAt: new Date(), userId: id, movedAt: new Date(), movedById: "admin" } });
  await prisma.roundDecision.create({ data: { roundId: `${k2}r1`, userId: id, decision: "SHORTLISTED", decidedById: "admin" } });
  await refused(byHand(k2, id, { interviewerId: "omar", time: "14:30" }), /The candidate has another interview then/);
  await byHand(k2, b, { time: "14:45" });
}));

test("the plan and HR at once for one interviewer: never two at one time", opts, () => asHome(async () => {
  await takes("neha");
  for (let i = 0; i < 4; i++) {
    const k = await job(), k2 = await job(), [a, b] = [await inTalk(k), await inTalk(k2)];
    await Promise.allSettled([hold(k, a), byHand(k2, b, { time: "14:15" }), hold(k2, b)]);
    const mine = await prisma.interviewBooking.findMany({ where: { interviewerId: "neha", status: { in: ["HELD", "BOOKED"] } }, orderBy: { startsAt: "asc" } });
    for (let j = 1; j < mine.length; j++) assert.ok(+mine[j].startsAt >= +mine[j - 1].startsAt + 45 * 60_000, "no overlap");
    assert.ok(mine.length >= 1);
    await d.query(`UPDATE "InterviewBooking" SET status = 'CANCELLED', why = NULL`);
  }
}));

test("the plan's own round of work arranges too, and one that can't be placed keeps nobody waiting", opts, () => asHome(async () => {
  const empty = await job([]), stuck = await inTalk(empty), noHours = await job(["omar"]), stuck2 = await inTalk(noHours);
  await takes("neha");
  const k = await job(), id = await inTalk(k);
  assert.deepEqual(await runPlans(), { moved: 0, failed: 0 });
  assert.deepEqual([await row(empty, stuck), await row(noHours, stuck2)], [null, null]);
  assert.equal((await row(k, id))!.status, "HELD");
}));

test("the app's connections don't compile queries: it took half a second for each small one (AC-3)", opts, () => asHome(async () => {
  assert.deepEqual(await prisma.$queryRaw`SHOW jit`, [{ jit: "off" }]);
}));
