// offer-and-join tasks 12 to 18: from an accepted offer to an employee, and everything a joiner and HR do in between.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { personOn, viewerFor, type Viewer } from "../../src/lib/people/access";
import { changeValues, savePrivate, saveItem, setLeaving, type Private } from "../../src/lib/people/changes";
import { giveSignIns, linkSignIn } from "../../src/lib/people/signins";
import { behindOffer, findOffer, listOffers, mayChangeSignIn, offerHistory, offersFor } from "../../src/lib/offers/access";
import { accept, approve, candidateOffer, createOffer, openFile, purgeOffers, recordPaper, revise, submit, withdraw, type OfferInput } from "../../src/lib/offers/offers";
import { joiningSetup, removeAsk, saveDocumentAsk, saveTaskAsk } from "../../src/lib/offers/setup";
import {
  addDocument, didNotJoin, filesOf, joined, joiningOf, listJoining, missingOf, moveDate, myJoining, myTasks, readyToJoin, recordAppointment, removeDocument, removeTask, review, leaver, saveDetails, saveTask, setAppointment, setCheck, setHold,
  signAppointment, staleTerms, suggestRehire, tickTask,
} from "../../src/lib/offers/joining";
import { checked } from "../../src/lib/offers/files";
import { makeLetter } from "../../src/lib/offers/pdf";
import { saveTemplate } from "../../src/lib/offers/templates";
import { runAs } from "../../src/lib/db";
import { asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const PASSWORD = "made-up-pass-1", DAY = "2027-01-12";
let d: Awaited<ReturnType<typeof peopleDb>>;
let asha: Viewer, omar: Viewer, pune: Viewer, none: Viewer, meera: Viewer;
let letter: Uint8Array, hash: string, manager: string;
const actor = (v: Viewer) => ({ id: v.userId, today: v.today });
const on = (v: Viewer, today = DAY): Viewer => ({ ...v, today });
const viewer = (id: string, role: "SUPER_ADMIN" | "HR" | "VIEWER" | "CANDIDATE" | "EMPLOYEE", today = TODAY, email: string | null = null) => asHome(() => viewerFor({ id, role, email }, today));

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  hash = await bcrypt.hash(PASSWORD, 4);
  letter = await makeLetter("Acme India", "Made-up letter");
  for (const [id, role] of [["omar", "HR"], ["pune", "HR"], ["nohr", "HR"], ["meera", "VIEWER"]]) await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('${id}', '${id}', '${role}', 'x', '${id}@example.test')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('omar', true, '{}', '{}', 'admin', now()), ('pune', false, '{}', '{pune}', 'admin', now())`);
  manager = await person("Meera Rao");
  await d.query(`UPDATE "Employee" SET "userId" = 'meera' WHERE id = '${manager}'`);
  [asha, omar, pune, none, meera] = [await viewer("admin", "SUPER_ADMIN"), await viewer("omar", "HR"), await viewer("pune", "HR"), await viewer("nohr", "HR"), await viewer("meera", "VIEWER")];
});
after(async () => { await d?.close(); });

let n = 0;
const input = (over: Partial<OfferInput> = {}): OfferInput => ({ name: "Priya Nair", title: "Analyst", entityId: "acme", locationId: "blr", departmentId: "risk", gradeId: "g3", designationId: null, costCentreId: null, managerId: manager,
  employmentType: "PERMANENT", joinOn: DAY, answerBy: "2027-01-05", letter: { file: checked(letter, "pdf", "Offer.pdf") }, ...over });
const sent = async (over: Partial<OfferInput> = {}) => {
  const to = `cand${++n}`;
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "loginId", email) VALUES ('${to}', 'Priya Nair', 'CANDIDATE', '${hash}', '${to.toUpperCase()}', '${to}@personal.test')`);
  const id = await asHome(() => createOffer(omar, actor(omar), { candidateId: to, driveId: null }, input(over)));
  await asHome(async () => { await submit(omar, actor(omar), id, 1); await approve(asha, actor(asha), id, 2); });
  return { id, to, me: await viewer(to, "CANDIDATE") };
};
const pdf = (name = "file.pdf") => checked(letter, "pdf", name);
const accepted = async (over: Partial<OfferInput> = {}) => { const o = await sent(over); await asHome(() => recordPaper(omar, actor(omar), o.id, 3, { file: pdf("signed.pdf"), note: "Signed at the desk" })); return o; };
const at = async (id: string) => (await d.query<{ revision: number }>(`SELECT revision FROM "Offer" WHERE id = '${id}'`))[0].revision;
const state = async (id: string) => (await d.query<{ state: string; employeeId: string | null }>(`SELECT state, "employeeId" FROM "Offer" WHERE id = '${id}'`))[0];
const of = async (id: string, v = omar) => asHome(async () => { const o = await findOffer(v, id); return { o: o!, j: (await joiningOf(o!))! }; });
const count = async (table: string) => (await d.query<{ n: number }>(`SELECT count(*)::int AS n FROM "${table}"`))[0].n;
const DETAILS: Private = { personalEmail: "priya@personal.test", phone: "+91 90000 00001", birthDate: "1998-04-02", address: "12 Made-up Road, Bengaluru", emergencyName: "Ravi Nair", emergencyPhone: "+91 90000 00002" };
const join = async (id: string, x: Partial<Parameters<typeof joined>[3]> = {}, v = on(omar)) => { const r = await at(id); return asHome(() => joined(v, id, r, { number: `J-${++n}`, workEmail: null, ...x })); };

