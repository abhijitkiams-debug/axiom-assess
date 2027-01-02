// employee-timeline task 3 (AC-3, AC-6 to AC-9): every document of a person in one list, what is missing, and documents from before Axiom.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { lettersOf, makeLetterFor, openEmployeeFile, releaseLetter, removeDraft } from "../../src/lib/exit/letters";
import { decide, probationOf, setProbation } from "../../src/lib/exit/probation";
import { checked } from "../../src/lib/offers/files";
import { makeLetter } from "../../src/lib/offers/pdf";
import { personOn } from "../../src/lib/people/access";
import { addDocument, documentsOf, missingFor, takeOff } from "../../src/lib/people/documents";
import { admin, as, hrPune, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
before(async () => { if (!hasTestDb) return; d = await peopleDb(); await asHome(async () => { w = await leaveWorld(d); }); });
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const pdf = async (words: string, name = "scan.pdf") => checked(await makeLetter("Acme India", words), "pdf", name);
const png = (n: number) => checked(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, n]), "png", "scan.png");
const add = async (id: string, x: Partial<Parameters<typeof addDocument>[2]> & { file: Parameters<typeof addDocument>[2]["file"] }, v?: Awaited<ReturnType<typeof admin>>) =>
  addDocument(v ?? (await admin()), id, { what: "OFFER", day: "2021-03-01", name: "", seen: false, ...x });
const missing = async (id: string) => missingFor(await personOn(id, NOW), await documentsOf(id, "hr"));

t("an old document: HR first, then the person, then nobody; the file goes and the log keeps why", async () => {
  const id = w.ids.dev, f = await add(id, { file: await pdf("Old offer") });
  const [x] = await documentsOf(id, "hr");
  assert.deepEqual([x.name, x.group, x.day, x.number, x.seen, x.can, x.href], ["Offer letter.pdf", "joining", "2021-03-01", null, false, ["release", "takeOff"], `/api/employee-files/${f}`]);
  assert.deepEqual(await documentsOf(id, "own"), []);
  assert.equal(await openEmployeeFile(await as("dev"), f), null);
  await refused(removeDraft(await admin(), f), /Say why/);
  await releaseLetter(await admin(), f);
  const [own] = await documentsOf(id, "own");
  assert.deepEqual(Object.keys(own).sort(), ["day", "group", "href", "id", "name", "number"], "nothing about who added it");
  assert.ok(await openEmployeeFile(await as("dev"), f));
  await refused(takeOff(await admin(), f, " "), /why/i);
  await takeOff(await admin(), f, "It was somebody else’s");
  assert.deepEqual([await documentsOf(id, "hr"), await openEmployeeFile(await as("dev"), f), await openEmployeeFile(await admin(), f)], [[], null, null]);
  const { meta } = await prisma.auditLog.findFirstOrThrow({ where: { action: "employee.document.off", entityId: id } });
  assert.deepEqual(meta, { file: f, name: "Offer letter.pdf", day: "2021-03-01", why: "It was somebody else’s" });
  await refused(takeOff(await admin(), f, "Again"), /not found/);
});

t("a picture keeps its type; 'something else' needs a name, in any script", async () => {
  const id = w.ids.dev;
  await refused(add(id, { what: "OTHER", file: png(1) }), /name/i);
  const f = await add(id, { what: "OTHER", name: " मार्कशीट ", file: png(1), seen: true });
  assert.deepEqual([(await openEmployeeFile(await as("dev"), f))!.type, (await documentsOf(id, "own"))[0].name, (await documentsOf(id, "own"))[0].group], ["png", "मार्कशीट.png", "older"]);
});

