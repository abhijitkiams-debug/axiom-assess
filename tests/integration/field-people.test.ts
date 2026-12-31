// field-hiring FR-A5 to FR-A8, FR-A11, BR-3 (AC-1, AC-4, AC-5): people in a mandate, moving in by the last detail, the phone somebody already has, the picture, and exceptions.
import { savePay } from "../../src/lib/field/pay";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { answerException, askException, listExceptions } from "../../src/lib/field/exceptions";
import { switchField } from "../../src/lib/field/lists";
import { assignMandates, holdMandate } from "../../src/lib/field/mandates";
import { decidePerson, lastSalary, peopleIn, personFor, savePerson, type PersonInput, type Saved } from "../../src/lib/field/people";
import { decideInOpening, matchAccounts, moveIn } from "../../src/lib/openings/deciding";
import { approve, submit } from "../../src/lib/offers/offers";
import { viewerFor } from "../../src/lib/people/access";
import { holdOpening } from "../../src/lib/openings/openings";
import { fieldBasics, mandate, someone } from "../helpers/field";
import { asHome, peopleDb, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY = "f".repeat(64);
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const HEMA = { id: "hema", role: "HR" } as const, RAVI = { id: "ravi", role: "RECRUITER" } as const, SARA = { id: "sara", role: "RECRUITER" } as const, ADMIN = { id: "admin", role: "SUPER_ADMIN" } as const;
type U = typeof HEMA | typeof RAVI | typeof SARA | typeof ADMIN;
let n = 0;
const x = (y: Partial<PersonInput> = {}): PersonInput => ({ key: `k${++n}`.padEnd(20, "k"), agreed: true, name: "Asha Rao", phone: `98200${String(n).padStart(5, "0")}`, email: `p${n}@example.test`, stateId: "mh", city: "Thane", birthDate: "1998-02-03", education: "GRADUATE", dra: "CERTIFIED", draNumber: "D-1", monthsAll: 30, monthsCollections: 12, lastOrg: "", lastOrgType: null, experience: null, salary: null, agencyId: null, ...y });
const save = async (u: U, m: string, id: string | null, y: PersonInput, today = TODAY): Promise<Saved> => { const r = await savePerson(u, m, id, y, today); if ("known" in r) throw new Error(`known: ${r.known.join()}`); return r; };
before(async () => { if (hasTestDb) { d = await peopleDb(); await fieldBasics(d.query); await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('hema', true, '{}', '{}', 'admin', now())`); await asHome(async () => { await switchField({ id: "admin", today: TODAY }, true); }); } });
after(async () => { await d?.close(); });

test("half-filled it waits in Sourcing; the save with the last detail moves them into round 1 and shows the password once", opts, () => asHome(async () => {
  const m = await mandate(), half = x({ email: "", birthDate: null });
  const a = await save(RAVI, m, null, half);
  assert.deepEqual([a.movedIn, a.missing], [null, ["email", "birthDate"]]);
  assert.equal((await personFor(RAVI, m, a.id, TODAY))!.stage, "SOURCING");
  const b = await save(RAVI, m, a.id, { ...half, email: "Asha.R@Example.test", birthDate: "1998-02-03" });
  assert.ok(b.movedIn?.password);
  const p = (await personFor(RAVI, m, a.id, TODAY))!;
  assert.deepEqual([p.stage, p.round?.title, p.age, p.broughtBy], ["ROUND", "Round 1", 28, "Ravi"]);
  assert.equal((await save(RAVI, m, a.id, { ...half, email: "asha.r@example.test", birthDate: "1998-02-03", city: "Pune" })).movedIn, null);
  await refused(save(RAVI, m, a.id, { ...half, email: "asha.r@example.test", birthDate: null }), /date of birth/i);
}));

test("what it can't be", opts, () => asHome(async () => {
  const m = await mandate();
  for (const [y, why] of [
    [{ name: " " }, /name/], [{ phone: "abc" }, /phone/], [{ email: "abc" }, /email/], [{ phone: "", email: "" }, /phone number or an email/], [{ agreed: false }, /agreed/], [{ birthDate: "2015-01-01" }, /18/], [{ birthDate: "x" }, /date/],
    [{ stateId: "mumbai" }, /state/], [{ education: "PHD?" }, /education/], [{ monthsAll: 6, monthsCollections: 12 }, /collections/], [{ monthsAll: 721 }, /years/], [{ salary: "12a" }, /salary/], [{ agencyId: "abank" }, /agency/], [{ lastOrgType: "SHOP" }, /organisation/],
  ] as const) await refused(savePerson(HEMA, m, null, x(y as never), TODAY), why);
  assert.equal((await peopleIn(HEMA, m, TODAY, {}))!.total, 0);
}));

test("only in their own mandate; reassigned, it is gone for one and there for the other", opts, () => asHome(async () => {
  const m = await mandate(), other = await mandate({ assigneeId: "sara" }), { id } = await save(RAVI, m, null, x());
  await refused(savePerson(RAVI, other, null, x(), TODAY), /not found/);
  await refused(savePerson(RAVI, other, id, x(), TODAY), /not found/);
  await refused(savePerson(SARA, other, id, x(), TODAY), /not found/);
  await refused(savePerson({ id: "neha", role: "INTERVIEWER" }, m, null, x(), TODAY), /not found/);
  assert.equal(await personFor(SARA, m, id, TODAY), null);
  assert.equal(await personFor(SARA, other, id, TODAY), null);
  assert.equal(await peopleIn(SARA, m, TODAY, {}), null);
  await assignMandates({ id: "hema", today: TODAY }, [m], "sara");
  assert.equal(await personFor(RAVI, m, id, TODAY), null);
  assert.ok(await personFor(SARA, m, id, TODAY));
  await refused(decidePerson(RAVI, m, id, { reason: "SKILLS", note: "" }, TODAY), /not found/);
  await refused(askException(RAVI, m, id, "TIME:ROUND", "More time", TODAY), /not found/);
}));

test("the last salary: saved by a recruiter, read by HR alone, each time logged, sealed in the database", opts, () => asHome(async () => {
  const m = await mandate(), { id } = await save(RAVI, m, null, x({ salary: "18500" }));
  assert.equal((await personFor(RAVI, m, id, TODAY))!.hasSalary, true);
  assert.doesNotMatch(JSON.stringify(await personFor(HEMA, m, id, TODAY)), /18500/);
  assert.doesNotMatch((await prisma.fieldDetail.findUniqueOrThrow({ where: { applicationId: id } })).salary!, /18500/);
  await refused(lastSalary(RAVI, m, id), /HR/);
  assert.equal(await lastSalary(HEMA, m, id), 18500);
  assert.equal(await prisma.auditLog.count({ where: { action: "field.salary", entityId: id } }), 1);
  assert.doesNotMatch(JSON.stringify(await prisma.auditLog.findMany()), /18500/);
  // Only HR who may see the offer (D8).
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('nohr', 'No', 'HR', 'x'), ('blrhr', 'Blr', 'HR', 'x')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('blrhr', false, '{}', '{blr}', 'admin', now())`);
  for (const who of ["nohr", "blrhr"]) await refused(lastSalary({ id: who, role: "HR" }, m, id), /offers/);
  assert.equal(await prisma.auditLog.count({ where: { action: "field.salary", entityId: id } }), 1);
}));

