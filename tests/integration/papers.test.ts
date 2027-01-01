// field-hiring tasks 19 to 21 (FR-B1 to FR-B3, FR-A7, D8, D9, BR-6, AC-1, AC-7): the switch, the yes, papers, and the two numbers.
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { paperSetup, savePaperAsk, savePaperWords, switchPapers, TO_BEGIN_WITH } from "../../src/lib/field/paper-list";
import { addPaper, answerPaper, myPapers, openNumbers, openPaper, papersOf, readable, saveNumbers, sayYes, takeBack } from "../../src/lib/field/papers";
import { checked } from "../../src/lib/offers/files";
import { askException, answerException } from "../../src/lib/field/exceptions";
import { decidePerson, savePerson, type PersonInput } from "../../src/lib/field/people";
import { signInsKept } from "../../src/lib/offers/access";
import { setEmployeeAccess } from "../../src/lib/people/access";
import { sealBytes } from "../../src/lib/secrets";
import { JPEG, withPart } from "../fixtures/photo";
import { came, fieldBasics, offered, passed, someone } from "../helpers/field";
import { AADHAAR, ADMIN, as, BOSS, chosen, HR, jpg, kept, papersOn, RAVI, SARA, WORDS } from "../helpers/papers";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb(); await fieldBasics(d.query);
  await d.query(`INSERT INTO "Setting"(key, value, "updatedAt") VALUES ('field.on', 'true', now())`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('hari', 'Hari', 'HR', 'x', 'hari@example.test')`);
  await asHome(() => setEmployeeAccess(ADMIN, "hema", { everyone: true, entityIds: [], locationIds: [] }));
});
beforeEach(async () => { if (hasTestDb) await asHome(() => prisma.rateLimit.deleteMany()); });
after(async () => { await d?.close(); });
const logs = (action: string, entityId: string) => prisma.auditLog.count({ where: { action, entityId } });
let n = 1000;
/** Made up, and another each time. */
const PAN = () => `ABCPE${++n}F`;
const HARI = as("hari", "HR");

t("off to begin with; on only with the words and the months; the list is HR's to change", async () => {
  const { me, app } = await chosen();
  assert.deepEqual([(await paperSetup()).on, await myPapers(me), await papersOf(me, app)], [false, [], null]);
  await refused(switchPapers(ADMIN, true), /words and the number of months/);
  await refused(savePaperWords(ADMIN, { text: "Kept for [so many] months", months: 12 }), /brackets/);
  for (const months of [0, 121, 1.5, NaN]) await refused(savePaperWords(ADMIN, { text: WORDS, months }), /from 1 to 120/);
  await refused(sayYes(me, app, ""), /not found/i);
  await papersOn();
  const { on, since } = await paperSetup();
  assert.equal(on, true);
  await switchPapers(ADMIN, true);
  assert.equal((await paperSetup()).since, since, "pressed twice, the day stays");
  await refused(savePaperAsk(ADMIN, null, { name: "pan CARD", why: "x", when: "ALWAYS" }), /already on the list/);
  await refused(savePaperAsk(ADMIN, null, { name: "Bank proof", why: "x", when: "MANDATE" }), /Only the police/);
  await refused(savePaperAsk(ADMIN, "police", { name: "Police verification", why: "x", when: "ALWAYS" }), /mandate says/);
  await refused(savePaperAsk(ADMIN, null, { name: "Ref", why: `See ${AADHAAR}`, when: "NO" }), /whole Aadhaar/);
  await savePaperAsk(ADMIN, null, { name: "Bank proof", why: "For your salary.", when: "NO" });
  assert.equal((await paperSetup()).list.length, TO_BEGIN_WITH.length + 1);
});

t("one mandate asks for a verification, the next doesn't", async () => {
  const names = async (x: Awaited<ReturnType<typeof chosen>>) => (await papersOf(x.me, x.app))!.asks.map((a) => a.id);
  assert.ok((await names(await chosen({ verification: true }))).includes("police"));
  const not = await names(await chosen());
  assert.ok(!not.includes("police") && !not.includes("dra") && not.includes("licence"));
  assert.ok(!(await names(await chosen({ kind: "CALLING" }))).includes("licence"));
});

t("only they say yes, to the words as they stand, and only once the rounds are over", async () => {
  const { app, me, k } = await chosen(), early = await someone(k, { moved: "2026-12-22T06:00:00Z" });
  assert.equal(await papersOf(as(early, "CANDIDATE"), `${early}a`), null, "BR-7: nobody in the rounds is asked");
  await refused(sayYes(as(early, "CANDIDATE"), `${early}a`, WORDS), /not found/i);
  for (const u of [HR, BOSS, RAVI, as("neha", "INTERVIEWER"), as("someone", "CANDIDATE")]) await refused(sayYes(u, app, WORDS), /not found/i);
  await refused(sayYes(me, app, "Other words"), /words have changed/);
  await refused(addPaper(me, app, { askId: "education", file: jpg() }), /yes first/);
  await sayYes(me, app, WORDS);
  await sayYes(me, app, WORDS);
  assert.equal(await logs("field.papers.yes", app), 1);
  assert.equal((await papersOf(me, app))!.consent?.text, WORDS);
});

t("the resume comes along with the yes, and everything goes when it is taken back; not after accepting", async () => {
  const { app, me, k, who } = await chosen();
  await prisma.applicationFile.create({ data: { applicationId: app, name: "mine.pdf", type: "pdf", size: 4, sha256: "x", data: new Uint8Array(sealBytes(Buffer.from("%PDF"), `application-file:${app}`)) } });
  await sayYes(me, app, WORDS);
  assert.deepEqual(await kept(app), ["resume WAITING"]);
  const resume = (await papersOf(me, app))!.asks.find((a) => a.id === "resume")!.papers[0];
  const got = (await openPaper(me, resume.id!))!;
  assert.deepEqual([Buffer.from(got.bytes).toString(), got.name], ["%PDF", "Resume.pdf"]);
  await saveNumbers(me, app, { pan: PAN() });
  for (const u of [HR, RAVI]) await refused(takeBack(u, app), /not found/i);
  await takeBack(me, app);
  assert.deepEqual([await kept(app), await prisma.fieldIdentity.count({ where: { applicationId: app } })], [[], 0]);
  assert.equal(await prisma.applicationFile.count({ where: { applicationId: app } }), 1, "their application stays as they sent it");
  await sayYes(me, app, WORDS);
  await offered(k, who, "2026-12-24T09:00:00Z");
  await refused(takeBack(me, app), /accepted the offer/);
});

t("who adds, who opens, who sees: by direct request, and logged before it is sent", async () => {
  const { app, me } = await chosen();
  await sayYes(me, app, WORDS);
  const add = (u: typeof me) => addPaper(u, app, { askId: "education", file: jpg() });
  const id = await add(RAVI);
  for (const u of [SARA, HARI, as("neha", "INTERVIEWER"), as("someone", "CANDIDATE"), as("cody", "COLLEGE_ADMIN")]) await refused(add(u), /not found/i);
  for (const u of [RAVI, SARA, HARI, as("neha", "INTERVIEWER"), as("someone", "CANDIDATE")]) assert.equal(await openPaper(u, id), null, u.id);
  assert.equal(await logs("field.paper.open", app), 0);
  for (const u of [HR, me, BOSS]) assert.ok(await openPaper(u, id), u.id);
  assert.equal(await logs("field.paper.open", app), 3);
  const [ravi, hari, hema] = await Promise.all([RAVI, HARI, HR].map((u) => papersOf(u, app)));
  assert.deepEqual([ravi!.adds, ravi!.opens, hari!.adds, hari!.opens, hema!.adds, hema!.opens], [true, false, false, false, true, true]);
  assert.equal(ravi!.asks.find((a) => a.id === "education")!.papers[0].id, null, "no address to try");
  assert.equal(await papersOf(SARA, app), null);
  await prisma.setting.updateMany({ where: { key: "field.on" }, data: { value: false } });
  assert.deepEqual([await openPaper(HR, id), await papersOf(HR, app)], [null, null]);
  await prisma.setting.updateMany({ where: { key: "field.on" }, data: { value: true } });
});

t("accepted, asked again with a reason, replaced: of each one stays, and the accepted one until the next is", async () => {
  const { app, me } = await chosen();
  await sayYes(me, app, WORDS);
  const add = () => addPaper(me, app, { askId: "marksheet", file: jpg() });
  await add();
  const second = await add();
  assert.deepEqual(await kept(app), ["marksheet WAITING"]);
  for (const u of [me, RAVI, HARI]) await refused(answerPaper(u, second, { yes: true }), /not found/i);
  await refused(answerPaper(HR, second, { yes: false, why: " " }), /Say why/);
  await refused(answerPaper(HR, second, { yes: false, why: `It shows ${AADHAAR}` }), /whole Aadhaar/);
  await answerPaper(HR, second, { yes: false, why: "It is blurred." });
  assert.equal((await papersOf(me, app))!.asks.find((a) => a.id === "marksheet")!.papers[0].why, "It is blurred.");
  const third = await add();
  await answerPaper(HR, third, { yes: true });
  await answerPaper(HR, third, { yes: true });
  assert.equal(await logs("field.paper.accept", app), 1, "pressed twice");
  const fourth = await add();
  assert.deepEqual(await kept(app), ["marksheet ACCEPTED", "marksheet WAITING"]);
  await refused(answerPaper(HR, third, { yes: false, why: "x" }), /newer one/);
  await answerPaper(HR, fourth, { yes: true });
  assert.deepEqual((await prisma.paper.findMany({ where: { applicationId: app } })).map((p) => p.id), [fourth]);
  await Promise.all([add(), add(), add()]);
  assert.deepEqual(await kept(app), ["marksheet ACCEPTED", "marksheet WAITING"], "at the same moment");
});

t("nobody accepts the papers of someone they referred", async () => {
  const { app, me } = await chosen();
  await prisma.employee.create({ data: { id: "hemas", number: "H-1", name: "Hema", userId: "hema", periods: { create: { joinedOn: new Date("2024-01-01") } } } });
  await prisma.application.update({ where: { id: app }, data: { referredById: "hemas" } });
  await sayYes(me, app, WORDS);
  const id = await addPaper(me, app, { askId: "education", file: jpg() });
  await refused(answerPaper(HR, id, { yes: true }), /You referred/);
  await answerPaper(BOSS, id, { yes: true });
});

t("Aadhaar: a covered JPEG and nothing else in it; not covered, it goes at once", async () => {
  const { app, me } = await chosen();
  await sayYes(me, app, WORDS);
  const front = (file: Parameters<typeof addPaper>[2]["file"], last4 = "0124") => addPaper(me, app, { askId: "aadhaar-front", file, last4 });
  await refused(front(checked(Buffer.from("%PDF-1.4"), "pdf", "x.pdf")), /picture/);
  assert.ok("error" in readable(checked(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), "png", "x.png")));
  for (const bad of ["", AADHAAR, "12", "12a4"]) await refused(front(jpg(), bad), /last four/);
  const id = await front(jpg(withPart(withPart(JPEG, 0xe1, `Exif ${AADHAAR}`), 0xfe, "2345 6789 0124")));
  assert.ok(!Buffer.from((await openPaper(HR, id))!.bytes).includes("2345"));
  await answerPaper(HR, id, { yes: false, why: "The first eight digits can be read." });
  assert.equal((await prisma.paper.findUniqueOrThrow({ where: { id } })).data, null);
  assert.equal(await openPaper(HR, id), null);
  assert.deepEqual(await openNumbers(HR, app), { pan: null, aadhaar: "0124" });
  for (const u of [RAVI, HARI, SARA]) assert.equal(await openNumbers(u, app), null);
  assert.equal(await logs("field.paper.numbers", app), 1);
});

t("what each paper asks for besides: a number, or dates that can be true", async () => {
  const { app, me } = await chosen({ verification: true });
  await prisma.fieldDetail.create({ data: { applicationId: app, dra: "CERTIFIED" } });
  await sayYes(me, app, WORDS);
  const add = (askId: string, x = {}) => addPaper(me, app, { askId, file: jpg(), ...x });
  await refused(add("pan"), /PAN/);
  await refused(add("pan", { pan: "ABCDE1234F" }), /PAN/);
  await refused(add("licence"), /expires/);
  await refused(add("licence", { expiresOn: "2020-01-01" }), /expired/);
  await refused(add("licence", { expiresOn: "2030-02-31" }), /real date/);
  await refused(add("police", { expiresOn: "2027-06-01" }), /issued/);
  await refused(add("police", { issuedOn: "2099-01-01", expiresOn: "2099-06-01" }), /future/);
  await refused(add("dra"), /certificate number/);
  await refused(add("dra", { draNumber: AADHAAR }), /whole Aadhaar/);
  await refused(add("nothing"), /isn’t asked for/);
  await add("licence", { expiresOn: "2030-01-01" });
  await add("dra", { draNumber: "DRA-9" });
  assert.equal((await prisma.fieldDetail.findUniqueOrThrow({ where: { applicationId: app } })).draNumber, "DRA-9");
  await add("pan", { pan: ` ${PAN().toLowerCase()} ` });
});

t("a PAN belongs to one person: stopped without a name, also at the same moment; HR sees whose; the same person may have it twice", async () => {
  const [a, b, c] = [await chosen(), await chosen(), await chosen()], pan = PAN();
  for (const x of [a, b, c]) await sayYes(x.me, x.app, WORDS);
  const both = await Promise.allSettled([a, b].map((x) => saveNumbers(x.me, x.app, { pan })));
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  const [first, second] = both[0].status === "fulfilled" ? [a, b] : [b, a];
  await assert.rejects(saveNumbers(second.me, second.app, { pan }), (e: Error) => { assert.match(e.message, /HR will look at this with you/); assert.ok(!e.message.includes(first.who)); return true; });
  assert.deepEqual((await papersOf(HR, second.app))!.samePan, [{ name: first.who, applicationId: first.app, mandateId: first.k }]);
  for (const u of [second.me, RAVI, HARI]) assert.deepEqual((await papersOf(u, second.app))!.samePan, []);
  await saveNumbers(HR, first.app, { pan: PAN() });
  await saveNumbers(second.me, second.app, { pan });
  assert.deepEqual((await papersOf(HR, second.app))!.samePan, []);
  assert.ok(!JSON.stringify(await prisma.fieldIdentity.findUniqueOrThrow({ where: { applicationId: second.app } })).includes(pan));
  await prisma.application.update({ where: { id: c.app }, data: { userId: second.who } });
  for (const r of ["r1", "r2"]) await passed(`${c.k}${r}`, second.who, "2026-12-24T06:00:00Z");
  await saveNumbers(second.me, c.app, { pan });
  for (let i = 0; i < 20; i++) await saveNumbers(a.me, a.app, { pan: "no" }).catch(() => {});
  await refused(saveNumbers(a.me, a.app, { pan: PAN() }), /Too many/);
});

t("after joining it is theirs under their own sign-in, and for HR of the place where they work now", async () => {
  const { k, who, app, me } = await chosen();
  await sayYes(me, app, WORDS);
  await addPaper(me, app, { askId: "education", file: jpg() });
  await came(k, who, "2026-12-20");
  await prisma.user.create({ data: { id: `${who}w`, name: who, role: "EMPLOYEE", passwordHash: "x" } });
  await prisma.employee.update({ where: { id: `${who}e` }, data: { userId: `${who}w` } });
  const now = as(`${who}w`, "EMPLOYEE");
  assert.deepEqual((await myPapers(now)).map((p) => p.id), [app]);
  const id = await addPaper(now, app, { askId: "education", file: jpg() });
  assert.ok(await openPaper(now, id));
  await setEmployeeAccess(ADMIN, "hari", { everyone: false, entityIds: ["acme"], locationIds: ["blr"] });
  assert.equal(await openPaper(HARI, id), null);
  await prisma.employmentChange.create({ data: { employeeId: `${who}e`, field: "LOCATION", itemId: "blr", startsOn: new Date("2026-12-22"), reason: "Moved", createdById: "admin" } });
  assert.ok(await openPaper(HARI, id));
});

t("the yes can be taken back until an offer is accepted: turned down, or with papers switched off, as well", async () => {
  const [out, off, unasked] = [await chosen(), await chosen(), await chosen()];
  for (const x of [out, off]) { await sayYes(x.me, x.app, WORDS); await addPaper(x.me, x.app, { askId: "education", file: jpg() }); }
  await prisma.application.update({ where: { id: out.app }, data: { stoppedAt: new Date(), stoppedById: "hema", reason: "SKILLS" } });
  assert.deepEqual((await myPapers(out.me)).map((p) => p.id), [out.app]);
  const seen = (await papersOf(out.me, out.app))!;
  assert.deepEqual([seen.asking, seen.adds, seen.asks.map((a) => a.id)], [false, false, ["education"]], "nothing more is asked for");
  await refused(addPaper(out.me, out.app, { askId: "education", file: jpg() }), /not found/i);
  await takeBack(out.me, out.app);
  assert.deepEqual([await kept(out.app), await myPapers(out.me)], [[], []]);
  await switchPapers(ADMIN, false);
  assert.deepEqual([(await myPapers(off.me)).length, (await myPapers(unasked.me)).length, await papersOf(unasked.me, unasked.app), await papersOf(HR, off.app)], [1, 0, null, null]);
  assert.equal((await papersOf(off.me, off.app))!.asking, false);
  await refused(addPaper(off.me, off.app, { askId: "education", file: jpg() }), /not found/i);
  await takeBack(off.me, off.app);
  assert.deepEqual(await kept(off.app), []);
  await switchPapers(ADMIN, true);
});

t("a number HR has checked is changed by HR alone", async () => {
  const { app, me } = await chosen(), pan = PAN();
  await sayYes(me, app, WORDS);
  const card = (u: typeof me, x: object) => addPaper(u, app, { askId: "pan", file: jpg(), ...x }), front = (u: typeof me, last4?: string) => addPaper(u, app, { askId: "aadhaar-front", file: jpg(), last4 });
  await card(me, { pan });
  await card(me, { pan }); // still waiting
  for (const id of [await card(me, { pan }), await front(me, "0124")]) await answerPaper(HR, id, { yes: true });
  for (const u of [me, RAVI]) { await refused(card(u, { pan: PAN() }), /HR has checked/); await refused(front(u, "9999"), /HR has checked/); await refused(saveNumbers(u, app, { pan: PAN() }), /HR has checked/); }
  await card(RAVI, { pan }); await card(me, {}); await front(me, "0124");
  assert.deepEqual(await openNumbers(HR, app), { pan, aadhaar: "0124" });
  const next = PAN();
  await saveNumbers(HR, app, { pan: next });
  assert.equal((await openNumbers(HR, app))!.pan, next);
});

t("a PAN somebody else has stays with HR until another PAN comes, and HR can correct it for someone who was turned down", async () => {
  const [first, second] = [await chosen(), await chosen()], pan = PAN();
  for (const x of [first, second]) await sayYes(x.me, x.app, WORDS);
  await saveNumbers(first.me, first.app, { pan });
  await refused(saveNumbers(second.me, second.app, { pan }), /already known/);
  await addPaper(second.me, second.app, { askId: "aadhaar-front", file: jpg(), last4: "0124" });
  assert.equal((await papersOf(HR, second.app))!.samePan.length, 1, "the last four settle nothing");
  await prisma.application.update({ where: { id: first.app }, data: { stoppedAt: new Date(), stoppedById: "hema", reason: "SKILLS" } });
  assert.deepEqual([(await papersOf(HR, first.app))!.corrects, (await papersOf(HR, first.app))!.adds], [true, false]);
  for (const u of [RAVI, first.me]) await refused(saveNumbers(u, first.app, { pan: PAN() }), /not found/i);
  await saveNumbers(HR, first.app, { pan: PAN() });
  await saveNumbers(second.me, second.app, { pan });
  assert.deepEqual((await papersOf(HR, second.app))!.samePan, []);
});

t("asking again: an Aadhaar picture goes at once, accepted or not; an accepted paper can be asked for again after a newer one was refused; what has expired is not accepted", async () => {
  const { app, me } = await chosen();
  await sayYes(me, app, WORDS);
  const add = (askId: string, x = {}) => addPaper(me, app, { askId, file: jpg(), ...x }), bytes = async (id: string) => (await prisma.paper.findUniqueOrThrow({ where: { id } })).data;
  const front = await add("aadhaar-front", { last4: "0124" });
  await answerPaper(HR, front, { yes: true });
  await answerPaper(HR, front, { yes: false, why: "The number can be read." });
  assert.equal(await bytes(front), null);
  const good = await add("education"); await answerPaper(HR, good, { yes: true });
  const newer = await add("education"); await answerPaper(HR, newer, { yes: false, why: "Blurred." });
  await answerPaper(HR, good, { yes: false, why: "It is somebody else's." });
  assert.deepEqual((await kept(app)).filter((p) => p.startsWith("education")), ["education AGAIN"]);
  assert.equal((await papersOf(me, app))!.asks.find((a) => a.id === "education")!.papers[0].why, "It is somebody else's.");
  const licence = await add("licence", { expiresOn: "2030-01-01" });
  await prisma.paper.update({ where: { id: licence }, data: { expiresOn: new Date("2026-01-01") } });
  await refused(answerPaper(HR, licence, { yes: true }), /expired/);
  await prisma.paper.update({ where: { id: licence }, data: { state: "ACCEPTED" } });
  await refused(answerPaper(HR, licence, { yes: false, why: "Expired." }), /expired/);
});

t("their DRA number goes with the certificate they sent", async () => {
  const { app, me } = await chosen();
  await prisma.fieldDetail.create({ data: { applicationId: app, dra: "CERTIFIED" } });
  await sayYes(me, app, WORDS);
  await addPaper(me, app, { askId: "dra", file: jpg(), draNumber: "DRA-9" });
  await takeBack(me, app);
  assert.equal((await prisma.fieldDetail.findUniqueOrThrow({ where: { applicationId: app } })).draNumber, null);
});

t("whoever could give them a new password could open their papers: only HR who may see them", async () => {
  const { app, me, who } = await chosen();
  await setEmployeeAccess(ADMIN, "hari", { everyone: false, entityIds: ["acme"], locationIds: ["blr"] });
  const kept_ = async (u: typeof me) => (await signInsKept(u, [who])).has(who);
  assert.deepEqual([await kept_(HARI), await kept_(HR)], [false, false], "as before, while there is nothing to open");
  await sayYes(me, app, WORDS);
  assert.deepEqual([await kept_(HARI), await kept_(RAVI), await kept_(HR), await kept_(BOSS)], [true, true, false, false]);
  await takeBack(me, app);
  assert.equal(await kept_(HARI), false);
});

t("HR reads whose PAN it is only where they may open the papers; nobody checks their own under another sign-in", async () => {
  const [a, b] = [await chosen(), await chosen()], pan = PAN();
  for (const x of [a, b]) await sayYes(x.me, x.app, WORDS);
  await saveNumbers(a.me, a.app, { pan });
  await refused(saveNumbers(b.me, b.app, { pan }), /HR will look at this with you/);
  await prisma.opening.update({ where: { id: `${a.k}o` }, data: { locationId: "blr" } });
  await setEmployeeAccess(ADMIN, "hema", { everyone: false, entityIds: [], locationIds: ["pune"] });
  const seen = (await papersOf(HR, b.app))!;
  await setEmployeeAccess(ADMIN, "hema", { everyone: true, entityIds: [], locationIds: [] });
  assert.deepEqual([seen.opens, seen.samePan], [true, []]);
  await addPaper(a.me, a.app, { askId: "education", file: jpg() });
  await came(a.k, a.who, "2026-12-20");
  const { id } = await prisma.paper.findFirstOrThrow({ where: { applicationId: a.app }, select: { id: true } }), self = { ...HR, email: "hema@acme.example" };
  assert.ok(await openPaper(self, id));
  await prisma.employee.update({ where: { id: `${a.who}e` }, data: { workEmail: self.email } });
  assert.equal(await openPaper(self, id), null);
});

t("no reason or note keeps a whole Aadhaar number", async () => {
  const { app, k } = await chosen(), day = "2026-12-25";
  await refused(askException(RAVI, k, app, "PAPER:education", `Card ${AADHAAR}`, day), /whole Aadhaar/);
  const id = await askException(RAVI, k, app, "PAPER:education", "The college is closed.", day);
  await refused(answerException(HR, id, { yes: true, until: "2026-12-30", note: AADHAAR }, day), /whole Aadhaar/);
  await refused(decidePerson(HR, k, app, { reason: "SKILLS", note: AADHAAR }, day), /whole Aadhaar/);
  const person: PersonInput = { key: "k".repeat(20), agreed: true, name: "Asha Rao", phone: "9820012345", email: "", stateId: "mh", city: "Thane", birthDate: "1998-02-03", education: "GRADUATE", dra: "NONE", draNumber: "", monthsAll: 30, monthsCollections: 12, lastOrg: `Acme ${AADHAAR}`, lastOrgType: null, experience: null, salary: null, agencyId: null };
  await refused(savePerson(HR, k, null, person, day), /whole Aadhaar/);
});

t("the made-up Aadhaar number that was tried everywhere is nowhere in the database", async () => {
  const tables = await d.query(`SELECT table_name::text AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`) as { t: string }[];
  assert.ok(tables.length > 90);
  for (const { t: name } of tables) assert.deepEqual(await d.query(`SELECT 1 FROM "${name}" x WHERE regexp_replace(x::text, '[ -]', '', 'g') LIKE '%${AADHAAR}%'`), [], name);
});
