// employee-timeline task 4 (AC-5, FR-C1 to FR-C5): marking a promotion, and its letter.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { lettersOf, makeLetterFor, openEmployeeFile, releaseLetter } from "../../src/lib/exit/letters";
import { listTemplates, saveTemplate } from "../../src/lib/offers/templates";
import { checked } from "../../src/lib/offers/files";
import { makeLetter } from "../../src/lib/offers/pdf";
import { STARTERS } from "../../src/lib/offers/letter";
import { changeValues, correctChange, markPromotion, undoChange, type Values } from "../../src/lib/people/changes";
import { historyOf } from "../../src/lib/people/record";
import { admin, as, HR, hrPune, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World, plain: string, silent: string;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "OrgItem"(id, kind, name) VALUES ('officer', 'DESIGNATION', 'Field officer'), ('lead', 'DESIGNATION', 'Team lead'), ('head', 'DESIGNATION', 'Area head')`);
  await asHome(async () => {
    w = await leaveWorld(d);
    plain = await saveTemplate(HR, null, { name: "Promoted", purpose: "PROMOTION", body: STARTERS.PROMOTION });
    silent = await saveTemplate(HR, null, { name: "Silent", purpose: "PROMOTION", body: "Well done {{name}}." });
  });
});
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const version = async (id: string) => (await prisma.employee.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;
const change = async (id: string, startsOn: string, values: Values, promotion = false) => changeValues(HR, id, await version(id), { values, startsOn, reason: "Good year", promotion });
const marked = async (id: string) => (await prisma.employmentChange.findMany({ where: { employeeId: id, promotion: true, current: true }, orderBy: [{ startsOn: "asc" }, { field: "asc" }], include: { item: true } })).map((r) => r.item!.name);
const row = async (id: string, item: string) => (await prisma.employmentChange.findFirstOrThrow({ where: { employeeId: id, itemId: item, current: true }, select: { id: true } })).id;
const from = (templateId: string) => ({ templateId, typed: {} });
const letter = async (id: string, promotedOn: string, x: Parameters<typeof makeLetterFor>[3] = from(plain)) => makeLetterFor(await admin(), id, "PROMOTION", x, { promotedOn });

t("a change can be a promotion when it moves the job or the grade, and only those rows are marked", async () => {
  await change(w.ids.dev, "2025-01-01", { DESIGNATION: "officer", GRADE: "g3" });
  assert.deepEqual(await marked(w.ids.dev), []);
  await refused(change(w.ids.dev, "2026-01-01", { DEPARTMENT: "risk" }, true), /A promotion changes the designation or the grade/);
  await refused(change(w.ids.dev, "2026-01-01", { DEPARTMENT: "risk", GRADE: "g3" }, true), /A promotion changes the designation or the grade/);
  await refused(change(w.ids.dev, "2023-01-01", { GRADE: "g4" }, true), /day they join/);
  await change(w.ids.dev, "2026-01-01", { DESIGNATION: "lead", DEPARTMENT: "risk" }, true);
  assert.deepEqual(await marked(w.ids.dev), ["Team lead"]);
  const [g] = await historyOf(w.ids.dev, NOW);
  assert.deepEqual([g.promotion, g.lines.length], [true, 2]);
});

t("marked later and cleared again, for the whole day, on the record as it was loaded", async () => {
  const id = w.ids.bala;
  await change(id, "2025-01-01", { DESIGNATION: "officer" });
  await change(id, "2026-01-01", { DESIGNATION: "lead" });
  await change(id, "2026-01-01", { GRADE: "g4" });
  await change(id, "2026-02-01", { DEPARTMENT: "risk" });
  const v = await version(id);
  await markPromotion(HR, id, v, "2026-01-01", true);
  assert.deepEqual((await marked(id)).sort(), ["G4", "Team lead"]);
  await assert.rejects(markPromotion(HR, id, v, "2026-01-01", false), /Someone else changed this record/);
  await markPromotion(HR, id, await version(id), "2026-01-01", false);
  assert.deepEqual(await marked(id), []);
  await refused(markPromotion(HR, id, await version(id), "2026-02-01", true), /no change of designation or grade/i);
  await refused(markPromotion(HR, id, await version(id), "2023-01-01", true), /no change of designation or grade|day they join/i);
  assert.equal(await prisma.auditLog.count({ where: { action: "employee.promotion", entityId: id } }), 2);
});

t("the job and the grade of one day are one promotion, also when saved apart and ticked once (DESIGN row 6)", async () => {
  const id = w.ids.mira;
  await change(id, "2026-01-01", { DESIGNATION: "lead" }, true);
  await change(id, "2026-01-01", { GRADE: "g4" });
  await change(id, "2026-03-01", { GRADE: "g3" });
  await change(id, "2026-03-01", { DESIGNATION: "head", DEPARTMENT: "risk" }, true);
  assert.deepEqual((await marked(id)).sort(), ["Area head", "G3", "G4", "Team lead"]);
});

t("corrected, it stays a promotion; undone, the mark goes with it", async () => {
  const id = w.ids.bala;
  await markPromotion(HR, id, await version(id), "2026-01-01", true);
  await correctChange(HR, id, await version(id), await row(id, "lead"), { value: "head", startsOn: "2026-01-15", reason: "Typo" });
  assert.deepEqual((await marked(id)).sort(), ["Area head", "G4"]);
  await change(id, "2027-09-01", { GRADE: "g3" }, true);
  await undoChange(HR, id, await version(id), await row(id, "g3"));
  assert.deepEqual((await marked(id)).sort(), ["Area head", "G4"]);
});

t("its letter: only for a promotion, from a template that says what is new, and only from HR who manage them", async () => {
  const id = w.ids.dev;
  assert.deepEqual((await listTemplates("PROMOTION")).map((x) => x.name), ["Promoted", "Silent"]);
  await refused(letter(id, "2025-01-01"), /isn’t marked as a promotion/);
  await refused(letter(id, "nonsense"), /isn’t marked as a promotion/);
  await refused(letter(id, "2026-01-01", from(silent)), /says neither/);
  for (const v of [await as("mira"), await as("dev"), await hrPune()]) await refused(makeLetterFor(v, id, "PROMOTION", from(plain), { promotedOn: "2026-01-01" }), /not found/);
  const made = await letter(id, "2026-01-01");
  assert.equal(await openEmployeeFile(await as("dev"), made), null);
  await releaseLetter(await admin(), made);
  assert.ok(await openEmployeeFile(await as("dev"), made));
  assert.match((await lettersOf(id, true))[0].number!, /^2027-/);
});

t("made before its day; corrected, unmarked or undone since, it can't go out, uploaded or not", async () => {
  const id = w.ids.dev, day = "2027-08-01";
  await change(id, day, { DESIGNATION: "head" }, true);
  const own = async () => letter(id, day, { file: checked(await makeLetter("Acme India", "Made up"), "pdf", "Own.pdf") });
  const a = await letter(id, day), b = await own();
  await correctChange(HR, id, await version(id), await row(id, "head"), { value: "officer", startsOn: day, reason: "Typo" });
  for (const f of [a, b]) await refused(releaseLetter(await admin(), f), /promotion has changed since this letter was made/);
  const c = await letter(id, day), e = await own();
  assert.equal(await prisma.employeeFile.count({ where: { id: { in: [a, b] } } }), 0, "made again, it takes the place of the draft");
  await markPromotion(HR, id, await version(id), day, false);
  await refused(releaseLetter(await admin(), c), /promotion has changed/);
  await markPromotion(HR, id, await version(id), day, true);
  await releaseLetter(await admin(), e);
  const undone = (await prisma.employmentChange.findFirstOrThrow({ where: { employeeId: id, startsOn: new Date(day), current: true } })).id;
  await undoChange(HR, id, await version(id), undone);
  await refused(releaseLetter(await admin(), c), /promotion has changed/);
  assert.ok(await openEmployeeFile(await as("dev"), e), "what was given stays given");
});

t("drafts for two promotions stand side by side", async () => {
  const id = w.ids.chitra;
  await change(id, "2025-01-01", { GRADE: "g3" }, true);
  await change(id, "2026-01-01", { GRADE: "g4" }, true);
  await letter(id, "2025-01-01"); await letter(id, "2026-01-01");
  assert.equal((await lettersOf(id, false)).length, 2);
});

t("nobody who has left, and nobody on an agency’s payroll", async () => {
  await d.query(`INSERT INTO "FieldItem"(id, kind, name) VALUES ('agency', 'AGENCY', 'Made-up Staffing')`);
  await d.query(`UPDATE "EmploymentPeriod" SET "employerId" = 'agency' WHERE "employeeId" = '${w.ids.chitra}'`);
  await refused(letter(w.ids.chitra, "2026-01-01"), /agency’s payroll/);
  await d.query(`UPDATE "EmploymentPeriod" SET "employerId" = NULL, "lastDay" = '2027-05-01' WHERE "employeeId" = '${w.ids.chitra}'`);
  await refused(letter(w.ids.chitra, "2026-01-01"), /don't work here today/);
});