test("a password a recruiter was shown opens no offer, and no later job", opts, () => asHome(async () => {
  const m = await mandate(), y = x({ email: "mine@example.test" }), { id } = await save(RAVI, m, null, y);
  const { userId } = await prisma.application.findUniqueOrThrow({ where: { id } }), user = () => prisma.user.findUniqueOrThrow({ where: { id: userId! } });
  // Whoever it was signed in and chose a password of their own.
  const chosen = await prisma.user.update({ where: { id: userId! }, data: { mustChangePassword: false, passwordHash: "chosen", lastLoginAt: new Date() } });
  const two = await someone(await mandate(), { email: "mine@example.test" });
  const [match] = await matchAccounts([`${two}a`]);
  assert.deepEqual([match.found, match.unproven], ["candidate", true], "HR gives a new one before another application goes on it");

  await prisma.roundDecision.createMany({ data: [1, 2].map((r) => ({ roundId: `${m}r${r}`, userId: userId!, decision: "PASS", decidedById: "hema" })) });
  const offer = await sent(m, userId!);
  const after = await user();
  assert.deepEqual([after.mustChangePassword, after.passwordHash === chosen.passwordHash], [true, false]);
  assert.ok(after.passwordChangedAt! > (chosen.passwordChangedAt ?? new Date(0)), "whoever was signed in is signed out");
  assert.ok(offer);

  // One HR gave since is the person's own.
  await prisma.auditLog.create({ data: { actorId: "hema", action: "reset-password", entity: "user", entityId: userId! } });
  assert.equal((await matchAccounts([`${two}a`]))[0].unproven, false);
  const h = await mandate(), kept = await save(HEMA, h, null, x()), own = (await prisma.application.findUniqueOrThrow({ where: { id: kept.id } })).userId!;
  await prisma.user.update({ where: { id: own }, data: { mustChangePassword: false, passwordHash: "own" } });
  await prisma.roundDecision.createMany({ data: [1, 2].map((r) => ({ roundId: `${h}r${r}`, userId: own, decision: "PASS", decidedById: "hema" })) });
  await sent(h, own);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: own } })).passwordHash, "own", "added by HR, as before");
}));
/** An offer from HR, approved by a Company Admin. */
async function sent(m: string, userId: string) {
  const [hema, admin] = await Promise.all([viewerFor({ id: "hema", role: "HR", email: null }, TODAY), viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, TODAY)]), by = (id: string) => ({ id, today: TODAY });
  const id = await prisma.offer.create({ data: { candidateId: userId, driveId: m, versions: { create: { number: 1, name: "Asha Rao", title: "Field officer", entityId: "acme", locationId: "pune", employmentType: "PERMANENT", joinOn: new Date("2027-01-20"), editorIds: ["hema"] } }, answerBy: new Date("2027-01-10") } }).then((o) => o.id);
  const file = await prisma.offerFile.create({ data: { offerId: id, kind: "LETTER", name: "l.pdf", type: "pdf", size: 1, sha256: "x", data: Buffer.from("x"), createdById: "hema" } });
  await prisma.offerVersion.updateMany({ where: { offerId: id }, data: { letterId: file.id } });
  await savePay(hema, id, 1, { base: 15000, variable: 0, pf: null, tds: null, fee: null }); // no approval without one (release 25)
  await submit(hema, by("hema"), id, (await prisma.offer.findUniqueOrThrow({ where: { id } })).revision);
  await approve(admin, by("admin"), id, (await prisma.offer.findUniqueOrThrow({ where: { id } })).revision);
  return id;
}