test("accepting starts the joining: what is saved is there next time, and only for the person themself (FR-B1)", opts, async () => {
  const o = await sent();
  assert.equal(await asHome(() => myJoining(o.me)), null);
  await asHome(() => accept(o.to, o.id, 1, { typedName: "Priya Nair", password: PASSWORD }, TODAY));
  const first = (await asHome(() => myJoining(o.me)))!;
  assert.deepEqual([first.joinOn, first.documents.map((x) => [x.name, x.required])], [DAY, [["Photo ID", true], ["Address proof", true], ["Highest qualification", true], ["Relieving letter from your last employer", false]]]);
  await asHome(() => saveDetails(o.me, o.id, { ...DETAILS, address: null }));
  assert.equal((await asHome(() => myJoining(o.me)))!.details.phone, DETAILS.phone, "half-finished work is there next time");
  assert.deepEqual(missingOf((await of(o.id)).j), ["address", "Photo ID", "Address proof", "Highest qualification"]);
  const other = await accepted();
  await refused(asHome(() => saveDetails(other.me, o.id, DETAILS)), /changed|reload/i);
  await refused(asHome(() => saveDetails(o.me, o.id, { ...DETAILS, birthDate: "2027-05-01" })), /date of birth/i);
  await refused(asHome(() => saveDetails(omar, o.id, DETAILS)), /changed|reload/i);
  const log = await d.query<{ meta: object }>(`SELECT meta FROM "AuditLog" WHERE "entityId" = '${o.id}' AND action = 'offer.details'`);
  assert.ok(log.length && !JSON.stringify(log).includes("90000"), "the log says that they were saved, never what they say");
});

test("documents: several per kind, the 16th refused, one asked again is replaced, an accepted one stays (FR-B3)", opts, async () => {
  const o = await accepted();
  const add = (ask = "photo-id", replaces?: string) => asHome(() => addDocument(o.me, o.id, ask, pdf(`${ask}.pdf`), replaces));
  await refused(add("nothing-asked"), /reload/i);
  await add(); await add("address-proof");
  let { j } = await of(o.id);
  const [photo, address] = [j.files.find((f) => f.documentId === "photo-id")!, j.files.find((f) => f.documentId === "address-proof")!];
  await asHome(async () => { await review(omar, o.id, await at(o.id), photo.id, "Blurred"); await review(omar, o.id, await at(o.id), address.id, null); });
  assert.ok(missingOf((await of(o.id)).j).includes("Photo ID"), "one sent back counts as missing again");
  assert.equal((await asHome(() => myJoining(o.me)))!.files.find((f) => f.id === photo.id)!.reviewReason, "Blurred");
  await add("photo-id", photo.id);
  ({ j } = await of(o.id));
  assert.deepEqual(j.files.map((f) => [f.documentId, f.review]).sort(), [["address-proof", "ACCEPTED"], ["photo-id", "WAITING"]]);
  await refused(asHome(async () => review(omar, o.id, await at(o.id), photo.id, null)), /reload/i); // it was replaced meanwhile
  await refused(add("address-proof", address.id), /accepted/i);
  await refused(asHome(() => removeDocument(o.me, address.id)), /accepted/i);
  for (let i = 2; i < 15; i++) await add("qualification");
  await refused(add("qualification"), /15/);
  const one = (await of(o.id)).j.files.find((f) => f.documentId === "qualification")!;
  await add("qualification", one.id); // replacing is not one more
  const stranger = await accepted();
  await refused(asHome(() => addDocument(stranger.me, o.id, "photo-id", pdf())), /reload/i);
  await refused(asHome(async () => removeDocument(stranger.me, (await of(o.id)).j.files[0].id)), /reload/i);
  await refused(asHome(async () => review(pune, o.id, await at(o.id), one.id, null)), /not found/i);
});

test("who may open a document: HR of that place and the person; each opening is logged (BR-7, AC-B8)", opts, async () => {
  const o = await accepted();
  await asHome(() => addDocument(o.me, o.id, "photo-id", pdf()));
  const { id } = (await of(o.id)).j.files[0];
  const other = await accepted();
  for (const [v, ok] of [[omar, true], [asha, true], [o.me, true], [pune, false], [none, false], [meera, false], [other.me, false]] as const) assert.equal(!!(await asHome(() => openFile(v, id))), ok, v.userId);
  assert.equal(await runAs("other", () => openFile(asha, id)), null);
  assert.equal((await d.query(`SELECT 1 FROM "AuditLog" WHERE action = 'offer.open' AND meta->>'file' = '${id}'`)).length, 3);
});

