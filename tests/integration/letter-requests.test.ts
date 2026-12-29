// run-the-day tasks 5 and 6: letters on request, their numbers, and several at once (FR-A7 to FR-A10, AC-A4, AC-A5, BR-1, BR-3).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { lettersOf, makeLetterFor, openEmployeeFile, releaseLetter, removeDraft } from "../../src/lib/exit/letters";
import { askLetter, cancelAsk, checkMany, declineAsk, findNumber, issueMany, letterAsks, letterDrafts, makeAsked, myAsks, releaseMany } from "../../src/lib/exit/requests";
import { checked } from "../../src/lib/offers/files";
import { makeLetter } from "../../src/lib/offers/pdf";
import { retireTemplate, saveTemplate } from "../../src/lib/offers/templates";
import { changeValues } from "../../src/lib/people/changes";
import { extractText } from "../../src/lib/resume";
import { admin, as, HR, hrPune, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World, proof: string, address: string, closed: string, dept: string;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await asHome(async () => {
    w = await leaveWorld(d);
    const make = (name: string, body: string, askable: boolean) => saveTemplate(HR, null, { name, purpose: "GENERAL", body, askable });
    proof = await make("Proof of employment", "To {{for whom}}\n\n{{name}} works at {{legal entity}}.", true);
    address = await make("Proof of address", "No. {{letter number}}. {{name}} lives at {{address}}.", true);
    closed = await make("Bonus note", "Dear {{name}}, well done.", false);
    dept = await make("Department note", "{{name}} works in {{department}}. {{message}}", false);
  });
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const from = (templateId: string, typed = {}) => ({ templateId, typed });
const words = async (id: string, v?: Awaited<ReturnType<typeof admin>>) => (await extractText(new Uint8Array((await openEmployeeFile(v ?? await admin(), id))!.bytes), "pdf")).replace(/\s+/g, " ");
const number = async (id: string) => (await prisma.employeeFile.findUniqueOrThrow({ where: { id } })).number;
let ask: string, file: string;

t("someone asks for a letter HR opened, once at a time, for themself only (FR-A7)", async () => {
  await refused(askLetter(await as("dev"), closed, ""), /from the list/);
  await refused(askLetter(await admin(), proof, ""), /not found/);
  await refused(askLetter(await as("dev"), proof, "x".repeat(201)), /200/);
  ask = await askLetter(await as("dev"), proof, " State Bank,  Pune ");
  await refused(askLetter(await as("dev"), proof, ""), /already asked/);
  assert.deepEqual((await myAsks(await as("dev"))).map((a) => [a.template, a.forWhom, a.state]), [["Proof of employment", "State Bank, Pune", "WAITING"]]);
  assert.deepEqual(await myAsks(await as("bala")), []);
  assert.deepEqual((await letterAsks(await admin())).map((a) => a.name), ["Dev"]);
  for (const v of [await hrPune(), await as("mira"), await as("dev")]) assert.deepEqual(await letterAsks(v), []);
});

t("HR reads the letter before the person can; releasing it answers the request (FR-A7, AC-A4)", async () => {
  for (const v of [await hrPune(), await as("mira"), await as("dev")]) await refused(makeAsked(v, ask, from(proof)), /not found/);
  file = await makeAsked(await admin(), ask, from(proof));
  file = await makeAsked(await admin(), ask, from(proof)); // made again: the draft is replaced
  assert.equal(await prisma.employeeFile.count({ where: { employeeId: w.ids.dev } }), 1);
  assert.match(await words(file), /To State Bank, Pune Dev works at Acme India\./);
  assert.equal(await openEmployeeFile(await as("dev"), file), null);
  assert.deepEqual([(await letterAsks(await admin()))[0].fileId, (await myAsks(await as("dev")))[0].state], [file, "WAITING"]);
  for (const v of [await hrPune(), await as("dev")]) await refused(releaseLetter(v, file), /not found/);
  await releaseLetter(await admin(), file);
  assert.ok(await openEmployeeFile(await as("dev"), file));
  assert.deepEqual([(await letterAsks(await admin())).length, (await myAsks(await as("dev")))[0].state], [0, "DONE"]);
  await refused(makeAsked(await admin(), ask, from(proof)), /answered/);
});

t("HR never answers their own request (BR-1)", async () => {
  await d.query(`UPDATE "Employee" SET "workEmail" = 'asha@example.test' WHERE id = '${w.ids.ceo}'`);
  const own = await askLetter(await as("ceo"), proof, "");
  assert.deepEqual(await letterAsks(await admin()), []);
  await refused(makeAsked(await admin(), own, from(proof)), /not found/);
  await refused(declineAsk(await admin(), own, "no"), /not found/);
  await cancelAsk(await as("ceo"), own);
  await refused(cancelAsk(await as("ceo"), own), /answered/);
});

t("turned down with a reason, and its draft goes too", async () => {
  const id = await askLetter(await as("bala"), address, "");
  await refused(cancelAsk(await as("dev"), id), /not found/);
  await refused(makeAsked(await admin(), id, from(address)), /still needs: address/);
  const f = await makeAsked(await admin(), id, from(address, { address: "1 Test Road" }));
  await refused(declineAsk(await admin(), id, " "), /reason/);
  await declineAsk(await admin(), id, "HR doesn't hold your address yet.");
  assert.equal(await prisma.employeeFile.count({ where: { id: f } }), 0);
  assert.deepEqual((await myAsks(await as("bala"))).map((a) => [a.state, a.answer]), [["DECLINED", "HR doesn't hold your address yet."]]);
  const again = await askLetter(await as("bala"), address, ""), g = await makeAsked(await admin(), again, from(address, { address: "2 Test Road" }));
  await removeDraft(await admin(), g);
  assert.deepEqual((await letterAsks(await admin())).map((a) => a.fileId), [null], "a removed draft leaves the request waiting");
  await retireTemplate(HR, address, true);
  await refused(askLetter(await as("chitra"), address, ""), /from the list/);
  await retireTemplate(HR, address, false);
});

t("numbers run by year, stand at the foot or where the letter says, and a refused letter takes none (FR-A10)", async () => {
  const last = async () => (await prisma.letterCount.findFirstOrThrow({ where: { year: 2027 } })).last;
  const no = (await number(file))!;
  assert.match(no, /^2027-\d{5}$/);
  assert.match(await words(file), new RegExp(`No\\. ${no}$`));
  const before = await last();
  await refused(makeLetterFor(await admin(), w.ids.bala, "GENERAL", from(address)), /still needs/);
  assert.equal(await last(), before);
  const f = await makeLetterFor(await admin(), w.ids.bala, "GENERAL", from(address, { address: "2 Test Road" })), text = await words(f);
  assert.equal(await number(f), `2027-${String(before + 1).padStart(5, "0")}`);
  assert.equal(text.split((await number(f))!).length, 2, "once, where it was asked for");
  const own = checked(await makeLetter("Acme India", "Made elsewhere"), "pdf", "Own.pdf"), up = await makeLetterFor(await admin(), w.ids.bala, "GENERAL", { file: own });
  assert.ok(await number(up), "on record only");
  assert.deepEqual(Buffer.from((await openEmployeeFile(await admin(), up))!.bytes), Buffer.from(own.bytes));
  assert.deepEqual([(await findNumber(await admin(), ` ${no} `))?.id, (await findNumber(await admin(), no))?.person], [file, "Dev"]);
  assert.equal(await findNumber(await hrPune(), no), null);
  assert.equal(await findNumber(await as("dev"), no), null);
  assert.equal(await findNumber(await admin(), "2027-99999"), null);
  const v = await admin(), many = await Promise.all(Array.from({ length: 8 }, () => makeLetterFor(v, w.ids.chitra, "GENERAL", { file: { ...own, name: `${Math.random()}.pdf` } })));
  assert.equal(new Set(await Promise.all(many.map(number))).size, 8);
});

t("a letter made before the record changed can't be released (AC-A4)", async () => {
  const f = await makeLetterFor(await admin(), w.ids.pune, "GENERAL", from(proof));
  await changeValues(HR, w.ids.pune, (await prisma.employee.findUniqueOrThrow({ where: { id: w.ids.pune } })).version, { startsOn: NOW, reason: "Moved", values: { DEPARTMENT: "sales" } });
  await refused(releaseLetter(await admin(), f), /record has changed/);
  await releaseLetter(await admin(), await makeLetterFor(await admin(), w.ids.pune, "GENERAL", from(proof)));
});

t("several at once: who is left out and why comes first, and pressing again makes only the missing (FR-A8, AC-A5)", async () => {
  const x = { templateId: dept, typed: { message: "Thank you." }, forWhom: "" };
  const gone = await person("Gone");
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2027-05-01' WHERE "employeeId" = '${gone}'`);
  const plan = await checkMany(await admin(), { ...x, ids: [w.ids.dev, w.ids.chitra, w.ids.ceo, gone, "nobody"] });
  assert.deepEqual(plan.ready, [w.ids.chitra]);
  assert.deepEqual(plan.left.map((l) => [l.name, l.why]), [["Ceo", "This is you."], ["Dev", "No department on record."], ["Gone", "Doesn't work here today."]]);
  assert.match(plan.sample!.text, /^Chitra works in Sales\. Thank you\.$/);
  await refused(checkMany(await admin(), { ...x, typed: {}, ids: [w.ids.chitra] }), /still needs: message/);
  await refused(checkMany(await admin(), { ...x, ids: Array.from({ length: 201 }, (_, i) => `p${i}`) }), /200/);
  assert.deepEqual((await checkMany(await hrPune(), { ...x, ids: [w.ids.pune, w.ids.chitra] })).ready, [w.ids.pune], "others are not even named");
  const first = await issueMany(await admin(), { ...x, ids: [w.ids.chitra, w.ids.dev] });
  assert.deepEqual([first.made.length, first.left.map((l) => l.name)], [1, ["Dev"]]);
  const second = await issueMany(await admin(), { ...x, ids: [w.ids.chitra, w.ids.pune] });
  assert.deepEqual([second.made.length, second.left.map((l) => l.why)], [1, ["Has this one already."]]);
  await Promise.all([0, 1].map(async () => issueMany(await admin(), { ...x, templateId: closed, typed: {}, ids: [w.ids.bala] })));
  assert.equal((await lettersOf(w.ids.bala, false)).filter((f) => f.name.startsWith("Bonus")).length, 1, "two at the same moment make one");
  await refused(issueMany(await admin(), { ...x, ids: Array.from({ length: 26 }, (_, i) => `p${i}`) }), /25/);
  await refused(issueMany(await as("mira"), { ...x, ids: [w.ids.dev] }), /not found/);
});

t("only a letter for anyone can be opened for asking", async () => {
  const id = await saveTemplate(HR, null, { name: "Relieved", purpose: "LEAVING", body: "{{name}} left.", askable: true });
  assert.equal((await prisma.letterTemplate.findUniqueOrThrow({ where: { id } })).askable, false);
  await saveTemplate(HR, closed, { name: "Bonus note", body: "Dear {{name}}, well done.", askable: true });
  assert.equal((await prisma.letterTemplate.findUniqueOrThrow({ where: { id: closed } })).askable, true);
});

t("what isn't released yet, and releasing several (FR-A8, BR-1)", async () => {
  const drafts = await letterDrafts(await admin());
  assert.ok(drafts.length > 1);
  assert.equal(drafts.length, await prisma.employeeFile.count({ where: { purpose: "GENERAL", releasedAt: null } }));
  assert.deepEqual((await letterDrafts(await hrPune())).map((f) => f.person), (drafts.filter((f) => f.employeeId === w.ids.pune).map((f) => f.person)));
  assert.deepEqual(await letterDrafts(await as("mira")), []);
  const chitra = drafts.find((f) => f.employeeId === w.ids.chitra)!, others = drafts.filter((f) => f !== chitra);
  await changeValues(HR, w.ids.chitra, (await prisma.employee.findUniqueOrThrow({ where: { id: w.ids.chitra } })).version, { startsOn: NOW, reason: "Moved", values: { DEPARTMENT: "risk" } });
  await refused(releaseMany(await admin(), Array.from({ length: 26 }, (_, i) => `f${i}`)), /25/);
  assert.equal((await releaseMany(await as("mira"), [chitra.id])).released, 0);
  const done = await releaseMany(await admin(), drafts.map((f) => f.id));
  assert.equal(done.released, others.length);
  assert.deepEqual(done.left.map((l) => l.id), [chitra.id]);
  assert.match(done.left[0].why, /has changed/);
});

t("a letter that says someone works here isn't released once they have left (BR-3, AC-A4)", async () => {
  const id = await makeLetterFor(await admin(), w.ids.bala, "GENERAL", from(closed), {});
  await prisma.employmentPeriod.updateMany({ where: { employeeId: w.ids.bala }, data: { lastDay: new Date(Date.parse(NOW) - 86_400_000) } });
  await refused(releaseLetter(await admin(), id), /don't work here today/);
  await prisma.employmentPeriod.updateMany({ where: { employeeId: w.ids.bala }, data: { lastDay: null } });
  await releaseLetter(await admin(), id);
});

t("a letter made elsewhere doesn't take the place of one that answers a request", async () => {
  const id = await askLetter(await as("mira"), address, "");
  const made = await makeAsked(await admin(), id, from(address, { address: "1 Lake Road" }));
  await refused(makeLetterFor(await admin(), w.ids.mira, "GENERAL", from(address, { address: "1 Lake Road" }), {}), /asked for this one/);
  assert.equal((await letterAsks(await admin())).find((a) => a.id === id)!.fileId, made);
  await declineAsk(await admin(), id, "Not needed.");
});

t("who a letter is for has to be something Axiom can print, said while asking", async () => {
  await refused(askLetter(await as("bala"), proof, "स्टेट बैंक"), /can't print/);
});

t("answering one request leaves the letter made for another alone", async () => {
  const one = await askLetter(await as("mira"), address, ""), two = await askLetter(await as("mira"), proof, "");
  const made = await makeAsked(await admin(), one, from(address, { address: "1 Lake Road" }));
  await refused(makeAsked(await admin(), two, from(address, { address: "1 Lake Road" })), /asked for this one/);
  assert.equal((await letterAsks(await admin())).find((a) => a.id === one)!.fileId, made);
  await makeAsked(await admin(), one, from(address, { address: "2 Lake Road" })); // the same request again: its own letter is replaced
  for (const id of [one, two]) await declineAsk(await admin(), id, "Not needed.");
});