test("on hold nobody is added, moved in or passed; what is typed is kept", opts, () => asHome(async () => {
  const m = await mandate(), half = x({ birthDate: null }), a = await save(RAVI, m, null, half), b = await save(RAVI, m, null, x());
  await holdMandate({ id: "hema", today: TODAY }, m, true);
  await refused(savePerson(RAVI, m, null, x(), TODAY), /on hold/);
  await refused(savePerson(HEMA, m, null, x(), TODAY), /on hold/);
  const c = await save(RAVI, m, a.id, { ...half, birthDate: "1998-02-03" });
  assert.equal(c.movedIn, null);
  assert.match(c.waits!, /on hold/);
  await refused(decidePerson(RAVI, m, b.id, "PASS", TODAY), /on hold/);
  await holdMandate({ id: "hema", today: TODAY }, m, false);
  assert.ok((await save(RAVI, m, a.id, { ...half, birthDate: "1998-02-03" })).movedIn);
}));

test("with every place filled, what is typed is kept and nobody moves in until a place is open", opts, () => asHome(async () => {
  const m = await mandate(), half = x({ birthDate: null }), a = await save(RAVI, m, null, half), b = await save(RAVI, m, null, x()), { openingId } = await prisma.mandate.findUniqueOrThrow({ where: { id: m } });
  await prisma.opening.update({ where: { id: openingId }, data: { places: 1 } });
  const offer = await prisma.offer.create({ data: { candidateId: (await prisma.application.findUniqueOrThrow({ where: { id: b.id } })).userId! } });
  await prisma.firstVisit.create({ data: { offerId: offer.id, mandateId: m, on: new Date(TODAY), caseNumber: "C-1", recordedById: "hema" } });
  const c = await save(RAVI, m, a.id, { ...half, birthDate: "1998-02-03" });
  assert.deepEqual([c.movedIn, c.missing], [null, []]);
  assert.match(c.waits!, /filled/);
  await prisma.firstVisit.delete({ where: { offerId: offer.id } });
  assert.ok((await save(RAVI, m, a.id, { ...half, birthDate: "1998-02-03" })).movedIn);
}));