test("a changed list or template affects new joiners only, and names nobody from another company (FR-B2, FR-B5)", opts, async () => {
  const before = await accepted({ employmentType: "INTERN" });
  await asHome(() => saveDocumentAsk(actor(asha), null, { name: "College letter", why: "To confirm your course.", required: true, types: ["INTERN"] }));
  await asHome(() => saveTaskAsk(actor(asha), null, { name: "Laptop", owner: "PERSON", ownerId: manager, days: -3 }));
  await asHome(() => saveTaskAsk(actor(asha), null, { name: "Welcome", owner: "HR", ownerId: null, days: 0 }));
  await d.query(`INSERT INTO "Employee"(id, number, name, "updatedAt", "companyId") VALUES ('theirs', 'X-1', 'Theirs', now(), 'other')`);
  await refused(asHome(() => saveTaskAsk(actor(asha), null, { name: "Badge", owner: "PERSON", ownerId: "theirs", days: 0 })), /list/i);
  await refused(asHome(() => saveTaskAsk(actor(asha), null, { name: " ", owner: "HR", ownerId: null, days: 0 })), /task/i);
  await refused(asHome(() => saveTaskAsk(actor(asha), null, { name: "Late", owner: "HR", ownerId: null, days: 1000 })), /days/i);
  const [intern, permanent] = [await accepted({ employmentType: "INTERN" }), await accepted()];
  const names = async (id: string) => (await of(id)).j.documents.map((x) => x.name);
  assert.ok(!(await names(before.id)).includes("College letter") && (await names(intern.id)).includes("College letter") && !(await names(permanent.id)).includes("College letter"));
  assert.deepEqual((await of(before.id)).j.tasks, []);
  assert.deepEqual((await of(intern.id)).j.tasks.map((t) => [t.name, t.due]), [["Laptop", "2027-01-09"], ["Welcome", DAY]]);
  const setup = await asHome(joiningSetup);
  await asHome(() => removeAsk(actor(asha), "documents", setup.documents.find((x) => x.name === "College letter")!.id));
  assert.ok((await names(intern.id)).includes("College letter"));
});

test("a hold blocks Joined, and only HR of that place can set or lift it (FR-B4, AC-B6)", opts, async () => {
  const o = await accepted();
  await refused(asHome(() => setCheck(omar, o.id, 4, { check: "MAYBE", note: "" })), /list/i);
  await asHome(() => setCheck(omar, o.id, 4, { check: "CONCERN", note: "Dates differ" }));
  await refused(asHome(() => setHold(pune, o.id, 5, "x")), /not found/i);
  await refused(asHome(() => setHold(omar, o.id, 5, " ")), /why/i);
  await asHome(() => setHold(omar, o.id, 5, "Waiting for the check"));
  await refused(join(o.id), /hold/i);
  assert.equal((await state(o.id)).state, "ACCEPTED");
  await refused(asHome(() => setHold(omar, o.id, 5, null)), /changed this offer/i);
  await asHome(() => setHold(omar, o.id, 6, null));
  await join(o.id);
  assert.equal((await state(o.id)).state, "JOINED");
});

test("tasks: owners see five facts about their own, moving the date moves each one, and HR ticks any (FR-B6, FR-B8, AC-B4)", opts, async () => {
  const o = await accepted();
  await asHome(async () => {
    await saveTask(omar, o.id, 4, null, { name: "Plan the first week", owner: "MANAGER", ownerId: null, days: -7 });
    await saveTask(omar, o.id, 5, null, { name: "Payroll papers", owner: "HR", ownerId: null, days: 2 });
  });
  await refused(asHome(() => saveTask(omar, o.id, 6, null, { name: "x", owner: "PERSON", ownerId: "theirs", days: 0 })), /list/i);
  const mine = async (v: Viewer) => (await asHome(() => myTasks(v))).filter((t) => t.name === "Priya Nair");
  const plan = (await mine(meera)).find((t) => t.task === "Plan the first week")!;
  assert.deepEqual(plan, { id: plan.id, task: "Plan the first week", kind: null, due: "2027-01-05", done: false, name: "Priya Nair", role: "Analyst", location: "Bengaluru", joinOn: DAY });
  assert.ok(!(await mine(meera)).some((t) => t.task === "Payroll papers"));
  assert.deepEqual(await asHome(() => myTasks(none)), []);
  await asHome(() => moveDate(omar, o.id, 6, { joinOn: "2027-01-20", reason: "Notice period" }));
  const { o: offer, j } = await of(o.id);
  assert.deepEqual(j.tasks.filter((t) => t.name.startsWith("P")).map((t) => t.due), ["2027-01-13", "2027-01-22"]);
  assert.deepEqual([j.joinOn, j.moveReason, offer.live, offer.now.joinOn!.toISOString().slice(0, 10)], ["2027-01-20", "Notice period", 1, DAY], "kept beside the offer, no new version");
  const hr = j.tasks.find((t) => t.name === "Payroll papers")!;
  await refused(asHome(() => tickTask(meera, hr.id, true)), /not found/i);
  await refused(asHome(() => tickTask(pune, hr.id, true)), /not found/i);
  await asHome(async () => { await tickTask(meera, plan.id, true); await tickTask(omar, hr.id, true); await tickTask(omar, hr.id, true); await tickTask(omar, plan.id, false); await tickTask(meera, plan.id, true); });
  assert.ok((await of(o.id)).j.tasks.filter((t) => t.name.startsWith("P")).every((t) => t.done));
  await asHome(() => removeTask(omar, o.id, 7, hr.id));
  assert.ok(!(await of(o.id)).j.tasks.some((t) => t.id === hr.id));
  await asHome(() => withdraw(omar, actor(omar), o.id, 8, "Role closed"));
  assert.ok(!(await mine(meera)).some((t) => t.id === plan.id), "over, so not theirs to do");
});

