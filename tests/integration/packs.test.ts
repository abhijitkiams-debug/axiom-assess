// field-hiring task 25 (FR-B6, AC-6; DESIGN-PART-B section 8): what a pack holds against what was picked, file by file, and that nobody makes one unseen.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { buffer } from "node:stream/consumers";
import type { ReadableStream } from "node:stream/web";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { prisma } from "../../src/lib/db";
import { lookAt, makePack, packsOf, pickFrom, sendPart, type Pick } from "../../src/lib/field/packs";
import { switchPapers } from "../../src/lib/field/paper-list";
import { addPaper, answerPaper, papersOfEmployee, sayYes } from "../../src/lib/field/papers";
import { sealBytes } from "../../src/lib/secrets";
import { companyToday, setEmployeeAccess } from "../../src/lib/people/access";
import { addDays } from "../../src/lib/people/fields";
import { came, fieldBasics } from "../helpers/field";
import { ADMIN, as, BOSS, chosen, HR, jpg, papersOn, RAVI, WORDS } from "../helpers/papers";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const PAN = "ABCPT5678G", ALL = ["aadhaar-front", "aadhaar-back", "pan", "resume", "education", "marksheet", "licence"];
type One = Awaited<ReturnType<typeof chosen>>;
/** Joined from a mandate, with these papers accepted. */
async function here(asks: string[], x: Parameters<typeof chosen>[0] = {}): Promise<One> {
  const one = await chosen(x);
  await came(one.k, one.who, "2026-12-10");
  await sayYes(one.me, one.app, WORDS);
  for (const askId of asks) await add(one, askId);
  return one;
}
async function add(one: One, askId: string, size = 1000) {
  const id = randomUUID(), bytes = Buffer.from(`${one.who} ${askId}`.padEnd(size, "."));
  await prisma.paper.create({ data: { id, applicationId: one.app, askId, name: `${askId}.pdf`, type: "pdf", size, sha256: createHash("sha256").update(bytes).digest("hex"), data: new Uint8Array(sealBytes(bytes, `paper:${id}`)), state: "ACCEPTED", addedById: one.who, ...(askId === "licence" && { expiresOn: new Date("2030-01-01") }) }, select: { id: true } });
  return id;
}
const download = async (u: typeof HR, id: string, part = 1) => { const s = await sendPart(u, id, part); assert.ok(s); return JSZip.loadAsync(await buffer(s as unknown as ReadableStream)); };
const files = (z: JSZip) => Object.values(z.files).filter((f) => !f.dir).map((f) => f.name).sort();
const make = (u: typeof HR, p: Pick, onlyComplete = false, id = randomUUID()) => makePack(u, id, p, { forWhom: "A Bank, yearly audit", onlyComplete });
let full: One, part: One, gone: One, other: One, blr: One;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb(); await fieldBasics(d.query);
  await d.query(`INSERT INTO "Setting"(key, value, "updatedAt") VALUES ('field.on', 'true', now())`);
  await asHome(async () => {
    await setEmployeeAccess(ADMIN, "hema", { everyone: true, entityIds: [], locationIds: [] });
    await papersOn();
    full = await here(ALL); part = await here(["pan", "resume"]); other = await here(ALL, { lenderId: "bfin", cityId: "surat" }); blr = await here(ALL);
    await prisma.employmentChange.create({ data: { employeeId: `${blr.who}e`, field: "LOCATION", itemId: "blr", startsOn: new Date("2026-12-22"), reason: "Moved", createdById: "admin" } });
    gone = await here(ALL); await prisma.employmentPeriod.updateMany({ where: { employeeId: `${gone.who}e` }, data: { lastDay: new Date("2026-12-20") } });
    await chosen(); // chosen, and doesn't work here yet
  });
});
after(async () => { await d?.close(); });

