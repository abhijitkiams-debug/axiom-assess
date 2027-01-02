// field-hiring task 12 (FR-A9, FR-A10, D7, D8, AC-8): the salary offered, what the letter may say of it, and who reads the rest. Made-up amounts, no two alike.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { extractText, getDocumentProxy } from "unpdf";
import { prisma } from "../../src/lib/db";
import { readPay, savePay, type Pay } from "../../src/lib/field/pay";
import { termsFor } from "../../src/lib/field/pay-parts";
import { findOffer, offerHistory } from "../../src/lib/offers/access";
import { checked } from "../../src/lib/offers/files";
import { joined, setAppointment } from "../../src/lib/offers/joining";
import { approve, candidateOffer, createOffer, inputOf, openFile, purgeOffers, recordPaper, revise, saveDraft, sendBack, submit, withdraw, type OfferInput } from "../../src/lib/offers/offers";
import { makeLetter } from "../../src/lib/offers/pdf";
import { saveTemplate } from "../../src/lib/offers/templates";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { fieldBasics, mandate, passed, someone } from "../helpers/field";
import { asHome, peopleDb, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const PAY: Pay = { base: 18437, variable: 4219, pf: 1873, tds: 947, fee: 8.37 };
const APART = ["947", "8.37"];
let d: Awaited<ReturnType<typeof peopleDb>>;
let asha: Viewer, hema: Viewer, blr: Viewer, template: string, uploaded: Uint8Array;
const textOf = async (bytes: Uint8Array) => (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true })).text.replace(/\s+/g, " ");
const actor = (v: Viewer) => ({ id: v.userId, today: TODAY });

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await fieldBasics(d.query);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('blrhr', 'Blr', 'HR', 'x', 'blr@example.test')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('hema', true, '{}', '{}', 'admin', now()), ('blrhr', false, '{}', '{blr}', 'admin', now())`);
  const viewer = (id: string, role: "SUPER_ADMIN" | "HR") => asHome(() => viewerFor({ id, role, email: null }, TODAY));
  [asha, hema, blr] = [await viewer("admin", "SUPER_ADMIN"), await viewer("hema", "HR"), await viewer("blrhr", "HR")];
  template = await asHome(() => saveTemplate(actor(asha), null, { name: "Field", body: "Dear {{name}}, fixed {{base pay}} and up to {{variable pay}} a month. Provident fund: {{provident fund}}. Kit: {{kit}}." }));
  uploaded = await makeLetter("Acme India", "A letter of the agency's own");
});
after(async () => { await d?.close(); });

const input = (over: Partial<OfferInput> = {}): OfferInput => ({ name: "Priya Nair", title: "Field officer", entityId: "acme", locationId: "pune", departmentId: null, gradeId: null, designationId: null, costCentreId: null, managerId: null,
  employmentType: "PERMANENT", joinOn: TODAY, answerBy: TODAY, letter: { templateId: template, typed: { kit: "a bag" } }, ...over });
/** An offer to somebody selected in a mandate; `k`: null for an ordinary offer. */
async function make(over: Partial<OfferInput> = {}, inMandate = true) {
  const k = await mandate(), who = await someone(k, { moved: "2026-12-22T06:00:00Z" });
  for (const r of [1, 2]) await passed(`${k}r${r}`, who, "2026-12-23T06:00:00Z");
  if (!inMandate) await prisma.mandate.delete({ where: { id: k } });
  return { id: await createOffer(hema, actor(hema), { candidateId: who, driveId: k }, input(over)), who, k };
}
const at = async (id: string) => (await prisma.offer.findUniqueOrThrow({ where: { id } })).revision;
const now = async (id: string) => (await findOffer(asha, id))!.now;
const letterOf = async (id: string) => textOf((await openFile(asha, (await now(id)).letterId!))!.bytes);
const send = async (id: string) => { await submit(hema, actor(hema), id, await at(id)); await approve(asha, actor(asha), id, await at(id)); };
const onPaper = async (id: string) => recordPaper(hema, actor(hema), id, await at(id), { file: checked(uploaded, "pdf", "Signed.pdf"), note: "Signed at the branch" });

test("the letter is made from the salary: base, variable and provident fund, and never the two that stay apart (D7, AC-8)", opts, () => asHome(async () => {
  const { id } = await make();
  assert.equal((await now(id)).letterId, null, "not made while the salary is missing");
  await refused(submit(hema, actor(hema), id, await at(id)), /salary/i);
  await savePay(hema, id, await at(id), PAY);
  const text = await letterOf(id);
  for (const said of ["Rs 18,437", "Rs 4,219", "Rs 1,873", "a bag"]) assert.ok(text.includes(said), `${said} in: ${text}`);
  for (const hidden of APART) assert.ok(!text.includes(hidden), hidden);
  await savePay(hema, id, await at(id), { ...PAY, base: 19001, pf: null });
  const again = await letterOf(id);
  assert.ok(again.includes("Rs 19,001") && again.includes("Provident fund: none") && !again.includes("18,437"), again);
  assert.equal(await prisma.offerFile.count({ where: { offerId: id } }), 1, "the letter it replaced is gone");
  await send(id);
  assert.equal((await prisma.offer.findUniqueOrThrow({ where: { id } })).state, "SENT");
}));

test("HR can't type the amounts into the letter instead, and an ordinary job's letter asks for them as before", opts, () => asHome(async () => {
  const typed = { kit: "a bag", "base pay": "Rs 99,999", "variable pay": "x", "provident fund": "x" };
  const { id } = await make({ letter: { templateId: template, typed } });
  await savePay(hema, id, await at(id), PAY);
  assert.ok(!(await letterOf(id)).includes("99,999"));
  const plain = await make({ letter: { templateId: template, typed } }, false);
  assert.ok((await letterOf(plain.id)).includes("Rs 99,999"));
  await refused(savePay(hema, plain.id, 1, PAY), /mandate/i);
  await send(plain.id); // without a salary beside it, as today
}));

test("whoever records the salary prepared the offer, so somebody else approves it; after that it stands, and a new version carries it on", opts, () => asHome(async () => {
  const { id } = await make();
  await savePay(asha, id, 1, PAY);
  await submit(hema, actor(hema), id, await at(id));
  await refused(approve(asha, actor(asha), id, await at(id)), /someone else/i);
  await refused(savePay(hema, id, await at(id), PAY), /waiting for approval/i);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('third', 'Third', 'SUPER_ADMIN', 'x', 'third@example.test')`);
  const third = await viewerFor({ id: "third", role: "SUPER_ADMIN", email: null }, TODAY);
  await approve(third, actor(third), id, await at(id));
  await refused(savePay(hema, id, await at(id), { ...PAY, base: 20000 }), /new version/i);
  const first = (await now(id)).id;
  await revise(hema, actor(hema), id, await at(id), { ...inputOf((await findOffer(hema, id))!), title: "Senior officer" });
  const second = (await now(id)).id;
  assert.notEqual(second, first);
  assert.deepEqual(await readPay(hema, id, second), PAY);
  assert.ok((await letterOf(id)).includes("Rs 18,437"));
  await savePay(hema, id, await at(id), { ...PAY, base: 21000 });
  assert.equal((await readPay(hema, id, first))!.base, 18437, "what was approved then");
  await send(id);
}));

