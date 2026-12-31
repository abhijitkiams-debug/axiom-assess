// field-hiring task 14 (FR-A13, BR-1, BR-3, AC-3): a first visit fills the place, leaving before it or before 30 days is backing out, Replace opens the place again.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { cancelMandate, changeMandate, listMandates, mandateFilter, mandateFor } from "../../src/lib/field/mandates";
import { decidePerson, peopleIn, savePerson, type PersonInput } from "../../src/lib/field/people";
import { latePeople, staged, type Stage } from "../../src/lib/field/stage";
import { backedOut, endOf, recordVisit, removeVisit, replace } from "../../src/lib/field/visits";
import { rowsOf } from "../../src/lib/home/lines";
import { createOffer, type OfferInput } from "../../src/lib/offers/offers";
import { turnDown } from "../../src/lib/openings/deciding";
import { allFilled, holdOpening, placesFilled } from "../../src/lib/openings/openings";
import { viewerFor } from "../../src/lib/people/access";
import { ROOM } from "../../src/lib/plan/inround";
import { came, fieldBasics, mandate, offered, passed, someone } from "../helpers/field";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const NOW = "2027-02-10", HEMA = { id: "hema", role: "HR" as const }, RAVI = { id: "ravi", role: "RECRUITER" as const }, SARA = { id: "sara", role: "RECRUITER" as const };
let d: Awaited<ReturnType<typeof peopleDb>>;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
before(async () => { if (hasTestDb) { d = await peopleDb(); await fieldBasics(d.query); await d.query(`INSERT INTO "Setting"(key, value, "updatedAt") VALUES ('field.on', 'true', now())`); await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('hema', true, '{}', '{}', 'admin', now())`); } });
after(async () => { await d?.close(); });

const hr = (today = NOW) => viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, today);
const ready = async (k: string) => { const who = await someone(k, { moved: "2026-11-20T06:00:00Z" }); for (const r of [1, 2]) await passed(`${k}r${r}`, who, "2026-11-22T06:00:00Z"); return who; };
const here = async (k: string, joinedOn: string, lastDay: string | null = null) => { const who = await ready(k); await came(k, who, joinedOn, lastDay); return who; };
const visit = async (who: string, on: string, today = NOW) => recordVisit(await hr(today), `${who}a`, { on, caseNumber: "C-1" });
const stage = async (who: string, today = NOW) => { const [r] = await prisma.$queryRaw<{ stage: Stage; since: string }[]>`SELECT s.stage, s.since FROM (${staged("Asia/Kolkata", undefined, today)}) s WHERE s."id" = ${`${who}a`}`; return [r.stage, r.since]; };
const row = async (k: string) => (await mandateFor(HEMA, k, NOW))!;
/** Filled, open and replaced, asked of every place that counts them. */
async function counts(k: string) {
  const m = await row(k), o = await prisma.$transaction((tx) => holdOpening(tx, `${k}o`)), [{ room }] = await prisma.$queryRaw<[{ room: boolean }]>`SELECT ${ROOM} AS room FROM "Opening" p WHERE p."id" = ${`${k}o`}`;
  assert.deepEqual([placesFilled(o), allFilled(o), !room], [m.filled, m.filled >= m.places, m.filled >= m.places], "code, SQL and the page agree");
  assert.equal(m.stages.DONE, m.filled, "and so does the last stage");
  return [m.filled, m.places - m.filled, m.replaced];
}

t("joining fills nothing, a first visit does; the stage says who still owes one, from the day they joined", async () => {
  const k = await mandate({ places: 1 }), who = await ready(k);
  await offered(k, who, "2026-12-01T06:00:00Z");
  assert.deepEqual(await stage(who), ["FIRST_VISIT", "2026-12-01"]);
  await prisma.joining.create({ data: { offerId: (await prisma.offer.findFirstOrThrow({ where: { candidateId: who } })).id, joinOn: new Date("2027-01-04") } });
  await refused(visit(who, "2027-01-05"), /haven't joined/); // a day to join is agreed, and nobody has said that they came
  const she = await here(k, "2027-02-01");
  assert.deepEqual(await stage(she), ["FIRST_VISIT", "2027-02-01"], "nobody can visit before they join");
  assert.deepEqual(await counts(k), [0, 1, 0]);
  const late = (await latePeople({ mandates: "all" }, NOW)).find((p) => p.id === `${she}a`)!;
  assert.deepEqual([late.stage, late.lateBy], ["FIRST_VISIT", 4], "2 to 4 February are the three days");
  await visit(she, "2027-02-03");
  assert.deepEqual(await stage(she), ["DONE", "2027-02-03"]);
  assert.deepEqual(await counts(k), [1, 0, 0]);
  assert.equal((await row(k)).status, "FILLED");
});

t("an accepted offer without its salary stays at Offer", async () => {
  const k = await mandate(), who = await ready(k);
  await offered(k, who, "2026-12-01T06:00:00Z", false);
  assert.deepEqual(await stage(who), ["OFFER", "2026-11-22"]);
});

t("the date: from the joining day to today and to their last day; a case number; HR only, never one's own", async () => {
  const k = await mandate(), who = await here(k, "2027-02-01"), left = await here(k, "2027-01-04", "2027-01-20");
  await refused(visit(who, "2027-01-31"), /1 February 2027|joined/);
  await refused(visit(who, "2027-02-11"), /future/);
  await refused(visit(who, "2027-02-30"), /real date/);
  await refused(visit(left, "2027-01-21"), /last day/);
  await refused(recordVisit(await hr(), `${who}a`, { on: "2027-02-02", caseNumber: "  " }), /case number/i);
  await refused(recordVisit(await hr(), `${who}a`, { on: "2027-02-02", caseNumber: "x".repeat(61) }), /case number/i);
  await refused(recordVisit(await hr(), "nobody", { on: "2027-02-02", caseNumber: "C" }), /not found/);
  await refused(recordVisit(await viewerFor({ id: "ravi", role: "RECRUITER", email: null }, NOW), `${who}a`, { on: "2027-02-02", caseNumber: "C" }), /not found/);
  await prisma.employee.update({ where: { id: `${who}e` }, data: { userId: "admin" } });
  await refused(visit(who, "2027-02-02"), /not found/);
  await prisma.employee.update({ where: { id: `${who}e` }, data: { userId: null } });
  await visit(who, "2027-02-01");
  await visit(who, "2027-02-02"); // corrected
  const v = await prisma.firstVisit.findFirstOrThrow({ where: { mandateId: k } });
  assert.deepEqual([v.on.toISOString().slice(0, 10), v.caseNumber, v.recordedById], ["2027-02-02", "C-1", "admin"]);
  const logs = await prisma.auditLog.findMany({ where: { entity: "mandate", entityId: k, action: "mandate.visit" }, orderBy: { id: "asc" } });
  assert.deepEqual(logs.map((l) => (l.meta as { from: string | null }).from).sort(), ["2027-02-01", null].sort());
  await removeVisit(await hr(), `${who}a`);
  assert.deepEqual(await counts(k), [0, 2, 0]);
});

t("backed out: day 29 is on the list and day 30 isn't; before the first visit whatever the day; never joined; not before the last day has passed", async () => {
  const k = await mandate({ places: 9 }), on = async (last: string, visited = true) => { const who = await here(k, "2027-01-01", last); if (visited) await visit(who, "2027-01-05"); return who; };
  const d29 = await on("2027-01-29"), d30 = await on("2027-01-30"), d31 = await on("2027-01-31"), unvisited = await on("2027-02-08", false), today = await on(NOW, false), stays = await here(k, "2027-01-01");
  const never = await ready(k), refusedIt = await ready(k), waits = await ready(k);
  await prisma.offer.update({ where: { id: await offered(k, never, "2026-12-10T06:00:00Z") }, data: { state: "NO_SHOW", endedAt: new Date("2027-01-02T20:00:00Z"), endReason: "Took another job" } });
  await prisma.offer.update({ where: { id: await offered(k, refusedIt) }, data: { state: "WITHDRAWN", endedAt: new Date("2027-01-02T06:00:00Z"), endReason: "x" } });
  await offered(k, waits, "2027-02-01T06:00:00Z");
  const list = (await backedOut(HEMA, NOW)).filter((g) => g.mandateId === k), of = (who: string) => list.find((g) => g.name === who);
  assert.deepEqual(list.map((g) => g.name).sort(), [d29, unvisited, never].sort());
  assert.deepEqual([d30, d31, today, stays, refusedIt, waits].map(of), Array(6).fill(undefined), "withdrawn before a yes is no backing out");
  assert.deepEqual([of(d29)!.leftOn, of(d29)!.day, of(d29)!.visitedOn, of(unvisited)!.day], ["2027-01-29", 29, "2027-01-05", 39]);
  assert.deepEqual([of(never)!.leftOn, of(never)!.day, of(never)!.why], ["2027-01-03", null, "Took another job"], "the day is ours, not London's");
  assert.deepEqual([await stage(unvisited), (await stage(d29))[0]], [["OUT", "2027-02-08"], "DONE"], "a place that was filled stays so until HR opens it again");
  assert.equal((await stage(today))[0], "FIRST_VISIT", "they are here on their last day");
});

t("a yes that was followed by a new version still counts as one: withdrawn then, they backed out", async () => {
  const k = await mandate(), who = await ready(k), id = await offered(k, who, "2026-12-10T06:00:00Z");
  await prisma.offerVersion.create({ data: { offerId: id, number: 2, name: who, title: "Field officer", entityId: "acme", locationId: "pune", editorIds: ["hema"] } });
  await prisma.offer.update({ where: { id }, data: { live: 2, state: "WITHDRAWN", endedAt: new Date("2027-01-02T06:00:00Z"), endReason: "They pulled out" } });
  assert.deepEqual((await backedOut(HEMA, NOW)).filter((g) => g.mandateId === k).map((g) => [g.name, g.mayReplace]), [[who, true]]);
});

t("the reason and Replace are for HR who may see that person's offer today, wherever the mandate is", async () => {
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('punehr', 'Pia', 'HR', 'x', 'pia@example.test')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('punehr', false, '{}', '{pune}', 'admin', now())`);
  const k = await mandate({ places: 2 }), who = await here(k, "2027-01-01", "2027-01-10"), mine = async (u: { id: string; role: "HR" }) => { const g = (await backedOut(u, NOW)).find((x) => x.name === who)!; return [g.why, g.mayReplace, (await endOf(await viewerFor({ ...u, email: null }, NOW), `${who}a`))?.mayReplace]; };
  await prisma.employmentPeriod.updateMany({ where: { employeeId: `${who}e` }, data: { reason: "Ill at home" } });
  const PIA = { id: "punehr", role: "HR" as const };
  assert.deepEqual(await mine(PIA), ["Ill at home", true, true]);
  await prisma.employmentChange.create({ data: { employeeId: `${who}e`, field: "LOCATION", itemId: "blr", startsOn: new Date("2027-01-08"), reason: "Moved", createdById: "admin" } });
  assert.deepEqual(await mine(PIA), [null, false, undefined]);
  assert.deepEqual(await mine(HEMA), ["Ill at home", true, true]);
});