test("Joined makes the whole employee from the offer and the person's own entries, on the day and not before (FR-B9, AC-B1)", opts, async () => {
  const o = await accepted();
  await d.query(`INSERT INTO "CandidateProfile"("userId", summary, "updatedAt") VALUES ('${o.to}', 'Likes numbers', now())`);
  await asHome(async () => { await saveDetails(o.me, o.id, DETAILS); await addDocument(o.me, o.id, "photo-id", pdf()); });
  await refused(join(o.id, {}, omar), /12 Jan/);
  await refused(join(o.id, {}, on(pune)), /not found/i);
  const id = await join(o.id, { number: "E-900", workEmail: "Priya.Nair@acme.test" });
  const p = await asHome(() => personOn(id, DAY));
  assert.deepEqual([p.number, p.name, p.workEmail, p.joinedOn.toISOString().slice(0, 10), p.entityId, p.locationId, p.departmentId, p.gradeId, p.managerId, p.employmentType, p.status],
    ["E-900", "Priya Nair", "priya.nair@acme.test", DAY, "acme", "blr", "risk", "g3", manager, "PERMANENT", "active"]);
  const [priv] = await d.query<Record<string, unknown>>(`SELECT "personalEmail", phone, "birthDate"::text, address, "emergencyName", "emergencyPhone" FROM "EmployeePrivate" WHERE "employeeId" = '${id}'`);
  assert.deepEqual(priv, DETAILS);
  assert.deepEqual((await d.query(`SELECT profile FROM "EmployeeProfile" WHERE "employeeId" = '${id}'`))[0], { profile: { summary: "Likes numbers" } }, "what they told us about themselves comes along (employee-profile FR-5)");
  assert.deepEqual(await state(o.id), { state: "JOINED", employeeId: id });
  assert.equal((await d.query<{ candidateId: string }>(`SELECT "candidateId" FROM "Employee" WHERE id = '${id}'`))[0].candidateId, o.to);
  assert.equal((await d.query(`SELECT 1 FROM "Joining" WHERE "offerId" = '${o.id}' AND num_nonnulls("personalEmail", phone, "birthDate", address, "emergencyName", "emergencyPhone") > 0`)).length, 0, "kept once, on the record");
  await refused(asHome(async () => withdraw(omar, actor(omar), o.id, await at(o.id), "x")), /joined/i);
  assert.ok((await asHome(async () => offerHistory((await findOffer(omar, o.id))!))).some((l) => l.text === "Joined"));
  assert.equal((await asHome(() => candidateOffer(o.to, DAY)))!.state, "JOINED");
});

test("all or none: a taken number or email, a retired department or a manager who left stops it and saves nothing (AC-B2)", opts, async () => {
  const boss = await person("Leaving Boss");
  const dept = await asHome(() => saveItem(actor(asha), { kind: "DEPARTMENT" }, { name: "Closing", code: null, parentId: null }));
  const o = await accepted({ managerId: boss, departmentId: dept });
  await asHome(() => saveDetails(o.me, o.id, DETAILS));
  const before = [await count("Employee"), await count("EmploymentPeriod"), await count("EmploymentChange"), await count("EmployeePrivate")];
  await refused(join(o.id, { number: "E-900" }), /number/i);
  await refused(join(o.id, { workEmail: "priya.nair@acme.test" }), /email/i);
  await refused(join(o.id, { number: " " }), /number/i);
  await refused(join(o.id, { values: { DEPARTMENT: "sales" } }), /new version/i); // still usable, so not a choice made here
  await asHome(() => setLeaving(actor(asha), boss, 1, { noticeFrom: null, lastDay: "2026-12-24", reason: "Left" }));
  await d.query(`UPDATE "OrgItem" SET "retiredOn" = '2026-12-24' WHERE id = '${dept}'`);
  assert.deepEqual(await asHome(async () => staleTerms((await of(o.id)).o, DAY)), ["DEPARTMENT", "MANAGER"]);
  await refused(join(o.id), /department|manager/i);
  assert.deepEqual([await count("Employee"), await count("EmploymentPeriod"), await count("EmploymentChange"), await count("EmployeePrivate")], before);
  const p = await asHome(async () => personOn(await join(o.id, { values: { DEPARTMENT: "sales", MANAGER: manager } }), DAY));
  assert.deepEqual([p.departmentId, p.managerId], ["sales", manager]);
});