test("an uploaded letter stays as it is; the salary beside it is still asked for", opts, () => asHome(async () => {
  const { id } = await make({ letter: { file: checked(uploaded, "pdf", "Theirs.pdf") } });
  const was = (await now(id)).letterId;
  await refused(submit(hema, actor(hema), id, 1), /salary/i);
  await savePay(hema, id, 1, PAY);
  assert.equal((await now(id)).letterId, was);
  await saveDraft(hema, actor(hema), id, await at(id), input({ letter: "keep", title: "Officer" }));
  assert.deepEqual(await readPay(hema, id, (await now(id)).id), PAY, "a change of terms keeps it");
  await submit(hema, actor(hema), id, await at(id));
  await sendBack(asha, actor(asha), id, await at(id), "Pay too low");
  await savePay(hema, id, await at(id), { ...PAY, base: 20000 });
}));

test("an offer accepted before there was a salary to record: it is added then, and a typing mistake can be put right", opts, () => asHome(async () => {
  const { id, k } = await make({ letter: { file: checked(uploaded, "pdf", "Old.pdf") } });
  await prisma.offerVersion.updateMany({ where: { offerId: id }, data: { submittedAt: new Date(), approvedById: "admin", approvedAt: new Date() } }); // as release 24 left it
  await prisma.offer.update({ where: { id }, data: { state: "SENT" } });
  await onPaper(id);
  const letter = (await now(id)).letterId;
  const was = { NODE_ENV: process.env.NODE_ENV, SETTINGS_KEY: process.env.SETTINGS_KEY }, revision = await at(id);
  delete process.env.SETTINGS_KEY;
  Object.assign(process.env, { NODE_ENV: "production" }); // sealed with the sign-in secret it would be lost the day that changes
  try { await refused(savePay(hema, id, revision, PAY), /SETTINGS_KEY/); } finally { for (const [k, x] of Object.entries(was)) if (x === undefined) delete process.env[k]; else Object.assign(process.env, { [k]: x }); }
  await savePay(hema, id, await at(id), PAY);
  await savePay(hema, id, await at(id), { ...PAY, tds: null });
  assert.equal((await readPay(hema, id, (await now(id)).id))!.tds, null);
  assert.equal((await now(id)).letterId, letter, "they signed that one");
  assert.ok(k);
}));