t("nobody records, takes back or replaces for someone they referred", async () => {
  const k = await mandate({ places: 2 }), who = await here(k, "2027-01-01", "2027-01-10"), v = await viewerFor({ ...HEMA, email: null }, NOW);
  await visit(who, "2027-01-05");
  await prisma.employee.create({ data: { id: "hema-e", number: "H-1", name: "Hema", userId: "hema" } });
  await prisma.application.update({ where: { id: `${who}a` }, data: { referredById: "hema-e" } });
  await refused(recordVisit(v, `${who}a`, { on: "2027-01-06", caseNumber: "C" }), /You referred/);
  await refused(removeVisit(v, `${who}a`), /You referred/);
  await refused(replace(v, `${who}a`), /You referred/);
  await prisma.application.update({ where: { id: `${who}a` }, data: { referredById: null } });
  await prisma.employee.delete({ where: { id: "hema-e" } });
});

t("whoever joined can't be turned down any more, by a recruiter or from the job's list", async () => {
  const k = await mandate({ places: 2 }), who = await here(k, "2027-01-04");
  for (const visited of [false, true]) {
    if (visited) await visit(who, "2027-01-05");
    await refused(decidePerson(RAVI, k, `${who}a`, { reason: "SKILLS", note: "" }, NOW), /offer/);
    assert.deepEqual(await turnDown({ id: "admin", today: NOW }, `${k}o`, [`${who}a`], "SKILLS"), { done: 0, offered: 1 });
    assert.equal((await stage(who))[0], visited ? "DONE" : "FIRST_VISIT");
  }
});