test("HR's own page moves nobody in who lacks a detail that is needed", opts, () => asHome(async () => {
  const m = await mandate(), { id } = await save(RAVI, m, null, x({ birthDate: null }));
  const r = await moveIn({ id: "hema", today: TODAY }, `${m}o`, [{ id }]);
  assert.deepEqual(r.moved, []);
  assert.match(r.failed[0].why, /date of birth/);
}));

test("reassigned at the same moment, the one who had it writes nothing", opts, () => asHome(async () => {
  const m = await mandate(), { id } = await save(RAVI, m, null, x({ email: "" }));
  let free = () => {};
  const held = new Promise<void>((r) => (free = r)), ready = new Promise<void>((started) => void prisma.$transaction(async (tx) => { await holdOpening(tx, `${m}o`); started(); await held; }, { timeout: 20_000 }));
  await ready;
  const late = decidePerson(RAVI, m, id, "PASS", TODAY).then(() => "done", (e: Error) => e.message);
  await new Promise((r) => setTimeout(r, 300)); // it has read the mandate, and waits for the job
  await assignMandates({ id: "hema", today: TODAY }, [m], "sara");
  free();
  assert.match(await late, /Mandate not found/);
}));

test("the same phone: a recruiter is told only that it is known; HR sees who, and may say it is a family's", opts, () => asHome(async () => {
  const m = await mandate(), other = await mandate({ assigneeId: "sara" });
  await save(SARA, other, null, x({ name: "Known One", phone: "+91 98111 22233" }));
  const same = x({ phone: "09811122233" });
  await assert.rejects(savePerson(RAVI, m, null, same, TODAY), (e: Error) => /Already known. HR can tell you more/.test(e.message) && !/Known One/.test(e.message));
  await assert.rejects(savePerson(SARA, other, null, x({ phone: "9811122233" }), TODAY), /Known One/);
  const asked = await savePerson(HEMA, m, null, same, TODAY);
  assert.ok("known" in asked && /Known One, in M-/.test(asked.known[0]));
  const a = await save(HEMA, m, null, { ...same, phoneOk: true });
  assert.ok(a.movedIn);
  await save(RAVI, m, a.id, { ...same, city: "Nashik" }); // not asked again while the phone stays
  assert.equal(await prisma.auditLog.count({ where: { action: "field.person.phone", entityId: a.id } }), 1);
  await prisma.employee.create({ data: { id: "emp", number: "E1", name: "Emp Loyee", workEmail: "emp@example.test", private: { create: { phone: "98-111-00000" } } } });
  await assert.rejects(savePerson(RAVI, m, null, x({ phone: "9811100000" }), TODAY), /Already known/);
  const emp = await savePerson(HEMA, m, null, x({ phone: "9811100000" }), TODAY);
  assert.ok("known" in emp && /Emp Loyee, employee E1/.test(emp.known[0]));
}));

test("asking about phones has a limit", opts, () => asHome(async () => {
  const m = await mandate({ assigneeId: "sara" });
  await d.query(`INSERT INTO "RateLimit"(key, n, "resetAt") VALUES ('field-phone:sara', 1000, now() + interval '1 hour') ON CONFLICT (key) DO UPDATE SET n = 1000`);
  await refused(savePerson(SARA, m, null, x(), TODAY), /Too many/);
  const y = x({ birthDate: null }), { id } = await save(HEMA, m, null, y);
  await refused(savePerson(SARA, m, id, { ...y, email: "try@example.test" }, TODAY), /Too many/);
  await save(SARA, m, id, { ...y, city: "Pune" }); // nothing new to look up
  await d.query(`UPDATE "RateLimit" SET n = 0 WHERE key = 'field-phone:sara'`);
}));

test("an email with an account: saved, and HR confirms it is them; one of someone who works here never enters", opts, () => asHome(async () => {
  const m = await mandate(), two = await mandate();
  const first = x({ name: "Twice", email: "twice@example.test" }), one = await save(RAVI, m, null, first);
  assert.ok(one.movedIn);
  const again = { ...first, key: "z".repeat(20), phone: "9700000001" }, b = await save(RAVI, two, null, again);
  assert.equal(b.movedIn, null);
  assert.match(b.waits!, /HR/);
  assert.doesNotMatch(JSON.stringify(b), /Twice/);
  const c = await save(HEMA, two, b.id, again);
  assert.ok(c.account?.id);
  assert.ok((await save(RAVI, two, b.id, { ...again, accountId: c.account.id })).movedIn === null, "a recruiter can't confirm it");
  const done = await save(HEMA, two, b.id, { ...again, accountId: c.account.id });
  assert.ok(done.movedIn!.password, "a recruiter saw the first one, so HR gives a new one");
  const staff = await save(RAVI, m, null, x({ email: "neha@example.test" }));
  assert.equal(staff.movedIn, null);
  assert.ok(staff.waits);
}));