t("refused and nothing kept: a wrong kind, a day that isn't one, in the future or too old, the same file again", async () => {
  const id = w.ids.bala, file = await pdf("Once");
  for (const what of ["GENERAL", "LEAVING", "constructor", ""]) await refused(add(id, { what, file }), /Choose what it is/);
  for (const day of ["", "2021-02-30", "2027-06-02", "1949-12-31"]) await refused(add(id, { day, file }), /day/i);
  assert.equal((await lettersOf(id, false)).length, 0);
  await add(id, { file });
  await refused(add(id, { what: "OTHER", name: "Same", file }), /“Offer letter.pdf” is this same file/);
  const twice = await pdf("Twice"), both = await Promise.allSettled([add(id, { file: twice }), add(id, { file: twice })]);
  assert.deepEqual(both.map((b) => b.status).sort(), ["fulfilled", "rejected"]);
  assert.equal((await lettersOf(id, false)).length, 2);
  await add(w.ids.chitra, { file }); // the same file for somebody else is fine
});

t("only HR who manage them: not a manager, themself, HR for elsewhere; and never one Axiom made", async () => {
  const file = await pdf("Not yours"), f = (await documentsOf(w.ids.bala, "hr"))[0].id;
  for (const v of [await as("mira"), await as("bala"), await hrPune()]) {
    await refused(add(w.ids.bala, { file }, v), /not found/);
    await refused(takeOff(v, f, "No"), /not found/);
    assert.equal(await openEmployeeFile(v, f), null);
  }
  const made = await makeLetterFor(await admin(), w.ids.bala, "GENERAL", { file: await pdf("Made", "Proof.pdf") });
  assert.deepEqual((await documentsOf(w.ids.bala, "hr")).find((x) => x.id === made)!.can, ["release", "remove"]);
  await releaseLetter(await admin(), made);
  await refused(takeOff(await admin(), made, "No"), /can’t be taken back/);
  const x = (await documentsOf(w.ids.bala, "hr")).find((y) => y.id === made)!;
  assert.deepEqual([x.group, x.seen, x.can, x.number!.slice(0, 5)], ["letters", true, [], "2027-"]);
});

t("what is missing: this time here only, a confirmation once confirmed, nobody of an agency, nobody who left", async () => {
  const id = w.ids.mira;
  assert.deepEqual(await missing(id), ["offer letter", "appointment letter"]);
  await add(id, { file: await pdf("M1"), day: "2022-12-01" });
  assert.deepEqual(await missing(id), ["appointment letter"]);
  await setProbation(await admin(), id, "2027-09-01", "Set");
  await decide(await admin(), (await probationOf(id))!.id, "CONFIRMED", "");
  assert.deepEqual(await missing(id), ["appointment letter", "confirmation letter"]);
  await add(id, { what: "CONFIRMATION", day: "2027-05-30", file: await pdf("M2") });
  await add(id, { what: "APPOINTMENT", day: "2023-01-01", file: await pdf("M3") });
  assert.deepEqual(await missing(id), []);
  // They were here before: what is from that time doesn't count for this one.
  await d.query(`INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn", "lastDay") VALUES ('before', '${id}', '2020-01-01', '2022-12-15')`);
  assert.deepEqual(await missing(id), ["offer letter"]);
  await d.query(`INSERT INTO "FieldItem"(id, kind, name) VALUES ('agency', 'AGENCY', 'Made-up Staffing')`);
  await d.query(`UPDATE "EmploymentPeriod" SET "employerId" = 'agency' WHERE "employeeId" = '${w.ids.chitra}'`);
  assert.deepEqual(await missing(w.ids.chitra), []);
  await add(w.ids.chitra, { what: "OTHER", name: "Agency note", file: await pdf("A") });
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2027-05-01' WHERE "employeeId" = '${w.ids.pune}'`);
  assert.deepEqual(await missing(w.ids.pune), []);
});

t("a mandate's papers stand where they belong: what the list of employees' papers doesn't know is under Other", async () => {
  const asks = ["pan", "resume", "dra", "marksheet", "made-by-hr"].map((id) => ({ id, papers: [{ id: `p-${id}`, name: id, state: "ACCEPTED", addedAt: new Date() }] }));
  const all = await documentsOf(w.ids.bala, "own", [{ asks }] as unknown as Parameters<typeof documentsOf>[2]);
  assert.deepEqual(Object.fromEntries(all.filter((x) => x.id.startsWith("p-")).map((x) => [x.name, x.group])), { pan: "identity", marksheet: "background", resume: "older", dra: "older", "made-by-hr": "older" });
});