t("a visit taken back opens a mandate that was closed as filled; a cancelled one takes no visit", async () => {
  const k = await mandate({ places: 1 }), who = await here(k, "2027-01-04"), v = await hr();
  await visit(who, "2027-01-05");
  await cancelMandate({ id: "admin", today: NOW }, k, "", false);
  await visit(who, "2027-01-06"); // corrected: still filled and closed
  assert.deepEqual([(await row(k)).status, (await row(k)).closed], ["FILLED", true]);
  await removeVisit(v, `${who}a`);
  assert.deepEqual([(await row(k)).status, (await row(k)).closed], ["OPEN", false], "not cancelled: nobody said so");
  await cancelMandate({ id: "admin", today: NOW }, k, "The lender stopped", false);
  await refused(visit(who, "2027-01-05"), /cancelled/);
  assert.equal((await row(k)).status, "CANCELLED");
  const c = await mandate({ places: 2 }), one = await here(c, "2027-01-04");
  await visit(one, "2027-01-05");
  await cancelMandate({ id: "admin", today: NOW }, c, "The lender stopped", false);
  await removeVisit(v, `${one}a`);
  assert.equal((await row(c)).status, "CANCELLED", "one that was never filled stays cancelled");
});

t("one person never fills two places: they are replaced before they get another offer here", async () => {
  const k = await mandate({ places: 3 }), who = await here(k, "2027-01-01", "2027-01-10"), v = await hr();
  await visit(who, "2027-01-05");
  const again = () => createOffer(v, { id: "admin", today: NOW }, { candidateId: who, driveId: k }, { name: who, title: "Field officer", entityId: "acme", locationId: "pune", departmentId: null, gradeId: null, designationId: null, costCentreId: null, managerId: null, employmentType: "PERMANENT", joinOn: NOW, answerBy: NOW, letter: null } satisfies OfferInput);
  await refused(again(), /Replace/);
  await replace(v, `${who}a`);
  await again();
  assert.deepEqual(await counts(k), [0, 3, 1]);
});

