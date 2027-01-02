// employee-profile tasks 3 to 7 and 12 (FR-7 to FR-12, BR-1 to BR-7, AC-3, AC-5, AC-6): the company's list, the yes, papers, the two numbers, and who owes what.
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { papersOf, saveNumbers, sayYes } from "../../src/lib/field/papers";
import { JPEG, withPart } from "../fixtures/photo";
import { checked } from "../../src/lib/offers/files";
import { viewerFor } from "../../src/lib/people/access";
import { saveAbout } from "../../src/lib/people/about";
import { contact, moreFrom } from "../../src/lib/people/form";
import { savePaperAsk, savePaperWords, staffPapers, switchPapers, TO_BEGIN_WITH } from "../../src/lib/people/paper-list";
import { addStaffPaper, agree, agreedOnPaper, answerStaffPaper, openStaffNumbers, openStaffPaper, papersOfStaff, saveStaffNumbers, takeBack, takeOffPaper, whoOwes } from "../../src/lib/people/papers";
import type { SessionUser } from "../../src/lib/session";
import { came, fieldBasics } from "../helpers/field";
import { AADHAAR, as, BOSS, chosen, HR, jpg, papersOn } from "../helpers/papers";
import { asHome, peopleDb, person, refused, setEmployeeAccess } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const ADMIN = { id: "admin", today: "2026-12-25" }, WORDS = "I agree that Acme may keep the papers I send here.";
let d: Awaited<ReturnType<typeof peopleDb>>, n = 2000;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb(); await fieldBasics(d.query);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('hari', 'Hari', 'HR', 'x', 'hari@example.test')`);
  await asHome(async () => {
    await setEmployeeAccess(ADMIN, "hema", { everyone: true, entityIds: [], locationIds: [] });
    await setEmployeeAccess(ADMIN, "hari", { everyone: false, entityIds: [], locationIds: ["pune"] });
  });
});
beforeEach(async () => { if (hasTestDb) await asHome(() => prisma.rateLimit.deleteMany()); });
after(async () => { await d?.close(); });

const PAN = () => `ABCPE${++n}F`, HARI = as("hari", "HR");
/** Works here, with a sign-in of their own. */
async function hired(name: string, values = {}): Promise<{ id: string; me: SessionUser }> {
  const user = `s${++n}`, id = await person(name, values);
  await prisma.user.create({ data: { id: user, name, role: "EMPLOYEE", passwordHash: "x" } });
  await prisma.employee.update({ where: { id }, data: { userId: user } });
  return { id, me: as(user, "EMPLOYEE") };
}
const on = async () => { await savePaperWords(ADMIN, { text: WORDS, months: 12 }); await switchPapers(ADMIN, true); };
const need = (id: string, x: string) => staffPapers().then(({ list }) => { const a = list.find((q) => q.id === id)!; return savePaperAsk(ADMIN, id, { name: a.name, why: a.why, need: x, group: a.group }); });
const state = async (u: SessionUser, id: string) => Object.fromEntries((await papersOfStaff(u, id))!.asks.map((a) => [a.id, a.papers.map((p) => p.state).join() || (a.elsewhere ? a.elsewhere.from : a.missing ? "missing" : "-")]));
const logs = (action: string, entityId: string) => prisma.auditLog.count({ where: { action, entityId } });
const owed = async (u: SessionUser, id: string) => (await whoOwes(await viewerFor(u, undefined, "EMPLOYEES"))).find((x) => x.id === id);
const pdf = () => checked(new TextEncoder().encode(`%PDF-1.4\n${++n}\n%%EOF`), "pdf", "x.pdf");

t("off to begin with, and on only with the words and the months; PAN and Aadhaar are required, the rest is off", async () => {
  const { id, me } = await hired("Asha");
  assert.equal((await staffPapers()).on, false);
  assert.equal((await papersOfStaff(me, id))!.asking, false);
  await refused(agree(me, id, ""), /not found/i);
  await refused(switchPapers(ADMIN, true), /words and the number of months/);
  await refused(savePaperWords(ADMIN, { text: "Kept [so many] months", months: 12 }), /brackets/);
  for (const months of [0, 121, 1.5, NaN]) await refused(savePaperWords(ADMIN, { text: WORDS, months }), /from 1 to 120/);
  await on();
  assert.deepEqual(TO_BEGIN_WITH.filter((a) => a.need === "REQUIRED").map((a) => a.id), ["pan", "aadhaar-front", "aadhaar-back"]);
  assert.ok(TO_BEGIN_WITH.every((a) => a.need === "REQUIRED" || a.need === "OFF"));
  assert.deepEqual(await state(me, id), { pan: "missing", "aadhaar-front": "missing", "aadhaar-back": "missing" });
  await refused(savePaperAsk(ADMIN, null, { name: "pan CARD", why: "x", need: "OPTIONAL", group: "identity" }), /already on the list/);
  await refused(savePaperAsk(ADMIN, null, { name: "Ref", why: `See ${AADHAAR}`, need: "OPTIONAL", group: "identity" }), /whole Aadhaar/);
  await refused(savePaperAsk(ADMIN, null, { name: "Ref", why: "x", need: "NEVER", group: "identity" }), /Choose/);
  await savePaperAsk(ADMIN, null, { name: "Medical fitness", why: "For the plant.", need: "OPTIONAL", group: "background" });
  const mine = (await staffPapers()).list.find((a) => a.name === "Medical fitness")!;
  assert.equal((await state(me, id))[mine.id], "-", "optional, so it isn't missing");
  await need(mine.id, "OFF");
  assert.ok(!(mine.id in (await state(me, id))));
});

t("AC-3: they agree, send PAN and Aadhaar; HR asks again for one, then accepts; nothing is missing any more", async () => {
  await on();
  const { id, me } = await hired("Bina"), pan = PAN();
  await refused(addStaffPaper(me, id, { askId: "pan", file: jpg(), pan }), /agree first/i);
  await refused(addStaffPaper(HR, id, { askId: "pan", file: jpg(), pan }), /have to agree first/i);
  await refused(agree(me, id, "something else"), /words have changed/);
  await refused(agree(HR, id, WORDS), /not found/i);
  await agree(me, id, WORDS);
  assert.deepEqual([(await owed(HR, id))!.missing.length, (await owed(HR, id))!.agreed], [3, true]);
  await refused(addStaffPaper(me, id, { askId: "pan", file: jpg() }), /Enter the PAN/);
  await refused(addStaffPaper(me, id, { askId: "pan", file: jpg(), pan: "ABC" }), /as it is on the card/);
  await refused(addStaffPaper(me, id, { askId: "aadhaar-front", file: jpg() }), /last four digits/);
  await refused(addStaffPaper(me, id, { askId: "aadhaar-front", file: jpg(), last4: AADHAAR }), /only those/);
  await refused(addStaffPaper(me, id, { askId: "aadhaar-back", file: pdf() }), /picture of the Aadhaar/);
  await refused(addStaffPaper(me, id, { askId: "passport", file: jpg() }), /isn’t asked for/);
  const first = await addStaffPaper(me, id, { askId: "pan", file: jpg(), pan: pan.toLowerCase() });
  const front = await addStaffPaper(me, id, { askId: "aadhaar-front", file: jpg(), last4: "0124" }), back = await addStaffPaper(me, id, { askId: "aadhaar-back", file: jpg() });
  assert.deepEqual([(await owed(HR, id))!.missing, (await owed(HR, id))!.waiting.length], [[], 3]);
  await refused(answerStaffPaper(me, first, { yes: true }), /not found/i);
  await refused(answerStaffPaper(HR, first, { yes: false, why: `It says ${AADHAAR}` }), /whole Aadhaar/);
  await refused(answerStaffPaper(HR, first, { yes: false, why: " " }), /Say why/);
  await answerStaffPaper(HR, front, { yes: false, why: "The digits can be read." });
  assert.equal((await prisma.employeePaper.findUniqueOrThrow({ where: { id: front } })).data, null, "an Aadhaar picture goes at once");
  assert.equal(await openStaffPaper(HR, front), null);
  assert.deepEqual((await owed(HR, id))!.missing, ["Aadhaar card, front"]);
  const again = await addStaffPaper(me, id, { askId: "aadhaar-front", file: jpg() });
  for (const x of [first, again, back]) await answerStaffPaper(HR, x, { yes: true });
  assert.deepEqual(await state(me, id), { pan: "ACCEPTED", "aadhaar-front": "ACCEPTED", "aadhaar-back": "ACCEPTED" });
  assert.equal(await owed(HR, id), undefined, "owes nothing, and nothing waits");
  await refused(saveStaffNumbers(me, id, { pan: PAN() }), /Ask HR to correct it/);
  assert.deepEqual(await openStaffNumbers(HR, id), { pan, aadhaar: "0124" });
  assert.equal(await logs("employee.paper.numbers", id), 1);
  await saveStaffNumbers(HR, id, { last4: "9999" });
  assert.equal((await openStaffNumbers(me, id))!.aadhaar, "9999");
});

t("HR sends for them only after they agreed here or on paper, and what HR sends is accepted", async () => {
  await on();
  const { id, me } = await hired("Chitra");
  await refused(agreedOnPaper(me, id), /not found/i);
  await agreedOnPaper(HR, id);
  const { onPaperById, consentText } = await prisma.employeeIdentity.findUniqueOrThrow({ where: { employeeId: id } });
  assert.deepEqual([onPaperById, consentText], ["hema", WORDS]);
  const paper = await addStaffPaper(HR, id, { askId: "pan", file: pdf(), pan: PAN() });
  assert.equal((await state(HR, id)).pan, "ACCEPTED");
  assert.equal((await openStaffPaper(me, paper))!.name, "PAN card.pdf");
  await refused(addStaffPaper(me, id, { askId: "pan", file: pdf(), pan: PAN() }), /Ask HR to correct it/);
  await addStaffPaper(me, id, { askId: "pan", file: pdf() });
  assert.equal((await state(HR, id)).pan, "ACCEPTED,WAITING", "the accepted one stays until the next is accepted");
});

t("AC-5: who opens, who adds: by direct request, and logged before it is sent", async () => {
  await on();
  const boss = await hired("Manager"), { id, me } = await hired("Deepa", { MANAGER: boss.id }), other = await hired("Colleague");
  await agree(me, id, WORDS);
  const paper = await addStaffPaper(me, id, { askId: "pan", file: jpg(), pan: PAN() });
  const role = (ticks: ("PAPERS")[], level: "SEE" | "MANAGE" = "MANAGE"): SessionUser => ({ ...as("vera", "STAFF"), staff: { role: "People", levels: { EMPLOYEES: level }, ticks, organisations: null, openings: null, allMandates: false } }) as SessionUser;
  await prisma.user.create({ data: { id: "vera", name: "Vera", role: "STAFF", passwordHash: "x" } });
  await setEmployeeAccess(ADMIN, "vera", { everyone: true, entityIds: [], locationIds: [] });
  for (const u of [boss.me, other.me, HARI, role([]), as("neha", "INTERVIEWER"), as("ravi", "RECRUITER")]) {
    assert.deepEqual([await papersOfStaff(u, id), await openStaffPaper(u, paper), await openStaffNumbers(u, id)], [null, null, null], u.name);
    await refused(addStaffPaper(u, id, { askId: "pan", file: jpg(), pan: PAN() }), /not found/i);
    await refused(answerStaffPaper(u, paper, { yes: true }), /not found/i);
    await refused(takeOffPaper(u, paper, "x"), /not found/i);
  }
  const before = await logs("employee.paper.open", id);
  for (const u of [me, HR, BOSS, role(["PAPERS"]), role(["PAPERS"], "SEE")]) assert.ok(await openStaffPaper(u, paper));
  assert.equal(await logs("employee.paper.open", id), before + 5);
  await refused(answerStaffPaper(role(["PAPERS"], "SEE"), paper, { yes: true }), /not found/i);
  await answerStaffPaper(role(["PAPERS"]), paper, { yes: true });
  assert.equal(await openStaffPaper(HR, "no-such-paper"), null);
});

t("nobody in HR looks after their own", async () => {
  await on();
  const id = await person("Hema herself", {}, "2023-01-01", "hema@example.test");
  assert.equal(await papersOfStaff({ ...HR, email: "hema@example.test" }, id), null, "not linked yet, but it looks like hers");
  await prisma.employee.update({ where: { id }, data: { userId: "hema" } });
  await agree(HR, id, WORDS);
  const paper = await addStaffPaper(HR, id, { askId: "pan", file: jpg(), pan: PAN() });
  assert.equal((await state(HR, id)).pan, "WAITING");
  await refused(answerStaffPaper(HR, paper, { yes: true }), /not found/i);
  assert.equal(await owed(HR, id), undefined);
  await prisma.employee.update({ where: { id }, data: { userId: null, workEmail: null } });
});

t("a PAN belongs to one person: stopped without a name; HR reads whose it is where they may", async () => {
  await on(); await papersOn();
  const pan = PAN(), a = await hired("Esha"), b = await hired("Farah", { LOCATION: "pune" });
  await agree(a.me, a.id, WORDS); await agree(b.me, b.id, WORDS);
  await addStaffPaper(a.me, a.id, { askId: "pan", file: jpg(), pan });
  const tried = await addStaffPaper(b.me, b.id, { askId: "pan", file: jpg(), pan }).catch((e: Error) => e);
  assert.match(String(tried), /already known for someone else/);
  assert.doesNotMatch(String(tried), /Esha/);
  assert.equal(await prisma.employeePaper.count({ where: { employeeId: b.id } }), 0);
  assert.deepEqual((await papersOfStaff(b.me, b.id))!.samePan, null);
  assert.deepEqual((await papersOfStaff(HR, b.id))!.samePan, { staff: [{ id: a.id, name: "Esha" }], applicants: [], hidden: false });
  assert.deepEqual((await papersOfStaff(HARI, b.id))!.samePan, { staff: [], applicants: [], hidden: true }, "Esha isn't in Pune");
  await saveStaffNumbers(HR, b.id, { pan: PAN() });
  assert.equal((await papersOfStaff(HR, b.id))!.samePan, null);

  // And across to the people of a mandate, both ways.
  const c = await chosen();
  await sayYes(c.me, c.app, (await papersOf(c.me, c.app))!.words);
  await refused(saveNumbers(c.me, c.app, { pan }), /already known for someone else/);
  assert.deepEqual((await papersOf(HR, c.app))!.samePanStaff, { people: [{ id: a.id, name: "Esha" }], hidden: false });
  const theirs = PAN();
  await saveNumbers(c.me, c.app, { pan: theirs });
  await refused(saveStaffNumbers(b.me, b.id, { pan: theirs }), /already known/);
  assert.deepEqual((await papersOfStaff(HR, b.id))!.samePan!.applicants.map((x) => x.applicationId), [c.app]);
  // The same person on both sides is one person.
  await came(c.k, c.who, "2026-12-20");
  await agreedOnPaper(HR, `${c.who}e`);
  await saveStaffNumbers(HR, `${c.who}e`, { pan: theirs });
});

t("AC-6: what was given for a mandate or when joining isn't asked for again", async () => {
  await on(); await papersOn();
  for (const x of ["address", "education", "relieving"]) await need(x, "REQUIRED");
  const c = await chosen(), me = c.me, id = `${c.who}e`;
  await sayYes(me, c.app, (await papersOf(me, c.app))!.words);
  const paper = (askId: string, state: string) => prisma.paper.create({ data: { applicationId: c.app, askId, name: "x.jpg", type: "jpg", size: 1, sha256: "x", data: Buffer.from("x"), state, addedById: c.who, ...(state === "AGAIN" && { why: "x" }) } });
  await paper("pan", "ACCEPTED"); await paper("aadhaar-front", "WAITING"); await paper("aadhaar-back", "AGAIN");
  const offer = await came(c.k, c.who, "2026-12-20");
  const sent = (documentId: string, review: string) => prisma.offerFile.create({ data: { offerId: offer, kind: "DOCUMENT", documentId, review, name: "x.pdf", type: "pdf", size: 1, sha256: "x", data: Buffer.from("x"), createdById: c.who } });
  await sent("photo-id", "ACCEPTED"); await sent("address-proof", "ACCEPTED"); await sent("qualification", "WAITING"); await sent("relieving-letter", "ACCEPTED");
  await prisma.employee.update({ where: { id }, data: { userId: c.who } });
  assert.deepEqual(await state(HR, id), { pan: "mandate", "aadhaar-front": "mandate", "aadhaar-back": "missing", address: "joining", education: "missing", relieving: "joining" });
  assert.deepEqual((await owed(HR, id))!.missing, ["Aadhaar card, back", "Highest education"], "a photo ID is no Aadhaar");
  for (const x of ["address", "education", "relieving"]) await need(x, "OFF");
});

t("BR-7: an agency's people, and people who left, are asked for nothing", async () => {
  await on();
  await prisma.fieldItem.create({ data: { id: "staffco", kind: "AGENCY", name: "Staff Co" } });
  const a = await hired("Gita"), b = await hired("Hansa");
  await prisma.employmentPeriod.updateMany({ where: { employeeId: a.id }, data: { employerId: "staffco" } });
  await prisma.employmentPeriod.updateMany({ where: { employeeId: b.id }, data: { lastDay: new Date("2026-06-30"), reason: "x" } });
  assert.deepEqual([(await papersOfStaff(HR, a.id))!.asking, (await papersOfStaff(HR, b.id))!.asking], [false, false]);
  assert.deepEqual([await owed(HR, a.id), await owed(HR, b.id)], [undefined, undefined]);
  await refused(agreedOnPaper(HR, a.id), /not found/i);
});

t("FR-11: what runs out shows 30 days before, and what has run out is owed again", async () => {
  await on(); await need("police", "REQUIRED"); await need("passport", "OPTIONAL");
  const { id, me } = await hired("Indu"), { today } = await viewerFor(me), day = (n: number) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
  await agree(me, id, WORDS);
  const police = (issuedOn: string, expiresOn: string) => addStaffPaper(HR, id, { askId: "police", file: pdf(), issuedOn, expiresOn });
  await refused(addStaffPaper(HR, id, { askId: "passport", file: pdf() }), /Enter the day it expires/);
  await refused(police(day(-2), day(-1)), /expired already/);
  await refused(police(day(1), day(30)), /can’t be in the future/);
  await police(day(-300), day(31));
  assert.deepEqual((await owed(HR, id))!.ending, []);
  await police(day(-300), day(30));
  assert.deepEqual((await owed(HR, id))!.ending, [{ name: "Police verification", on: day(30), left: 30 }]);
  await prisma.employeePaper.updateMany({ where: { employeeId: id, askId: "police" }, data: { expiresOn: new Date(day(-1)) } });
  const x = (await owed(HR, id))!;
  assert.ok(x.missing.includes("Police verification"));
  assert.deepEqual(x.ending, [{ name: "Police verification", on: day(-1), left: -1 }]);
  assert.equal((await papersOfStaff(me, id))!.asks.find((a) => a.id === "police")!.expired, true);
  await need("police", "OFF"); await need("passport", "OFF");
  assert.equal(await prisma.employeePaper.count({ where: { employeeId: id, askId: "police" } }), 1, "switched off, nothing is deleted");
  assert.ok("police" in (await state(me, id)), "and what is kept is still shown");
});

t("a paper on the wrong person is taken off with a reason, and its number with it", async () => {
  await on();
  const { id, me } = await hired("Jaya"), pan = PAN();
  await agree(me, id, WORDS);
  const paper = await addStaffPaper(HR, id, { askId: "pan", file: jpg(), pan });
  await refused(takeOffPaper(me, paper, "x"), /not found/i);
  await refused(takeOffPaper(HR, paper, " "), /Say why/);
  await takeOffPaper(HR, paper, "It is somebody else's.");
  assert.deepEqual(await state(HR, id), { pan: "missing", "aadhaar-front": "missing", "aadhaar-back": "missing" });
  assert.equal((await openStaffNumbers(HR, id))!.pan, null);
  const right = await hired("Kavya");
  await agree(right.me, right.id, WORDS);
  await addStaffPaper(right.me, right.id, { askId: "pan", file: jpg(), pan });
});

t("they take their yes back through HR: numbers and papers go at once, the log keeps why, and they are asked afresh", async () => {
  await on();
  const { id, me } = await hired("Kiran"), pan = PAN();
  await agree(me, id, WORDS);
  await addStaffPaper(me, id, { askId: "aadhaar-back", file: jpg() });
  await saveStaffNumbers(HR, id, { pan }); // no card with it, so taking a paper off wouldn't clear it
  for (const u of [me, HARI, as("neha", "INTERVIEWER")]) await refused(takeBack(u, id, "x"), /not found/i);
  await refused(takeBack(HR, id, " "), /Say why/);
  await refused(takeBack(HR, id, `They are ${AADHAAR}`), /whole Aadhaar/);
  await switchPapers(ADMIN, false); // off or on, it is theirs to take back
  await takeBack(HR, id, "They asked for it.");
  assert.deepEqual([await prisma.employeeIdentity.count({ where: { employeeId: id } }), await prisma.employeePaper.count({ where: { employeeId: id } })], [0, 0]);
  assert.deepEqual((await prisma.auditLog.findFirstOrThrow({ where: { action: "employee.papers.back", entityId: id } })).meta, { papers: 1, why: "They asked for it." });
  await refused(takeBack(HR, id, "x"), /not found/i);
  await on();
  assert.equal((await owed(HR, id))!.agreed, false);
  const right = await hired("Komal");
  await agree(right.me, right.id, WORDS);
  await saveStaffNumbers(HR, right.id, { pan });
});

t("switched off: nobody is asked and nobody can send; what is there can still be opened", async () => {
  await on();
  const { id, me } = await hired("Lata");
  await agree(me, id, WORDS);
  const paper = await addStaffPaper(me, id, { askId: "pan", file: jpg(), pan: PAN() });
  await switchPapers(ADMIN, false);
  await refused(addStaffPaper(me, id, { askId: "pan", file: jpg() }), /not found/i);
  assert.ok(await openStaffPaper(me, paper));
  assert.ok(await openStaffPaper(HR, paper));
  assert.deepEqual(await whoOwes(await viewerFor(HR)), []);
  await on();
});

t("AC-4: a whole Aadhaar number tried at every door is in no table, file, download or log", async () => {
  await on();
  const { id, me } = await hired("Mala"), said: string[] = [], was = { error: console.error, log: console.log, warn: console.warn };
  for (const k of ["error", "log", "warn"] as const) console[k] = (...x: unknown[]) => { said.push(x.map(String).join(" ")); };
  const spaced = AADHAAR.replace(/(\d{4})(?=\d)/g, "$1 "), form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
  try {
    await agree(me, id, WORDS);
    const front = await addStaffPaper(me, id, { askId: "aadhaar-front", last4: AADHAAR.slice(-4), file: jpg(withPart(JPEG, 0xe1, `Exif ${AADHAAR}`)) });
    for (const u of [me, HR]) assert.ok(!Buffer.from((await openStaffPaper(u, front))!.bytes).includes(AADHAAR), "what the phone wrote into the picture is gone");
    for (const x of [AADHAAR, spaced]) {
      await refused(saveStaffNumbers(me, id, { last4: x }), /only those/);
      await refused(saveStaffNumbers(me, id, { pan: x }), /as it is on the card/);
      await refused(answerStaffPaper(HR, front, { yes: false, why: x }), /whole Aadhaar/);
      await refused(takeOffPaper(HR, front, x), /whole Aadhaar/);
      await refused(saveAbout(me, id, 0, { headline: x }), /whole Aadhaar/);
      await refused(saveAbout(me, id, 0, { links: [`example.test/${AADHAAR}`] }), /whole Aadhaar/);
      await refused(savePaperAsk(ADMIN, "pan", { name: "PAN card", why: x, need: "REQUIRED", group: "identity" }), /whole Aadhaar/);
      assert.throws(() => contact(form({ address: x })), /whole Aadhaar/);
      assert.throws(() => moreFrom(form({ "more.relative": x }), ["relative"]), /whole Aadhaar/);
    }
  } finally { Object.assign(console, was); }
  assert.ok(!said.join("\n").replace(/[ -]/g, "").includes(AADHAAR));
  const tables = (await d.query(`SELECT table_name::text AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`)) as { t: string }[];
  assert.ok(tables.length > 90);
  for (const { t: name } of tables) assert.deepEqual(await d.query(`SELECT 1 FROM "${name}" x WHERE regexp_replace(x::text, '[ -]', '', 'g') LIKE '%${AADHAAR}%'`), [], name);
});