test("amounts are whole rupees and a sensible percentage, and a second save from an old page is told", opts, () => asHome(async () => {
  const { id } = await make();
  for (const [x, why] of [[{ base: 0 }, /base/i], [{ base: 1.5 }, /base/i], [{ base: NaN }, /base/i], [{ base: 1e9 }, /base/i], [{ variable: -1 }, /variable/i], [{ pf: 0.5 }, /provident/i], [{ tds: -3 }, /TDS/], [{ fee: 101 }, /fee/i], [{ fee: 8.123 }, /fee/i], [{ fee: "8" as never }, /fee/i]] as const) {
    await refused(savePay(hema, id, 1, { ...PAY, ...x } as Pay), why);
  }
  await savePay(hema, id, 1, { ...PAY, variable: 0, fee: null, tds: 0 });
  await refused(savePay(hema, id, 1, PAY), /Someone changed this offer/);
}));

test("only whoever may see the offer reads it, never the person themself, and each opening is logged first (D8)", opts, () => asHome(async () => {
  const { id, who } = await make();
  await savePay(hema, id, 1, PAY);
  const version = (await now(id)).id, opened = () => prisma.auditLog.count({ where: { action: "offer.pay-open", entityId: id } });
  assert.deepEqual(await readPay(asha, id, version), PAY);
  assert.equal(await opened(), 1);
  for (const [name, v] of [["HR of another place", blr], ["the person", { ...asha, userId: who }], ["nobody's viewer", { ...hema, scope: null }]] as const) assert.equal(await readPay(v, id, version), null, name);
  assert.equal(await readPay(asha, id, "no-such-version"), null);
  await prisma.employee.create({ data: { id: "hema-e", number: "H-1", name: "Hema", userId: "hema", candidateId: who } });
  assert.equal(await readPay(hema, id, version), null, "their own, made to another account of theirs");
  await prisma.employee.delete({ where: { id: "hema-e" } });
  await refused(savePay(blr, id, await at(id), PAY), /not found/i);
  assert.equal(await opened(), 1, "a refusal opens nothing");
  const log = JSON.stringify(await prisma.auditLog.findMany({ omit: { id: true, actorId: true, entityId: true, createdAt: true } })); // an id or a time may hold these digits
  for (const amount of ["18437", "4219", "1873", "8.37", "18,437"]) assert.ok(!log.includes(amount), `${amount} in the log`);
  const told = (await offerHistory((await findOffer(asha, id))!)).map((l) => l.text);
  assert.ok(told.includes("Salary recorded") && told.includes("Opened the salary"), told.join("; "));
}));

test("the person's own offer, the list of columns and the appointment letter give nothing away that stays apart (AC-8)", opts, () => asHome(async () => {
  const { id, who } = await make();
  await savePay(hema, id, 1, PAY);
  await send(id);
  const seen = JSON.stringify(await candidateOffer(who, TODAY)).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, ""); // a random id may spell "fee"
  assert.ok(!/pay|terms|apart|fee|tds/i.test(seen), seen);
  await onPaper(id);
  const employee = await joined(hema, id, await at(id), { number: "F-1", workEmail: null });
  await setAppointment(hema, id, await at(id), { templateId: template, typed: { kit: "a bag" } });
  const j = await prisma.joining.findUniqueOrThrow({ where: { offerId: id } });
  const text = await textOf((await openFile(asha, j.letterId!))!.bytes);
  assert.ok(text.includes("Rs 18,437") && !APART.some((a) => text.includes(a)), text);
  const [row] = await d.query<{ terms: string; apart: string }>(`SELECT terms, apart FROM "OfferPay" p JOIN "OfferVersion" v ON v.id = p."versionId" WHERE v."offerId" = '${id}'`);
  assert.ok(!/18437|4219/.test(row.terms) && !/947|8\.37/.test(Buffer.from(row.apart, "base64url").toString("latin1")), "sealed where it lies");
  assert.ok(employee);
}));

test("the part that stays apart can be opened in one file only, and nothing that makes a letter reaches it", () => {
  const all = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => ({ f, s: readFileSync(`src/${f}`, "utf8") }));
  assert.deepEqual(all.filter((x) => x.s.includes("offer-apart:")).map((x) => x.f), ["lib/field/pay-parts.ts"]);
  assert.deepEqual(all.filter((x) => /\bapartFor\b/.test(x.s)).map((x) => x.f).sort(), ["lib/field/pay-parts.ts", "lib/field/pay.ts"]);
  for (const f of ["lib/offers/offers.ts", "lib/offers/joining.ts", "lib/offers/letter.ts", "lib/offers/templates.ts", "lib/exit/letters.ts"]) assert.ok(!/field\/pay"/.test(all.find((x) => x.f === f)!.s), f);
});

test("30 days after an offer ended its salary is cleared, with its letter", opts, () => asHome(async () => {
  const { id } = await make();
  await savePay(hema, id, 1, PAY);
  const version = (await now(id)).id;
  await withdraw(hema, actor(hema), id, await at(id), "No need");
  await purgeOffers(TODAY);
  assert.ok(await termsFor(version), "still there on the day");
  await prisma.offer.update({ where: { id }, data: { endedAt: new Date("2026-10-01") } });
  await purgeOffers(TODAY);
  assert.equal(await termsFor(version), null);
}));