t("with every place filled nobody new is added, those still on their way are not late, and there is nobody to replace who took no place", async () => {
  const k = await mandate({ places: 1 }), waits = await someone(k, { moved: "2026-12-20T06:00:00Z" }), extra = await here(k, "2027-01-01", "2027-01-10"), one = await here(k, "2027-01-01");
  const late = async () => (await latePeople({ mandates: "all" }, NOW)).filter((p) => p.mandateId === k).map((p) => p.name), can = async () => [(await backedOut(HEMA, NOW)).find((g) => g.name === extra)!.mayReplace, (await endOf(await hr(), `${extra}a`))!.mayReplace];
  assert.ok((await late()).includes(waits));
  assert.deepEqual(await can(), [true, true]);
  await visit(one, "2027-01-05");
  assert.deepEqual(await late(), []);
  assert.deepEqual(await can(), [false, false]);
  const k1 = await mandate({ places: 1 }), only = await here(k1, "2027-01-01", "2027-01-10");
  await visit(only, "2027-01-05");
  assert.deepEqual([(await backedOut(HEMA, NOW)).find((g) => g.name === only)!.mayReplace, (await endOf(await hr(), `${only}a`))!.mayReplace], [true, true], "the place they fill themself is the one to open");
  const x: PersonInput = { key: "visits-0123456789", agreed: true, name: "Too Late", phone: "98888 77777", email: "", stateId: null, city: "", birthDate: null, education: null, dra: null, draNumber: "", monthsAll: null, monthsCollections: null, lastOrg: "", lastOrgType: null, experience: null, salary: null, agencyId: null };
  await refused(savePerson(RAVI, k, null, x, NOW), /filled/);
  await cancelMandate({ id: "admin", today: NOW }, k, "", true);
  await refused(savePerson(RAVI, k, null, x, NOW), /filled and closed/);
  const c = await mandate({ places: 2 }), out = await here(c, "2027-01-01", "2027-01-19");
  await cancelMandate({ id: "admin", today: NOW }, c, "The lender stopped", false);
  assert.equal((await backedOut(HEMA, NOW)).find((g) => g.name === out)!.mayReplace, false);
});

t("a recruiter sees their own, without what HR wrote; nobody else any", async () => {
  const k = await mandate(), who = await ready(k);
  await prisma.offer.update({ where: { id: await offered(k, who, "2026-12-10T06:00:00Z") }, data: { state: "NO_SHOW", endedAt: new Date("2027-01-02T06:00:00Z"), endReason: "Private words" } });
  const his = (await backedOut(RAVI, NOW)).find((g) => g.name === who)!;
  assert.deepEqual([his.how, his.why], ["NO_SHOW", null]);
  assert.ok(!(await backedOut(SARA, NOW)).some((g) => g.name === who));
  assert.deepEqual(await backedOut({ id: "neha", role: "INTERVIEWER" }, NOW), []);
});