test("in the rounds only HR changes the name and email, and the account goes with it", opts, () => asHome(async () => {
  const m = await mandate(), y = x(), { id } = await save(RAVI, m, null, y);
  await refused(savePerson(RAVI, m, id, { ...y, email: "mine@example.test" }, TODAY), /only HR/i);
  await refused(savePerson(RAVI, m, id, { ...y, name: "Someone Else" }, TODAY), /only HR/i);
  await refused(savePerson(HEMA, m, id, { ...y, email: "neha@example.test" }, TODAY), /belongs to another/);
  await save(HEMA, m, id, { ...y, email: "Right@example.test", name: "Asha R", phone: "9700000002" });
  const a = await prisma.application.findUniqueOrThrow({ where: { id }, include: { user: { include: { profile: true } } } });
  assert.deepEqual([a.email, a.user!.email, a.user!.name, a.user!.profile!.phone], ["Right@example.test", "right@example.test", "Asha R", "9700000002"]);
}));

test("two at once: one person, moved in once", opts, () => asHome(async () => {
  const m = await mandate(), y = x();
  const [a, b] = await Promise.all([save(RAVI, m, null, y), save(RAVI, m, null, y)]);
  assert.equal(a.id, b.id);
  assert.equal([a, b].filter((r) => r.movedIn).length, 1);
}));

const picture = async (roundId: string, id: string, at = "2026-12-20T06:00:00Z") => {
  const { userId } = await prisma.application.findUniqueOrThrow({ where: { id } });
  await prisma.interviewBooking.create({ data: { roundId, studentId: userId!, interviewerId: "neha", startsAt: new Date(at), minutes: 30, createdById: "hema", status: "DONE", proof: { create: { type: "jpg", size: 1, data: Buffer.from("x"), createdAt: new Date(new Date(at).getTime() + 60_000) } } } });
};
test("a pass needs the picture, for the recruiter and on HR's own page; turning down needs a reason", opts, () => asHome(async () => {
  const m = await mandate(), y = x(), { id } = await save(RAVI, m, null, y);
  await refused(decidePerson(RAVI, m, id, "PASS", TODAY), /picture/);
  const { userId } = await prisma.application.findUniqueOrThrow({ where: { id } });
  await refused(prisma.$transaction(async (tx) => decideInOpening(tx, { id: "hema", today: TODAY }, await holdOpening(tx, `${m}o`), { roundId: `${m}r1`, userIds: [userId!], decision: "PASS" })), /picture/);
  await picture(`${m}r1`, id);
  await decidePerson(RAVI, m, id, "PASS", TODAY);
  const p = (await personFor(RAVI, m, id, TODAY))!;
  assert.deepEqual([p.stage, p.round?.title, p.rounds.map((r) => r.result)], ["ROUND", "Round 2", ["PASS", null]]);
  await refused(decidePerson(RAVI, m, id, { reason: "BAD", note: "" }, TODAY), /reason/);
  await decidePerson(RAVI, m, id, { reason: "NO_REPLY", note: "Never came" }, TODAY);
  const out = (await personFor(RAVI, m, id, TODAY))!;
  assert.deepEqual([out.stage, out.reason, out.note], ["OUT", "NO_REPLY", null]);
  assert.equal((await personFor(HEMA, m, id, TODAY))!.note, "Never came");
  await refused(savePerson(RAVI, m, id, y, TODAY), /turned down/);
}));

test("no pass in Sourcing, and nothing in a cancelled mandate", opts, () => asHome(async () => {
  const m = await mandate(), { id } = await save(RAVI, m, null, x({ email: "" }));
  await refused(decidePerson(RAVI, m, id, "PASS", TODAY), /round/);
  await prisma.opening.update({ where: { id: `${m}o` }, data: { state: "CLOSED", closedAt: new Date() } });
  await refused(savePerson(RAVI, m, null, x(), TODAY), /cancelled/);
  await refused(decidePerson(RAVI, m, id, { reason: "SKILLS", note: "" }, TODAY), /cancelled/);
}));