t("who is in it: everyone of the lender or state who works here today, complete or with what is missing", async () => {
  const look = (await lookAt(HR, { lenderId: "abank" }))!;
  assert.deepEqual(look.people.map((p) => p.applicationId).sort(), [full, part, blr].map((x) => x.app).sort());
  assert.deepEqual(look.people.find((p) => p.applicationId === part.app)!.missing, ["Aadhaar card, front", "Aadhaar card, back", "Highest education", "10th or 12th marksheet", "Driving licence"]);
  assert.deepEqual([look.all.files, look.complete.files, look.complete.parts, look.hidden], [16, 14, 1, 0]);
  assert.deepEqual((await lookAt(HR, { stateId: "gj" }))!.people.map((p) => p.applicationId), [other.app]);
  assert.deepEqual((await lookAt(HR, { applicationId: gone.app }))!.people, [], "they left");
  const back = await here(ALL, { lenderId: "bfin" });
  await prisma.employmentPeriod.updateMany({ where: { employeeId: `${back.who}e` }, data: { lastDay: new Date("2026-12-20") } });
  await prisma.employmentPeriod.create({ data: { employeeId: `${back.who}e`, joinedOn: new Date("2026-12-22") } });
  assert.deepEqual((await lookAt(HR, { applicationId: back.app }))!.people, [], "hired again elsewhere: this lender's work is over");
});

t("a paper that has expired since stops the download: the list would still call them complete", async () => {
  const x = await here(ALL, { lenderId: "bfin" }), id = await make(HR, { applicationId: x.app }, true);
  await download(HR, id);
  await prisma.paper.updateMany({ where: { applicationId: x.app, askId: "licence" }, data: { expiresOn: new Date(addDays(await companyToday(), -1)) } });
  await refused(sendPart(HR, id, 1), /make a new one/);
});

t("a paper that waits, was asked for again or has expired doesn't make anybody complete, and one not accepted never goes out", async () => {
  const x = await here(ALL.filter((a) => a !== "education"), { lenderId: "bfin" });
  await addPaper(x.me, x.app, { askId: "education", file: jpg() });
  const today = await companyToday(), missing = async () => (await lookAt(HR, { applicationId: x.app }))!.people[0].missing;
  assert.deepEqual(await missing(), ["Highest education"]);
  assert.equal((await lookAt(HR, { applicationId: x.app }))!.all.files, 6);
  await answerPaper(HR, (await prisma.paper.findFirstOrThrow({ where: { applicationId: x.app, askId: "education" } })).id, { yes: true });
  assert.deepEqual(await missing(), []);
  await prisma.paper.updateMany({ where: { applicationId: x.app, askId: "licence" }, data: { expiresOn: new Date(today) } });
  assert.deepEqual(await missing(), [], "its last day");
  await prisma.paper.updateMany({ where: { applicationId: x.app, askId: "licence" }, data: { expiresOn: new Date(addDays(today, -1)) } });
  assert.deepEqual(await missing(), ["Driving licence (expired)"]);
});

t("it holds exactly those files, byte for byte, a list without PAN or Aadhaar, and is logged before the first byte and at each download", async () => {
  await prisma.fieldIdentity.update({ where: { applicationId: full.app }, data: { pan: "x", panPrint: PAN } });
  const id = await make(HR, { lenderId: "abank" }, true);
  const saved = await prisma.pack.findUniqueOrThrow({ where: { id } });
  assert.deepEqual([saved.byId, saved.forWhom, (saved.files as unknown[]).length], ["hema", "A Bank, yearly audit", 14]);
  assert.equal(await prisma.auditLog.count({ where: { action: "field.pack.make", entityId: id, actorId: "hema" } }), 1);
  assert.equal(/q\d+"/.test(JSON.stringify([saved.picked, saved.files]).replaceAll(/"applicationId":"[^"]+"/g, "")), false, "no names");
  const z = await download(HR, id), names = files(z);
  assert.deepEqual(names, [...[full, blr].flatMap((x) => ALL.map((a) => `${x.who} ${x.who}/${a}.pdf`)), "List.xlsx"].sort());
  for (const f of saved.files as { applicationId: string; sha256: string; paperId: string }[]) {
    const { name } = await prisma.paper.findUniqueOrThrow({ where: { id: f.paperId }, select: { name: true } }), who = f.applicationId.slice(0, -1);
    assert.equal(createHash("sha256").update(await z.file(`${who} ${who}/${name}`)!.async("nodebuffer")).digest("hex"), f.sha256);
  }
  const book = new ExcelJS.Workbook(); await book.xlsx.load((await z.file("List.xlsx")!.async("arraybuffer")) as never);
  const text = JSON.stringify(book.worksheets[0].getSheetValues());
  assert.ok(text.includes(full.who) && text.includes(blr.who) && !text.includes(part.who) && !text.includes(PAN) && !/pan|aadhaar/i.test(text.replace(/Aadhaar card, (front|back)|PAN card/g, "")));
  assert.equal(await prisma.auditLog.count({ where: { action: "field.pack.download", entityId: id } }), 1);
  await download(HR, id);
  assert.equal(await prisma.auditLog.count({ where: { action: "field.pack.download", entityId: id } }), 2);
});