test("Joined pressed by two people at once makes one employee", opts, async () => {
  const o = await accepted();
  const r = await at(o.id), before = await count("Employee");
  const done = await Promise.allSettled([omar, asha].map((v, i) => asHome(() => joined(on(v), o.id, r, { number: `T-${i}`, workEmail: null }))));
  assert.deepEqual(done.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(await count("Employee"), before + 1);
});

test("without an accepted offer nobody joins, and someone who did not come leaves nothing behind (BR-3, FR-B11, AC-B3)", opts, async () => {
  const waiting = await sent();
  await refused(join(waiting.id), /expired/i); // nobody answered in time
  const o = await accepted();
  const before = await count("Employee");
  await refused(asHome(() => didNotJoin(omar, o.id, 4, "Early")), /withdraw/i);
  await refused(asHome(() => didNotJoin(on(omar), o.id, 4, " ")), /why/i);
  await asHome(() => didNotJoin(on(omar), o.id, 4, "Took another job"));
  assert.deepEqual([await state(o.id), await count("Employee")], [{ state: "NO_SHOW", employeeId: null }, before]);
  await refused(asHome(() => saveDetails(o.me, o.id, DETAILS)), /reload/i);
});

test("someone who worked here before is suggested, and their old record reopens with its history as it was (FR-B10, AC-B5)", opts, async () => {
  const old = await person("Priya N", {}, "2023-01-01", "old@acme.test");
  await asHome(async () => { await savePrivate(actor(asha), old, 1, { phone: "090000-00077" }); await setLeaving(actor(asha), old, 2, { noticeFrom: null, lastDay: "2025-06-30", reason: "Moved" }); });
  const history = () => d.query(`SELECT * FROM "EmploymentChange" WHERE "employeeId" = '${old}' AND "startsOn" < '2026-01-01' ORDER BY id`);
  const was = await history();
  const o = await accepted();
  await asHome(() => saveDetails(o.me, o.id, { ...DETAILS, phone: "+91 90000 00077", emergencyName: null }));
  const suggested = async (v: Viewer) => asHome(async () => { const { o: offer, j } = await of(o.id); return suggestRehire(v, offer, j); });
  assert.deepEqual((await suggested(on(omar))).found.map((p) => p.id), [old]);
  await refused(join(o.id, { rehireId: manager }), /worked here before/i); // still here
  const before = await count("Employee");
  assert.equal(await join(o.id, { rehireId: old, number: "" }), old);
  assert.equal(await count("Employee"), before);
  assert.deepEqual(await history(), was);
  assert.equal((await d.query(`SELECT 1 FROM "EmploymentPeriod" WHERE "employeeId" = '${old}'`)).length, 2);
  assert.equal((await asHome(() => personOn(old, DAY))).number.startsWith("E-"), true, "the old number stays");
  await asHome(async () => setLeaving(actor(on(asha)), old, (await d.query<{ version: number }>(`SELECT version FROM "Employee" WHERE id = '${old}'`))[0].version, { noticeFrom: null, lastDay: DAY, reason: "Left again" }));
  // The same candidate again: the record they were linked to is the only right one.
  const again = await asHome(() => createOffer(on(omar, "2027-02-01"), actor(on(omar, "2027-02-01")), { candidateId: o.to, driveId: null }, input({ joinOn: "2027-02-10", answerBy: "2027-02-05" })));
  await asHome(async () => { const [h, a] = [on(omar, "2027-02-01"), on(asha, "2027-02-01")]; await submit(h, actor(h), again, 1); await approve(a, actor(a), again, 2); await recordPaper(h, actor(h), again, 3, { file: pdf(), note: "Desk" }); });
  // Their first offer says they joined; once they have left it no longer stands in the way of a new one.
  const first = async (today: string) => (await asHome(() => offersFor(on(omar, today), { candidateId: o.to }))).find((x) => x.id === o.id)!.left;
  assert.deepEqual([await first(DAY), await first("2027-02-01")], [false, true], "DAY is their last day, so they still work here");
  await refused(join(again, {}, on(omar, "2027-02-10")), /worked here before/i);
  assert.equal(await join(again, { rehireId: old }, on(omar, "2027-02-10")), old);
  assert.equal((await asHome(() => filesOf(old))).length, 2, "both sets of papers stay with the person (FR-B13)");
});

test("the appointment letter: made or uploaded by HR, signed by the person with their password, then fixed (FR-B12)", opts, async () => {
  const template = await asHome(() => saveTemplate(actor(asha), null, { name: "Appointment", body: "Dear {{name}},\n\nYou are appointed {{job title}} in {{department}} from {{joining date}}. Pay {{salary}}." }));
  const o = await accepted();
  await refused(asHome(() => setAppointment(omar, o.id, 4, { file: pdf() })), /accepted/i);
  const employee = await join(o.id);
  const hr = on(omar);
  await refused(asHome(async () => setAppointment(hr, o.id, await at(o.id), { templateId: template, typed: {} })), /salary/);
  await asHome(async () => { await setAppointment(hr, o.id, await at(o.id), { file: pdf("first.pdf") }); await setAppointment(hr, o.id, await at(o.id), { templateId: template, typed: { salary: "MADEUPPAY" } }); });
  assert.equal((await d.query(`SELECT 1 FROM "OfferFile" WHERE "offerId" = '${o.id}' AND kind = 'APPOINTMENT'`)).length, 1, "the unsigned one is replaced");
  assert.equal((await d.query(`SELECT 1 FROM "OfferFile" WHERE "offerId" = '${o.id}' AND position('MADEUPPAY'::bytea in data) > 0`)).length, 0);
  // The person now has a sign-in of their own as an employee, and it opens their papers and nobody else's.
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('emp', 'Priya Nair', 'EMPLOYEE', '${hash}', 'emp@acme.test')`);
  await d.query(`UPDATE "Employee" SET "userId" = 'emp' WHERE id = '${employee}'`);
  const emp = await viewer("emp", "EMPLOYEE", DAY);
  const letterId = (await of(o.id)).j.letterId!;
  assert.ok(await asHome(() => openFile(emp, letterId)));
  assert.equal(await asHome(() => openFile(on(meera), letterId)), null, "a manager doesn't see them");
  const sign = (v: Viewer, password = PASSWORD, typedName = "priya nair") => asHome(() => signAppointment(v, o.id, letterId, { typedName, password }));
  await refused(sign(emp, "wrong"), /password/i);
  await refused(sign(emp, PASSWORD, "Someone"), /name/i);
  await refused(sign(on(meera)), /reload/i);
  await sign(emp);
  await sign(emp); // pressed twice
  const passwords = async () => (await asHome(async () => offerHistory((await findOffer(hr, o.id))!))).filter((l) => l.text === "Gave them a new password").length;
  const known = await passwords();
  await asHome(async () => giveSignIns(actor(hr), [await personOn(employee, DAY)], true));
  assert.equal(await passwords(), known + 1, "whoever could have signed for them is on the record, beside the signature");
  const [{ j }, papers] = [await of(o.id), await asHome(() => filesOf(employee))];
  assert.ok(j.signedId && j.signedName === "priya nair");
  assert.deepEqual(papers[0].files.map((f) => f.kind).sort(), ["APPOINTMENT", "APPOINTMENT_SIGNED", "LETTER", "SIGNED"]);
  await refused(asHome(async () => setAppointment(hr, o.id, await at(o.id), { file: pdf() })), /signed/i);
  const paper = await accepted();
  await join(paper.id);
  await asHome(async () => recordAppointment(hr, paper.id, await at(paper.id), pdf("paper.pdf")));
  assert.ok((await of(paper.id)).j.recordedById);
});

test("after Joined access follows where the person is, never their own record, and their sign-in can be given (FR-B14, BR-5)", opts, async () => {
  const o = await accepted({ locationId: "pune" });
  const id = await join(o.id, { workEmail: `${o.to}@personal.test` });
  assert.ok(await asHome(() => findOffer(on(pune), o.id)));
  const behind = (await asHome(() => behindOffer([o.to]))).get(o.to)!;
  assert.deepEqual([pune, omar, none].map((v) => mayChangeSignIn(v, behind)), [true, true, false], "a new password would open their letter, also after they joined");
  const other = await person("Someone Else", { LOCATION: "pune" }, "2024-01-01", null);
  await d.query(`UPDATE "Employee" SET "workEmail" = NULL WHERE id = '${other}'`);
  assert.ok(await asHome(() => linkSignIn(actor(on(omar)), id, o.to)), "their candidate account becomes their sign-in");
  const self = await viewer(o.to, "CANDIDATE", DAY);
  assert.equal(self.employeeId, id);
  assert.equal((await asHome(async () => giveSignIns(actor(on(omar)), [await personOn(id, DAY)], true))).length, 1);
  const NEXT = "2027-01-13";
  await asHome(async () => changeValues(actor(on(omar)), id, (await d.query<{ version: number }>(`SELECT version FROM "Employee" WHERE id = '${id}'`))[0].version, { values: { LOCATION: "blr" }, startsOn: NEXT, reason: "Moved" }));
  assert.equal(await asHome(() => findOffer(on(pune, NEXT), o.id)), null, "they moved away");
  const list = async (v: Viewer) => (await asHome(() => listOffers(v, { q: "", state: "JOINED", page: 1 }))).rows.some((r) => r.id === o.id);
  assert.deepEqual([await list(on(pune, NEXT)), await list(on(omar, NEXT))], [false, true]);
  const own: Viewer = { ...on(omar), selves: [id] };
  assert.equal(await asHome(() => findOffer(own, o.id)), null, "HR never opens their own");
  assert.equal(await list(own), false);
});

test("the Joining page says who is due, what is missing and what is late, for the places this HR looks after (FR-B7)", opts, async () => {
  const o = await accepted({ name: "Zoya Listed", locationId: "pune", joinOn: "2027-03-01", answerBy: "2027-01-05" });
  await asHome(async () => { await saveDetails(o.me, o.id, DETAILS); await addDocument(o.me, o.id, "photo-id", pdf()); });
  await asHome(async () => saveTask(omar, o.id, await at(o.id), null, { name: "Seat", owner: "HR", ownerId: null, days: -10 }));
  const rows = async (v: Viewer, q = "zoya", show: "due" | "letters" = "due") => (await asHome(() => listJoining(v, { q, show, page: 1 }))).rows;
  assert.equal((await rows(on(none))).length, 0);
  const [r] = await rows(on(pune, "2027-02-25"));
  assert.deepEqual([r.id, r.joinOn, r.details, r.documents, r.toCheck, r.late, r.hold, r.stale], [o.id, "2027-03-01", false, 2, 1, 1, false, false]);
  const all = await rows(omar, "");
  assert.deepEqual(all.map((x) => x.joinOn), all.map((x) => x.joinOn).toSorted(), "soonest first");
  await join(o.id, {}, on(omar, "2027-03-01"));
  assert.equal((await rows(on(pune, "2027-03-01"))).length, 0);
  assert.equal((await rows(on(pune, "2027-03-01"), "zoya", "letters"))[0].letter, "none");
});

test("ready to join: only once nothing before or on the first day is missing, unchecked, held or late (hiring-plan FR-A6)", opts, async () => {
  const o = await accepted({ name: "Uma Ready", joinOn: "2027-04-01", answerBy: "2027-01-05" });
  const ready = async () => { const [r] = (await asHome(() => listJoining(on(omar), { q: "uma ready", show: "due", page: 1 }))).rows; const { o: x, j } = await of(o.id); assert.equal(readyToJoin(j) && !(await asHome(() => staleTerms(x, j.joinOn))).length, r.ready, "the list and the page agree"); return r.ready; };
  assert.equal(await ready(), false);
  await asHome(() => saveDetails(o.me, o.id, DETAILS));
  assert.equal(await ready(), false, "documents are missing");
  for (const ask of (await of(o.id)).j.documents) await asHome(() => addDocument(o.me, o.id, ask.id, pdf()));
  assert.equal(await ready(), false, "nobody has looked at them");
  for (const f of (await of(o.id)).j.files) await asHome(async () => review(omar, o.id, await at(o.id), f.id, null));
  for (const t of (await of(o.id)).j.tasks) await asHome(async () => removeTask(omar, o.id, await at(o.id), t.id));
  await asHome(async () => saveTask(omar, o.id, await at(o.id), null, { name: "After a week", owner: "HR", ownerId: null, days: 7 }));
  assert.equal(await ready(), true, "a task for later is not in the way");
  await asHome(async () => saveTask(omar, o.id, await at(o.id), null, { name: "Seat", owner: "HR", ownerId: null, days: 0 }));
  assert.equal(await ready(), false);
  const seat = (await of(o.id)).j.tasks.find((t) => t.name === "Seat")!;
  await asHome(() => tickTask(omar, seat.id, true));
  assert.equal(await ready(), true);
  for (const [check, is] of [["IN_PROGRESS", false], ["CONCERN", false], ["CLEAR", true]] as const) { await asHome(async () => setCheck(omar, o.id, await at(o.id), { check, note: "" })); assert.equal(await ready(), is, check); }
  await asHome(async () => setHold(omar, o.id, await at(o.id), "Wait"));
  assert.equal(await ready(), false);
});

test("a new version accepted later starts from its own date, and what was already sent stays", opts, async () => {
  const o = await accepted();
  await asHome(async () => { await saveDetails(o.me, o.id, DETAILS); await moveDate(omar, o.id, 4, { joinOn: "2027-01-15", reason: "Travel" }); });
  await asHome(() => revise(omar, actor(omar), o.id, 5, input({ joinOn: "2027-02-01", title: "Lead" })));
  assert.equal(await asHome(() => myJoining(o.me)), null, "not while it is being changed");
  await asHome(async () => { await submit(omar, actor(omar), o.id, 6); await approve(asha, actor(asha), o.id, 7); await recordPaper(omar, actor(omar), o.id, 8, { file: pdf(), note: "Desk" }); });
  const { j } = await of(o.id);
  assert.deepEqual([j.joinOn, j.moveReason, j.details.phone], ["2027-02-01", null, DETAILS.phone]);
});

test("30 days after they did not join, their documents and details are gone; an employee's never are (AC-B7, BR-8)", opts, async () => {
  const [gone, stays] = [await accepted(), await accepted()];
  for (const o of [gone, stays]) await asHome(async () => { await saveDetails(o.me, o.id, DETAILS); await addDocument(o.me, o.id, "photo-id", pdf()); });
  await join(stays.id);
  await asHome(() => didNotJoin(on(omar), gone.id, 4, "No news"));
  await d.query(`UPDATE "Offer" SET "endedAt" = '2027-01-12 10:00' WHERE id IN ('${gone.id}', '${stays.id}')`);
  const kept = async (id: string) => [(await d.query(`SELECT 1 FROM "Joining" WHERE "offerId" = '${id}'`)).length, (await d.query(`SELECT 1 FROM "OfferFile" WHERE "offerId" = '${id}' AND kind = 'DOCUMENT' AND data IS NOT NULL`)).length];
  await asHome(() => purgeOffers("2027-02-10"));
  assert.deepEqual(await kept(gone.id), [1, 1], "29 days");
  await asHome(async () => { await purgeOffers("2027-02-11"); await purgeOffers("2027-02-11"); });
  assert.deepEqual([await kept(gone.id), await kept(stays.id)], [[0, 0], [1, 1]]);
  await asHome(() => purgeOffers("2029-01-01"));
  assert.deepEqual(await kept(stays.id), [1, 1]);
  assert.equal((await state(stays.id)).state, "JOINED");
});

test("an old number is matched as typed: % and _ are not wildcards", opts, async () => {
  const id = await person("Wild Card");
  await d.query(`UPDATE "Employee" SET number = 'EMPX1' WHERE id = '${id}'`);
  assert.deepEqual(await asHome(() => Promise.all(["empx1", "EMP_1", "%"].map(leaver))), [id, "none", "none"]);
});

test("a template that uses what the record doesn't have is refused in words that help", opts, async () => {
  const template = await asHome(() => saveTemplate(actor(asha), null, { name: "Meant for offers", body: "Dear {{name}}, sign by {{last day to answer}}. Pay {{salary}}." }));
  const o = await accepted();
  await join(o.id);
  await refused(asHome(async () => setAppointment(on(omar), o.id, await at(o.id), { templateId: template, typed: { salary: "x" } })), /uses last day to answer.*choose another template/i);
});

test("after they joined, late tasks and documents to check still show, and those people come first (FR-B7)", opts, async () => {
  const [quiet, busy] = [await accepted({ name: "Yuvi Quiet" }), await accepted({ name: "Yuvi Busy" })];
  await d.query(`UPDATE "JoiningTask" k SET "doneAt" = now(), "doneById" = 'omar' FROM "Joining" j WHERE j.id = k."joiningId" AND j."offerId" IN ('${quiet.id}', '${busy.id}')`); // whatever the list held by now
  await asHome(async () => { await addDocument(busy.me, busy.id, "photo-id", pdf()); await saveTask(omar, busy.id, await at(busy.id), null, { name: "First review", owner: "HR", ownerId: null, days: 30 }); });
  for (const o of [busy, quiet]) { await join(o.id); await asHome(async () => recordAppointment(on(omar), o.id, await at(o.id), pdf("paper.pdf"))); }
  await d.query(`UPDATE "Joining" SET "joinOn" = "joinOn" - 5 WHERE "offerId" = '${busy.id}'`); // so the date alone would put them last
  const { rows } = await asHome(() => listJoining(on(omar, "2027-03-01"), { q: "yuvi", show: "letters", page: 1 }));
  assert.deepEqual(rows.map((r) => [r.id, r.letter, r.late, r.toCheck]), [[busy.id, "signed", 1, 1], [quiet.id, "signed", 0, 0]]);
});

test("an offer accepted while the release before this one was still serving gets its joining from the hourly job", opts, async () => {
  const o = await accepted();
  await d.query(`DELETE FROM "Joining" WHERE "offerId" = '${o.id}'`);
  await asHome(async () => { await purgeOffers(TODAY); await purgeOffers(TODAY); });
  const j = (await asHome(() => myJoining(o.me)))!;
  assert.deepEqual([j?.joinOn, j?.documents.length > 0], [DAY, true]);
});

test("HR who may not see someone's old record learns that there is one, not whose number it is", opts, async () => {
  const old = await person("Hidden Leaver", {}, "2023-01-01", "hidden@acme.test"); // in blr, out of pune's places
  await asHome(() => setLeaving(actor(asha), old, 1, { noticeFrom: null, lastDay: "2025-06-30", reason: "Moved" }));
  const o = await accepted({ locationId: "pune" });
  await d.query(`UPDATE "Employee" SET "candidateId" = '${o.to}' WHERE id = '${old}'`);
  const said = await join(o.id, {}, on(pune)).then(() => "", (e: Error) => e.message);
  assert.match(said, /worked here before.*Company Admin/);
  assert.doesNotMatch(said, /Hidden|E-/);
  await refused(join(o.id), /as E-\d+ · Hidden Leaver/);
});
