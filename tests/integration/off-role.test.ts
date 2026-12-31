// field-hiring task 13 (D10, DESIGN section 9): people on an agency's payroll. The same people are looked at before and after, so nobody of our own loses anything.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { daysOf } from "../../src/lib/attendance/days";
import { rosterTeams, rosterWeek } from "../../src/lib/attendance/rosters";
import { saveAttendance, saveShift } from "../../src/lib/attendance/setup";
import { prisma } from "../../src/lib/db";
import { makeLetterFor } from "../../src/lib/exit/letters";
import { moves } from "../../src/lib/exit/numbers";
import { probationOf, setProbation, startProbations } from "../../src/lib/exit/probation";
import { askLetter, checkMany } from "../../src/lib/exit/requests";
import { setProbationStart } from "../../src/lib/exit/setup";
import { figureFor, figureRows, figuresFor } from "../../src/lib/home/figures";
import { policyOn } from "../../src/lib/leave/balance";
import { ask } from "../../src/lib/leave/requests";
import { balancesList } from "../../src/lib/leave/views";
import { findOffer } from "../../src/lib/offers/access";
import { checked } from "../../src/lib/offers/files";
import { joined, setAppointment } from "../../src/lib/offers/joining";
import { approve, createOffer, inputOf, recordPaper, revise, saveDraft, submit, type OfferInput } from "../../src/lib/offers/offers";
import { makeLetter } from "../../src/lib/offers/pdf";
import { saveTemplate } from "../../src/lib/offers/templates";
import { savePay } from "../../src/lib/field/pay";
import { retireFieldItem } from "../../src/lib/field/lists";
import { findPerson } from "../../src/lib/people/access";
import { rehire, setLeaving } from "../../src/lib/people/changes";
import { chartBook, chartOn, departmentsOn, profileFor } from "../../src/lib/people/chart";
import { saveGroup } from "../../src/lib/people/groups";
import { acceptances, policiesFor, publish, recordPaper as policyOnPaper, saveDraft as savePolicyDraft } from "../../src/lib/policies/policies";
import { readBook } from "../helpers/books";
import { withoutPolicy } from "../../src/lib/time/setup";
import { timelines } from "../../src/lib/time/timeline";
import { fieldBasics, mandate, passed, someone } from "../helpers/field";
import { admin, as, form, HR, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World, conduct: string, general: string, offerLetter: string, pdf: Uint8Array;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await asHome(async () => {
    w = await leaveWorld(d);
    await fieldBasics(d.query);
    await d.query(`INSERT INTO "FieldItem"(id, kind, name) VALUES ('swift', 'AGENCY', 'Swift Staffing'), ('old', 'AGENCY', 'Old Staffing')`);
    await d.query(`INSERT INTO "Setting"(key, value, "updatedAt") VALUES ('field.on', 'true', now())`);
    const shift = await saveShift(HR, null, { name: "Day", startsAt: 540, endsAt: 1080, breakMinutes: 60, grace: 10 });
    const acme = await saveGroup(HR, null, { name: "Acme", rules: { LEGAL_ENTITY: ["acme"] } });
    await saveAttendance({ ...HR, today: "2027-05-01" }, null, { groupId: acme, way: "APP", shiftId: shift, startsOn: "2027-05-01", endsOn: null });
    conduct = await savePolicyDraft(await admin(), null, { name: "Code of conduct", groupId: null }, { body: "Be kind.", startsOn: NOW, mustAccept: true, days: 14, again: true, reviewOn: null });
    const v = await prisma.policyVersion.findFirstOrThrow({ where: { policyId: conduct } });
    await publish(await admin(), v.id, v.updatedAt.toISOString());
    general = await saveTemplate(HR, null, { name: "Address", purpose: "GENERAL", body: "{{name}} works here.", askable: true });
    offerLetter = await saveTemplate(HR, null, { name: "Offer", body: "Dear {{name}}." });
    pdf = await makeLetter("Swift Staffing", "The agency's own letter");
  });
});
after(async () => d?.close());

/** Everything we do for our own people, as one picture of each person. */
async function picture() {
  const v = await admin(), names = Object.entries(w.ids);
  const { people } = await timelines(prisma, null, NOW);
  const days = await daysOf(prisma, null, NOW, NOW, NOW, new Date("2027-06-01T12:00:00Z"));
  const [accept, balances, teams, m, all] = [await acceptances(v), (await balancesList(v, NOW, "", null)).rows, await rosterTeams(v), await moves(v, { from: "2027-01-01", to: NOW }), await checkMany(v, { templateId: general, ids: Object.values(w.ids), typed: {}, forWhom: "" })];
  const mira = await rosterWeek(v, w.ids.mira, "2027-06-07");
  const each = Object.fromEntries(names.map(([k, id]) => [k, {
    policy: !!policyOn(people.get(id)!, NOW), rule: !!days.get(id)!.days[0].rule, accepts: accept.some((a) => a.employeeId === id), balance: balances.some((b) => b.id === id),
    rostered: k === "dev" || k === "bala" || k === "chitra" ? mira.rows.some((r) => r.id === id) : null, counted: m.atEnd.some((r) => r.employeeId === id), letter: all.ready.includes(id),
  }]));
  return { each, head: m.end, beside: m.offRole.length, team: teams.find((x) => x.id === w.ids.mira)!.people };
}
const agency = (id: string, employer: string | null) => d.query(`UPDATE "EmploymentPeriod" SET "employerId" = ${employer ? `'${employer}'` : "NULL"} WHERE "employeeId" = '${id}'`);