t("all of them: whoever has nothing or not everything is on the list", async () => {
  const z = await download(HR, await make(HR, { lenderId: "abank" }));
  assert.equal(files(z).length, 17);
  const book = new ExcelJS.Workbook(); await book.xlsx.load((await z.file("List.xlsx")!.async("arraybuffer")) as never);
  assert.match(JSON.stringify(book.worksheets[0].getSheetValues()), new RegExp(`${part.who}.*Driving licence`));
});

t("pressed twice it is one pack; without a log line there is none; for nobody it isn't made; nothing in it, neither", async () => {
  const id = randomUUID();
  await Promise.all([make(HR, { applicationId: full.app }, true, id), make(HR, { applicationId: full.app }, true, id)]);
  assert.deepEqual([await prisma.pack.count({ where: { id } }), await prisma.auditLog.count({ where: { action: "field.pack.make", entityId: id } })], [1, 1]);
  await refused(makePack(HR, randomUUID(), { applicationId: full.app }, { forWhom: " ", onlyComplete: true }), /who it is for/);
  await refused(makePack(HR, randomUUID(), { applicationId: full.app }, { forWhom: "For 2345 6789 0124", onlyComplete: true }), /Aadhaar/);
  await refused(make(HR, { applicationId: part.app }, true), /Nobody/);
  await d.query(`CREATE FUNCTION no_log() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."action" LIKE 'field.pack.%' THEN RAISE EXCEPTION 'no log'; END IF; RETURN NEW; END $$`);
  await d.query(`CREATE TRIGGER no_log BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION no_log()`);
  const packs = await prisma.pack.count();
  await assert.rejects(make(HR, { applicationId: full.app }, true)); await assert.rejects(sendPart(HR, id, 1));
  assert.equal(await prisma.pack.count(), packs);
  await d.query(`DROP TRIGGER no_log ON "AuditLog"`);
});

t("only HR who may see the offers there, only the maker downloads; people elsewhere are counted, not named", async () => {
  const mine = await make(HR, { lenderId: "abank" });
  for (const u of [RAVI, as("neha", "INTERVIEWER"), full.me]) assert.deepEqual([await lookAt(u, { lenderId: "abank" }), await sendPart(u, mine, 1), await packsOf(u)], [null, null, null]);
  await assert.rejects(make(RAVI, { lenderId: "abank" }));
  assert.equal(await sendPart(BOSS, mine, 1), null, "not even an admin gets another's");
  assert.deepEqual([await sendPart(HR, mine, 2), await sendPart(HR, mine, 0), await sendPart(HR, randomUUID(), 1)], [null, null, null]);
  await setEmployeeAccess(ADMIN, "hema", { everyone: false, entityIds: [], locationIds: ["pune"] });
  const look = (await lookAt(HR, { lenderId: "abank" }))!;
  assert.deepEqual([look.people.map((p) => p.applicationId).sort(), look.hidden], [[full, part].map((x) => x.app).sort(), 1]);
  assert.equal(JSON.stringify(look).includes(blr.who), false);
  await refused(sendPart(HR, mine, 1), /make a new one/i);
  await setEmployeeAccess(ADMIN, "hema", { everyone: true, entityIds: [], locationIds: [] });
  await prisma.employee.update({ where: { id: `${part.who}e` }, data: { workEmail: "hema@acme.example" } });
  const own = (await lookAt({ ...HR, email: "hema@acme.example" }, { lenderId: "abank" }))!;
  assert.deepEqual([own.people.some((p) => p.applicationId === part.app), own.hidden], [false, 1], "their own papers are another's to give");
  await prisma.employeeAccess.deleteMany({ where: { userId: "hema" } });
  assert.equal(await lookAt(HR, { lenderId: "abank" }), null, "HR without employees to look after");
  await setEmployeeAccess(ADMIN, "hema", { everyone: true, entityIds: [], locationIds: [] });
});

