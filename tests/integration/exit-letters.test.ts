// time-and-exit task 17: letters for people who stay and who leave (FR-B3, FR-B12, AC-B2).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { cancelExit, confirmExit, exitFor, openExit, tickExitTask } from "../../src/lib/exit/exits";
import { lettersOf, makeLetterFor, openEmployeeFile, releaseConfirmation, releaseLetters, removeDraft } from "../../src/lib/exit/letters";
import { decide, probationOf, setProbation } from "../../src/lib/exit/probation";
import { checked } from "../../src/lib/offers/files";
import { makeLetter } from "../../src/lib/offers/pdf";
import { listTemplates, saveTemplate } from "../../src/lib/offers/templates";
import { admin, as, HR, hrPune, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World, x: string, relieving: string, experience: string, confirmation: string;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await asHome(async () => {
    w = await leaveWorld(d);
    relieving = await saveTemplate(HR, null, { name: "Relieving", purpose: "LEAVING", body: "{{name}}, {{employee number}}, worked at {{legal entity}} from {{joining date}} to {{last day}}." });
    experience = await saveTemplate(HR, null, { name: "Experience", purpose: "LEAVING", body: "{{name}} as {{designation}}." });
    confirmation = await saveTemplate(HR, null, { name: "Confirmed", purpose: "CONFIRMATION", body: "Dear {{name}}, you are confirmed. {{message}}" });
    await saveTemplate(HR, null, { name: "Offer", body: "Dear {{name}}. Last day: {{last day}}" });
    x = await openExit(await admin(), w.ids.dev, { kind: "CONTRACT_END", note: "" });
  });
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const from = (templateId: string, typed = {}) => ({ templateId, typed });
const version = async (id: string) => (await prisma.employee.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;
const names = async (who: "dev", mine: boolean) => (await lettersOf(w.ids[who], mine)).map((f) => f.name);

t("each kind of letter has its own templates; offers see only theirs", async () => {
  assert.deepEqual((await listTemplates()).map((x) => x.name), ["Offer"]);
  assert.deepEqual((await listTemplates("LEAVING")).map((x) => x.name), ["Experience", "Relieving"]);
});

t("a leaving letter waits for the confirmed day, and fills in from the record: nothing is typed twice (AC-B2)", async () => {
  await refused(makeLetterFor(await admin(), w.ids.dev, "LEAVING", from(relieving)), /Confirm the last day/);
  await confirmExit(await admin(), x, { noticeFrom: null, lastDay: NOW, version: await version(w.ids.dev) });
  await refused(makeLetterFor(await admin(), w.ids.dev, "LEAVING", from(confirmation)), /Choose a letter template/);
  await refused(makeLetterFor(await admin(), w.ids.dev, "LEAVING", from(experience)), /designation, and their employee record has none/);
  const id = await makeLetterFor(await admin(), w.ids.dev, "LEAVING", from(relieving));
  const again = await makeLetterFor(await admin(), w.ids.dev, "LEAVING", from(relieving));
  assert.equal(await prisma.employeeFile.count({ where: { id } }), 0, "a draft made again replaces the first");
  const f = (await openEmployeeFile(await admin(), again))!;
  assert.deepEqual([f.name, f.type, Buffer.from(f.bytes.slice(0, 5)).toString()], ["Relieving Dev.pdf", "pdf", "%PDF-"]);
  const raw = (await prisma.employeeFile.findUniqueOrThrow({ where: { id: again } })).data;
  assert.ok(!Buffer.from(raw).includes("%PDF"), "sealed");
  await makeLetterFor(await admin(), w.ids.dev, "LEAVING", { file: checked(await makeLetter("Acme India", "Made up"), "pdf", "Experience.pdf") });
});

t("before release only HR sees them; release waits for what is needed, or takes a reason", async () => {
  const [file] = await lettersOf(w.ids.dev, false);
  assert.deepEqual(await names("dev", true), []);
  for (const v of [await as("dev"), await as("mira"), await as("bala"), await hrPune()]) assert.equal(await openEmployeeFile(v, file.id), null);
  await refused(releaseLetters(await admin(), x, ""), /Collect the laptop/);
  await refused(releaseLetters(await as("mira"), x, "x"), /not found/);
  const needed = (await exitFor(await admin(), x))!.tasks.filter((k) => k.needed);
  for (const k of needed) await tickExitTask(await admin(), k.id, true);
  await releaseLetters(await admin(), x, "");
  assert.deepEqual((await names("dev", true)).sort(), ["Experience.pdf", "Relieving Dev.pdf"]);
  assert.ok(await openEmployeeFile(await as("dev"), file.id));
  assert.equal(await openEmployeeFile(await as("mira"), file.id), null, "managers never see letters");
  assert.equal(await prisma.auditLog.count({ where: { action: "employee.letter.open", entityId: w.ids.dev } }), 2, "every opening is logged");
  await refused(releaseLetters(await admin(), x, ""), /no letter/i);
  await refused(removeDraft(await admin(), file.id), /released/);
});

t("released early with a reason, which is kept", async () => {
  const y = await openExit(await admin(), w.ids.bala, { kind: "CONTRACT_END", note: "" });
  await confirmExit(await admin(), y, { noticeFrom: null, lastDay: "2027-06-30", version: await version(w.ids.bala) });
  await makeLetterFor(await admin(), w.ids.bala, "LEAVING", from(relieving));
  await confirmExit(await admin(), y, { noticeFrom: null, lastDay: "2027-06-29", why: "A day earlier", version: await version(w.ids.bala) });
  await refused(releaseLetters(await admin(), y, "The laptop comes by courier"), /“Relieving Bala.pdf” was made before the last day changed/);
  await makeLetterFor(await admin(), w.ids.bala, "LEAVING", from(relieving));
  await releaseLetters(await admin(), y, "The laptop comes by courier");
  assert.equal((await exitFor(await admin(), y))!.releaseWhy, "The laptop comes by courier");
  const [f] = await lettersOf(w.ids.bala, true);
  await cancelExit(await admin(), y, "Staying");
  assert.equal(await openEmployeeFile(await as("bala"), f.id), null, "cancelled: the letter is no longer true");
  assert.ok(await openEmployeeFile(await admin(), f.id), "HR keeps the history");
});

t("confirming probation can make a letter, asked for its own blanks, seen by HR first", async () => {
  await refused(makeLetterFor(await admin(), w.ids.chitra, "CONFIRMATION", from(confirmation)), /Confirm them first/);
  await setProbation(await admin(), w.ids.chitra, "2027-06-10", "x");
  await decide(await admin(), (await probationOf(w.ids.chitra))!.id, "CONFIRMED", "");
  await refused(makeLetterFor(await admin(), w.ids.chitra, "CONFIRMATION", from(confirmation)), /still needs: message/);
  const id = await makeLetterFor(await admin(), w.ids.chitra, "CONFIRMATION", from(confirmation, { message: "Well done" }));
  assert.equal(await openEmployeeFile(await as("chitra"), id), null);
  await releaseConfirmation(await admin(), id);
  assert.ok(await openEmployeeFile(await as("chitra"), id));
  await refused(releaseConfirmation(await admin(), id), /released/);
  const draft = await makeLetterFor(await admin(), w.ids.chitra, "CONFIRMATION", from(confirmation, { message: "Again" }));
  await removeDraft(await admin(), draft);
  assert.equal((await lettersOf(w.ids.chitra, false)).length, 1);
});