t("off-role: no leave, attendance, policies or letters of ours, and beside the headcount; everybody else exactly as before (D10)", async () => {
  const before = await picture();
  assert.deepEqual(before.each.dev, { policy: true, rule: true, accepts: true, balance: true, rostered: true, counted: true, letter: true });
  await agency(w.ids.dev, "swift");
  const then = await picture();
  assert.deepEqual(then.each.dev, { policy: false, rule: false, accepts: false, balance: false, rostered: false, counted: false, letter: false });
  assert.deepEqual({ ...then.each, dev: null }, { ...before.each, dev: null });
  assert.deepEqual([then.head, then.beside, then.team], [before.head - 1, 1, before.team - 1]);
  assert.deepEqual(await withoutPolicy(await admin(), NOW), [], "HR isn't told to give them one");
  await agency(w.ids.dev, null);
  assert.deepEqual(await picture(), before);
});

t("what they or HR try is refused in plain words", async () => {
  await agency(w.ids.dev, "swift");
  const me = await as("dev"), v = await admin(), version = await prisma.policyVersion.findFirstOrThrow({ where: { policyId: conduct } });
  await assert.rejects(ask(me, form(w.types.casual, "2027-06-14")), { name: "Refused" });
  await refused(askLetter(me, general, ""), /agency/i);
  assert.deepEqual(await policiesFor(me), []);
  await refused(makeLetterFor(v, w.ids.dev, "GENERAL", { templateId: general, typed: {} }), /agency/i);
  await refused(makeLetterFor(v, w.ids.dev, "GENERAL", { file: checked(pdf, "pdf", "x.pdf") }), /agency/i);
  assert.match((await checkMany(v, { templateId: general, ids: [w.ids.dev, w.ids.bala], typed: {}, forWhom: "" })).left[0].why, /agency/i);
  await refused(policyOnPaper(v, w.ids.dev, version.id, NOW, checked(pdf, "pdf", "x.pdf")), /isn't theirs/);
  await agency(w.ids.dev, null);
});

t("a manager still sees them, and so does the chart, marked and counted beside our own", async () => {
  await agency(w.ids.chitra, "swift"); // in Sales, under Mira
  assert.equal((await findPerson(await as("mira"), w.ids.chitra))?.name, "Chitra");
  const v = await admin(), chart = await chartOn(v, NOW), { departments } = await departmentsOn(v, chart), sales = departments.find((x) => x.id === "sales")!;
  assert.deepEqual([chart.people.get(w.ids.chitra)!.offRole, chart.people.get(w.ids.dev)!.offRole], [true, undefined]);
  assert.deepEqual([sales.all, sales.offRole, sales.people], [0, 1, [w.ids.chitra]]);
  assert.equal(chart.people.get(w.ids.mira)!.direct, 3, "she manages them all the same");
  assert.equal((await profileFor(v, w.ids.chitra))!.person.offRole, true);
  const bala = await as("bala"), theirs = await chartOn(bala, NOW);
  assert.deepEqual([(await profileFor(bala, w.ids.chitra))!.person.offRole, theirs.people.get(w.ids.chitra)!.offRole, (await departmentsOn(bala, theirs)).departments.find((x) => x.id === "sales")!.all], [undefined, undefined, 1], "a colleague isn't told on whose payroll they are");
  const rows = await readBook(await chartBook(v, NOW));
  assert.ok(JSON.stringify(rows).includes("Off-role"));
  await agency(w.ids.chitra, null);
  assert.ok(!JSON.stringify(await readBook(await chartBook(v, NOW))).includes("Off-role"), "nothing new for a company without them");
});

t("the headcount on the dashboard is our own people, and its list says the same", async () => {
  const v = await admin(), head = async () => { const f = (await figuresFor(v, {})).find((x) => x.key === "headcount")!; return "value" in f ? Number(f.value) : NaN; };
  const was = await head();
  await agency(w.ids.dev, "swift");
  assert.equal(await head(), was - 1);
  assert.equal((await figureRows(v, figureFor(v, "headcount")!.key, {})).length, was - 1);
  await agency(w.ids.dev, null);
});

t("no probation of ours begins for them", async () => {
  await setProbationStart(HR, "2023-01-01");
  await agency(w.ids.dev, "swift");
  await startProbations(NOW);
  assert.equal(await probationOf(w.ids.dev), null);
  await refused(setProbation(await admin(), w.ids.dev, "2027-12-31", "By hand"), /agency/i);
  assert.ok(await probationOf(w.ids.bala));
  await agency(w.ids.dev, null);
});

/* The offer */

const act = { id: "hema", today: NOW };
const input = (over: Partial<OfferInput> = {}): OfferInput => ({ name: "Priya Nair", title: "Field officer", entityId: "acme", locationId: "pune", departmentId: null, gradeId: null, designationId: null, costCentreId: null, managerId: null,
  employmentType: "CONTRACTOR", joinOn: NOW, answerBy: NOW, letter: { file: checked(pdf, "pdf", "Theirs.pdf") }, employerId: "swift", ...over });
const hema = async () => ({ ...(await admin()), userId: "hema", selves: [], employeeId: null });
const rev = async (id: string) => (await prisma.offer.findUniqueOrThrow({ where: { id } })).revision;
async function chosen(inMandate = true) {
  const k = await mandate(), who = await someone(k, { moved: "2027-05-22T06:00:00Z" });
  for (const r of [1, 2]) await passed(`${k}r${r}`, who, "2027-05-23T06:00:00Z");
  if (!inMandate) await prisma.mandate.delete({ where: { id: k } });
  return { candidateId: who, driveId: k };
}

t("an offer names the agency: one from the list, only in a mandate, and with the agency's own letter", async () => {
  const v = await hema(), to = await chosen();
  await refused(createOffer(v, act, to, input({ employerId: "abank" })), /agency/i);
  await refused(createOffer(v, act, to, input({ employerId: "nope" })), /agency/i);
  await refused(createOffer(v, act, to, input({ letter: { templateId: offerLetter, typed: {} } })), /agency.*letter/i);
  await refused(createOffer(v, act, await chosen(false), input()), /mandate/i);
  await retireFieldItem(HR, "old", true);
  await refused(createOffer(v, act, to, input({ employerId: "old" })), /agency/i);
  const id = await createOffer(v, act, to, input()), now = async () => (await findOffer(v, id))!.now;
  assert.equal((await now()).employer?.name, "Swift Staffing");
  const { employerId: _, ...untold } = input({ title: "Officer", letter: "keep" });
  await saveDraft(v, act, id, 1, untold);
  assert.equal((await now()).employerId, "swift", "a form that says nothing of it changes nothing");
  await retireFieldItem(HR, "swift", true);
  await saveDraft(v, act, id, await rev(id), { ...inputOf((await findOffer(v, id))!), title: "Field officer" }); // what has it keeps it
  await retireFieldItem(HR, "swift", false);
  await saveDraft(v, act, id, await rev(id), input({ employerId: null, letter: "keep" }));
  assert.equal((await now()).employerId, null);
});

t("off-role until the last day, then on-role on the same record: leave and policies start on the new first day, and the past stays as it was", async () => {
  const v = await hema(), boss = await admin(), to = await chosen(), id = await createOffer(v, act, to, input());
  await savePay(v, id, 1, { base: 15000, variable: 0, pf: null, tds: null, fee: 8 });
  await submit(v, act, id, await rev(id));
  await approve(boss, HR, id, await rev(id));
  await revise(v, act, id, await rev(id), { ...inputOf((await findOffer(v, id))!), title: "Senior officer" });
  assert.equal((await findOffer(v, id))!.now.employerId, "swift", "a new version keeps it");
  await submit(v, act, id, await rev(id));
  await approve(boss, HR, id, await rev(id));
  await recordPaper(v, act, id, await rev(id), { file: checked(pdf, "pdf", "s.pdf"), note: "At the branch" });
  const who = await joined(v, id, await rev(id), { number: "F-1", workEmail: null });
  assert.equal((await prisma.employmentPeriod.findFirstOrThrow({ where: { employeeId: who } })).employerId, "swift");
  await refused(setAppointment(v, id, await rev(id), { templateId: offerLetter, typed: {} }), /agency.*letter/i);
  await setAppointment(v, id, await rev(id), { file: checked(pdf, "pdf", "Agency.pdf") });

  const version = async () => (await prisma.employee.findUniqueOrThrow({ where: { id: who } })).version;
  await setLeaving(HR, who, await version(), { noticeFrom: null, lastDay: "2027-06-30", reason: "To our own payroll" });
  await rehire({ ...HR, today: "2027-07-01" }, who, await version(), { joinedOn: "2027-07-01", values: { LEGAL_ENTITY: "acme", LOCATION: "blr", EMPLOYMENT_TYPE: "PERMANENT" } });
  const periods = await prisma.employmentPeriod.findMany({ where: { employeeId: who }, orderBy: { joinedOn: "asc" } });
  assert.deepEqual(periods.map((p) => p.employerId), ["swift", null]);
  const p = (await timelines(prisma, [who], "2027-07-01")).people.get(who)!;
  assert.ok(policyOn(p, "2027-07-01"));
  assert.deepEqual([p.marksBy("2027-06-30"), !!p.marksBy("2027-07-01")], [null, true]);
  const m = await moves(await admin("2027-07-05"), { from: "2027-07-01", to: "2027-07-05" });
  assert.deepEqual([m.joined.some((x) => x.employeeId === who), m.left.some((x) => x.employeeId === who), m.offRole.some((x) => x.employeeId === who)], [true, false, false]);
});