t("changed since, it isn't given again; a file that can't be opened breaks the download", async () => {
  const x = await here(ALL, { lenderId: "bfin" }), id = await make(HR, { applicationId: x.app });
  const broken = await prisma.paper.findFirstOrThrow({ where: { applicationId: x.app, askId: "pan" }, select: { id: true, data: true } });
  await prisma.paper.update({ where: { id: broken.id }, data: { data: Buffer.from("not sealed") }, select: { id: true } });
  await assert.rejects(download(HR, id));
  await prisma.paper.update({ where: { id: broken.id }, data: { data: broken.data }, select: { id: true } });
  await download(HR, id);
  const { sha256 } = await prisma.paper.findUniqueOrThrow({ where: { id: broken.id }, select: { sha256: true } });
  await prisma.paper.update({ where: { id: broken.id }, data: { sha256: "0".repeat(64) }, select: { id: true } });
  await refused(sendPart(HR, id, 1), /make a new one/i);
  await prisma.paper.update({ where: { id: broken.id }, data: { sha256 }, select: { id: true } });
  await prisma.paper.delete({ where: { id: broken.id } });
  await refused(sendPart(HR, id, 1), /make a new one/i);
  const list = (await packsOf(HR))!;
  assert.ok(list.some((p) => p.id === id && p.what === x.who && p.parts === 1));
});

t("more than 150 MB comes in parts, nobody split over two, every file once", async () => {
  const people = [];
  for (let i = 0; i < 4; i++) { const x = await here([], { lenderId: "bfin", cityId: "mumbai" }); people.push(x); for (const a of ["pan", "resume"]) await add(x, a); }
  await prisma.paper.updateMany({ where: { applicationId: { in: people.map((x) => x.app) } }, data: { size: 40_000_000 } }); // as if
  const look = (await lookAt(HR, { lenderId: "bfin" }))!, id = await make(HR, { lenderId: "bfin" }), { files: all, parts } = await prisma.pack.findUniqueOrThrow({ where: { id } });
  const of = all as { part: number; applicationId: string; paperId: string; size: number }[];
  assert.deepEqual([parts, look.all.parts], [4, 4], "two of 80 MB don't fit together");
  assert.ok(people.every((x) => new Set(of.filter((f) => f.applicationId === x.app).map((f) => f.part)).size === 1));
  assert.equal(new Set(of.map((f) => f.paperId)).size, look.all.files);
  const got = (await Promise.all([1, 2, 3, 4].map(async (p) => files(await download(HR, id, p))))).flat();
  assert.deepEqual([got.length, got.filter((f) => f === "List.xlsx").length], [look.all.files + 4, 4]);
});

t("switched off, there is no pack and none is given", async () => {
  const id = await make(HR, { applicationId: full.app });
  await switchPapers(ADMIN, false);
  assert.deepEqual([await lookAt(HR, { lenderId: "abank" }), await sendPart(HR, id, 1), await packsOf(HR)], [null, null, null]);
  await switchPapers(ADMIN, true);
});

t("on the employee record: HR sees the papers from their mandate, they see their own, and nobody else sees any", async () => {
  const [seen] = await papersOfEmployee(HR, `${full.who}e`);
  assert.deepEqual([seen.id, seen.answers, seen.own], [full.app, true, false]);
  assert.deepEqual((await papersOfEmployee(full.me, `${full.who}e`)).map((p) => [p.id, p.own]), [[full.app, true]]);
  assert.deepEqual(await papersOfEmployee(part.me, `${full.who}e`), []);
  assert.deepEqual(await papersOfEmployee(HR, "nobody"), []);
});

t("a pick from the page is read as a lender, a state or a person, and nothing else", async () => {
  assert.deepEqual([pickFrom("lender:a"), pickFrom("state:b"), pickFrom("person:c")], [{ lenderId: "a" }, { stateId: "b" }, { applicationId: "c" }]);
  for (const s of ["", "lender:", "city:a", "a", `person:${"x".repeat(65)}`]) assert.equal(pickFrom(s), null, s);
});