test("the list: by stage, who is late, a name or phone, a page at a time", opts, () => asHome(async () => {
  const m = await mandate(), late = await someone(m, { created: "2026-12-01T06:00:00Z" });
  await save(RAVI, m, null, x({ name: "Bina" }));
  const all = (await peopleIn(RAVI, m, TODAY, {}))!;
  assert.deepEqual([all.total, all.rows[0].id, all.rows[0].lateBy > 0], [2, `${late}a`, true]);
  assert.deepEqual((await peopleIn(RAVI, m, TODAY, { stage: "ROUND" }))!.rows.map((r) => [r.name, r.round]), [["Bina", "Round 1"]]);
  assert.equal((await peopleIn(RAVI, m, TODAY, { q: "bin" }))!.total, 1);
  assert.equal((await peopleIn(RAVI, m, TODAY, { page: 2 }))!.rows.length, 0);
}));

test("a missing detail excepted for a day: they go on until then, and the day after they don't", opts, () => asHome(async () => {
  const m = await mandate(), y = x({ birthDate: null }), { id } = await save(RAVI, m, null, y), other = x({ birthDate: null }), two = await save(RAVI, m, null, other);
  for (const [rule, why] of [["FIELD:phone", /can't be asked/], ["FIELD:email", /can't be asked/], ["CONSENT", /can't be asked/], ["FIELD:city", /isn't missing/], ["TIME:OFFER", /stage/], [`PICTURE:${m}r1`, /round/]] as const)
    await refused(askException(RAVI, m, id, rule, "why", TODAY), why);
  await refused(askException(RAVI, m, id, "FIELD:birthDate", " ", TODAY), /why/i);
  const e = await askException(RAVI, m, id, "FIELD:birthDate", "The paper comes on Monday", TODAY);
  await refused(askException(RAVI, m, id, "FIELD:birthDate", "Again", TODAY), /already/i);
  await refused(answerException(RAVI, e, { yes: true, until: "2026-12-28", note: "" }, TODAY), /HR/);
  await refused(answerException(HEMA, e, { yes: true, until: "2026-12-24", note: "" }, TODAY), /today or later/);
  assert.equal((await save(RAVI, m, id, y)).movedIn, null);
  await answerException(HEMA, e, { yes: true, until: "2026-12-28", note: "Only this once" }, TODAY);
  await refused(answerException(HEMA, e, { yes: false, until: null, note: "" }, TODAY), /answered/);
  assert.equal((await save(RAVI, m, two.id, other, "2026-12-28")).movedIn, null, "another person");
  assert.equal((await save(RAVI, m, id, y, "2026-12-29")).movedIn, null, "the day after");
  assert.ok((await save(RAVI, m, id, y, "2026-12-28")).movedIn, "the last day");
}));

test("nobody answers their own; more time and a missing picture; who sees which", opts, () => asHome(async () => {
  const m = await mandate(), { id } = await save(RAVI, m, null, x());
  const own = await askException(HEMA, m, id, "TIME:ROUND", "Holiday", TODAY);
  await refused(answerException(HEMA, own, { yes: true, until: TODAY, note: "" }, TODAY), /your own/i);
  await answerException(ADMIN, own, { yes: false, until: null, note: "No" }, TODAY);
  const e = await askException(RAVI, m, id, `PICTURE:${m}r1`, "The phone broke", TODAY);
  const list = async (u: U) => (await listExceptions(u, TODAY))!.filter((r) => r.mandateId === m);
  assert.deepEqual((await list(HEMA)).map((r) => [r.what, r.state]), [["No picture of Round 1", "ASKED"], ["More time in the rounds", "NO"]]);
  assert.equal((await list(RAVI)).length, 2);
  assert.equal((await list(SARA)).length, 0);
  await answerException(HEMA, e, { yes: true, until: TODAY, note: "" }, TODAY);
  await refused(decidePerson(RAVI, m, id, "PASS", "2026-12-26"), /picture/);
  await decidePerson(RAVI, m, id, "PASS", TODAY);
  await refused(decidePerson(RAVI, m, id, "PASS", TODAY), /picture/); // round 2 is another rule
}));