t("Replace: once each, only for someone on the list; a filled mandate opens again, a cancelled one doesn't", async () => {
  const k = await mandate({ places: 1 }), gone = await here(k, "2027-01-01", "2027-01-19"), v = await hr();
  await visit(gone, "2027-01-05");
  const other = await here(k, "2027-01-01");
  await refused(replace(v, `${other}a`), /haven't backed out/);
  await refused(replace(await viewerFor({ id: "ravi", role: "RECRUITER", email: null }, NOW), `${gone}a`), /not found/);
  const waiting = (await peopleIn(HEMA, k, NOW, {}))!.rows.filter((p) => ["SOURCING", "ROUND", "OFFER"].includes(p.stage));
  assert.equal(waiting.length, 0);
  await cancelMandate({ id: "admin", today: NOW }, k, "", false);
  assert.deepEqual([(await row(k)).status, (await row(k)).closed], ["FILLED", true], "closed with every place filled isn't cancelled");
  await replace(v, `${gone}a`);
  assert.deepEqual([(await row(k)).status, (await row(k)).closed, (await row(k)).cancelWhy], ["OPEN", false, null]);
  assert.deepEqual(await counts(k), [0, 1, 1]);
  assert.equal((await stage(gone))[0], "OUT");
  await refused(replace(v, `${gone}a`), /already/);
  await refused(visit(gone, "2027-01-06"), /opened again/);
  await refused(removeVisit(v, `${gone}a`), /opened again/);
  const [r] = await prisma.replacement.findMany({ where: { mandateId: k } });
  assert.deepEqual([r.byId, (await prisma.offer.findUniqueOrThrow({ where: { id: r.offerId! } })).candidateId], ["admin", gone]);
  assert.ok((await backedOut(HEMA, NOW)).find((g) => g.name === gone)!.replacedOn, "still on the list, as replaced");
  assert.equal((await row(k)).places, 1, "not a new request");

  const c = await mandate({ places: 2 }), out = await here(c, "2027-01-01", "2027-01-19");
  await cancelMandate({ id: "admin", today: NOW }, c, "The lender stopped", false);
  await refused(replace(v, `${out}a`), /cancelled/);
});

t("somebody who never visited took no place: with every place filled by others there is none to open", async () => {
  const k = await mandate({ places: 1 }), extra = await here(k, "2027-01-01", "2027-01-10"), one = await here(k, "2027-01-01");
  await visit(one, "2027-01-05");
  await refused(replace(await hr(), `${extra}a`), /filled/);
});

t("a sheet worked out by hand: filled, open and replaced through a made-up year", async () => {
  // joined, last day, first visit, replaced
  const k = await mandate({ places: 5 }), sheet = [
    ["2027-01-04", null, "2027-01-06", false], //         1 filled
    ["2027-01-04", "2027-02-01", "2027-01-05", true], //  day 29: replaced
    ["2027-01-04", "2027-02-02", "2027-01-05", false], // day 30: 2 filled, no backing out
    ["2027-01-04", "2027-02-03", "2027-01-05", false], // day 31: 3 filled
    ["2027-01-04", "2027-01-08", null, true], //          left before a visit: replaced
    ["2027-01-11", null, null, false], //                 joined, no visit yet
    ["2027-01-04", "2027-01-22", "2027-01-07", false], // day 19, not replaced yet: 4 filled
  ] as const, who: string[] = [];
  for (const [joined, last, on] of sheet) { const p = await here(k, joined, last); who.push(p); if (on) await visit(p, on); }
  assert.deepEqual(await counts(k), [5, 0, 0]);
  await refused(replace(await hr(), `${who[4]}a`), /filled/); // nothing to open yet
  await replace(await hr(), `${who[1]}a`);
  await replace(await hr(), `${who[4]}a`);
  await refused(replace(await hr(), `${who[2]}a`), /haven't backed out/);
  assert.deepEqual(await counts(k), [4, 1, 2]);
  await visit(who[5], "2027-01-12");
  assert.deepEqual(await counts(k), [5, 0, 2]);
  await replace(await hr(), `${who[6]}a`);
  assert.deepEqual(await counts(k), [4, 1, 3]);
});

t("the list: filled ones apart from open ones, and never past their target; one more place opens it", async () => {
  const k = await mandate({ places: 1, targetOn: new Date("2027-01-15") }), who = await here(k, "2027-01-04");
  const has = async (s: Record<string, string>) => !!(await listMandates(HEMA, mandateFilter(s), NOW))!.rows.find((m) => m.id === k), v = await hr(), line = async () => (await rowsOf(v, "mandates", {})).some((r) => r.id === k);
  assert.deepEqual([await has({}), await has({ late: "1" }), await has({ status: "FILLED" }), await line()], [true, true, false, true]);
  await visit(who, "2027-01-05");
  assert.deepEqual([await has({}), await has({ late: "1" }), await has({ status: "FILLED" }), await line()], [false, false, true, false]);
  const m = await row(k);
  await changeMandate({ id: "admin", today: NOW }, k, { kind: m.kind, cityId: m.cityId, lenderId: m.lenderId, places: 2, assigneeId: "ravi", openOn: m.openOn, targetOn: m.targetOn, priority: m.priority, entityId: "acme", locationId: "pune" });
  assert.deepEqual([(await row(k)).status, await has({})], ["OPEN", true]);
});
