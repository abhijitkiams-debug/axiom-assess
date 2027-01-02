// employee-timeline task 2 (AC-1, AC-2, AC-4): one person's whole time here, as HR reads it and as they read it themself.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { cancelExit, confirmExit, openExit } from "../../src/lib/exit/exits";
import { makeLetterFor, releaseLetter, releaseLetters } from "../../src/lib/exit/letters";
import { decide, extend, giveView, probationOf, setProbation } from "../../src/lib/exit/probation";
import { checked } from "../../src/lib/offers/files";
import { approve, createOffer, recordPaper, submit } from "../../src/lib/offers/offers";
import { joined, recordAppointment } from "../../src/lib/offers/joining";
import { makeLetter } from "../../src/lib/offers/pdf";
import { changeValues, correctChange, markPromotion, setLeaving, undoChange, type Values } from "../../src/lib/people/changes";
import { addDocument } from "../../src/lib/people/documents";
import { storyOf, type HrEntry } from "../../src/lib/people/story";
import { admin, as, HR, leaveWorld, type World } from "../helpers/leave";
import { asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World, n = 0;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "OrgItem"(id, kind, name) VALUES ('officer', 'DESIGNATION', 'Field officer'), ('lead', 'DESIGNATION', 'Team lead')`);
  await asHome(async () => { w = await leaveWorld(d); });
});
after(async () => d?.close());
/** Gives something a day in the past, which the database refuses to anyone who isn't a test. */
const backdate = async (table: string, sql: string) => { for (const q of [`ALTER TABLE "${table}" DISABLE TRIGGER USER`, `UPDATE "${table}" ${sql}`, `ALTER TABLE "${table}" ENABLE TRIGGER USER`]) await d.query(q); };
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const file = async (name: string) => checked(await makeLetter("Acme India", `${name} ${++n}`), "pdf", name);
const version = async (id: string) => (await prisma.employee.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;
const change = async (id: string, startsOn: string, values: Values, reason: string, promotion = false) => changeValues(HR, id, await version(id), { values, startsOn, reason, promotion });
const row = async (id: string, itemId: string) => (await prisma.employmentChange.findFirstOrThrow({ where: { employeeId: id, itemId, current: true } })).id;
const line = (e: { day: string; title: string; docs: { name: string }[] }) => [e.day, e.title, ...e.docs.map((x) => x.name)].join(" | ");
const lines = (es: HrEntry[]) => es.map((e) => (e.state === "past" ? line(e) : `${line(e)} (${e.state})`));
/** A made-up person hired through Axiom, whose whole time here is known. */
async function whole(): Promise<string> {
  const v = (today: string) => admin(today), act = (today: string) => ({ id: "admin", today });
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "loginId", email) VALUES ('cand', 'Rahul Sharma', 'CANDIDATE', 'x', 'CAND', 'rahul@personal.test')`);
  const o = await createOffer(await v("2026-02-01"), act("2026-02-01"), { candidateId: "cand", driveId: null }, { name: "Rahul Sharma", title: "Field officer", entityId: "acme", locationId: "blr", departmentId: "risk", gradeId: "g3", designationId: "officer", costCentreId: null,
    managerId: w.ids.mira, employmentType: "PERMANENT", joinOn: "2026-03-02", answerBy: "2026-02-20", letter: { file: await file("Offer.pdf") } });
  await submit(await v("2026-02-01"), act("2026-02-01"), o, 1);
  // Nobody approves their own offer: another Super Admin does.
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('second', 'Second Admin', 'SUPER_ADMIN', 'x', 'second@example.test')`);
  const two = { ...(await v("2026-02-01")), userId: "second" };
  await approve(two, { id: "second", today: "2026-02-01" }, o, 2);
  await recordPaper(await v("2026-02-12"), act("2026-02-12"), o, 3, { file: await file("Signed.pdf"), note: "REMARK-paper" });
  const rev = async () => (await prisma.offer.findUniqueOrThrow({ where: { id: o } })).revision;
  const id = await joined(await v("2026-03-02"), o, await rev(), { number: "R-1", workEmail: null });
  await recordAppointment(await v("2026-03-02"), o, await rev(), await file("Appointment.pdf"));
  await backdate("OfferVersion", `SET "answeredAt" = '2026-02-12T20:00:00Z' WHERE "offerId" = '${o}'`); // past midnight in India: the 13th
  await backdate("Joining", `SET "signedAt" = '2026-03-02T05:00:00Z' WHERE "offerId" = '${o}'`);
  return id;
}

let id: string;
t("everything that happened, once and in order, for HR (AC-1)", async () => {
  id = await whole();
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('u-rahul', 'rahul', 'EMPLOYEE', 'x')`);
  await d.query(`UPDATE "Employee" SET "userId" = 'u-rahul' WHERE id = '${id}'`);
  await setProbation(await admin("2026-03-05"), id, "2026-09-01", "REMARK-set");
  const p = (await probationOf(id))!.id;
  await extend(await admin("2026-08-20"), p, "2026-12-01", "REMARK-extended");
  await giveView(await as("mira", "2026-11-20"), p, "EXTEND", "REMARK-view");
  await decide(await admin("2026-11-28"), p, "CONFIRMED", "REMARK-confirmed");
  await backdate("AuditLog", `SET "createdAt" = '2026-08-20T10:00:00Z' WHERE "entityId" = '${id}' AND meta->>'did' = 'extended'`);
  await backdate("Probation", `SET "decidedAt" = '2026-11-28T10:00:00Z' WHERE id = '${p}'`);
  const confirmed = await makeLetterFor(await admin(), id, "CONFIRMATION", { file: await file("Confirmed.pdf") });
  await releaseLetter(await admin(), confirmed);
  await change(id, "2026-12-15", { LOCATION: "pune" }, "REMARK-moved");
  await change(id, "2027-01-01", { DESIGNATION: "lead", MANAGER: w.ids.ceo }, "REMARK-promoted", true);
  await change(id, "2027-01-01", { GRADE: "g4" }, "REMARK-graded", true); // saved apart, and still one promotion
  await change(id, "2027-01-01", { DEPARTMENT: "sales" }, "REMARK-apart");
  const letter = await makeLetterFor(await admin(), id, "PROMOTION", { file: await file("Promoted.pdf") }, { promotedOn: "2027-01-01" });
  await releaseLetter(await admin(), letter);
  await makeLetterFor(await admin(), id, "GENERAL", { file: await file("DRAFT.pdf") });
  await addDocument(await admin(), id, { what: "OTHER", name: "Old reference", day: "2025-05-05", seen: false, file: await file("x.pdf") });
  await change(id, "2027-09-01", { DEPARTMENT: "risk" }, "REMARK-planned");
  await change(id, "2027-10-01", { DEPARTMENT: "sales" }, "REMARK-wrong");
  await undoChange(HR, id, await version(id), (await prisma.employmentChange.findFirstOrThrow({ where: { employeeId: id, startsOn: new Date("2027-10-01"), current: true } })).id);

  const hr = await storyOf(id, "2027-06-01", "hr");
  assert.deepEqual(lines(hr), [
    "2027-10-01 | Department: Sales (undone)",
    "2027-09-01 | Department: Risk (planned)",
    "2027-01-01 | Department: Sales",
    "2027-01-01 | Promoted to Team lead | Promoted.pdf",
    "2026-12-15 | Moved to Pune",
    "2026-11-28 | Probation confirmed | Confirmed.pdf",
    "2026-08-20 | Probation extended to 1 Dec 2026",
    "2026-03-02 | Joined as Field officer",
    "2026-03-02 | Appointment letter signed | Appointment letter",
    "2026-02-13 | Offer accepted | Offer letter",
    "2025-05-05 | Old reference | Old reference.pdf",
  ]);
  const up = hr[3];
  assert.deepEqual(up.lines, ["Before: Field officer", "New manager: Ceo, before Mira", "Grade: G4, before G3"]);
  assert.deepEqual(up.notes, ["REMARK-graded, by Asha Admin", "REMARK-promoted, by Asha Admin"]);
  assert.deepEqual([up.promotion, up.changes.length, hr[2].promotion, hr[5].promotion, hr.at(-4)!.promotion], [true, 3, null, null, null]);
  const first = hr[7];
  for (const s of ["Department: Risk", "Grade: G3", "Location: Bengaluru", "Manager: Mira", "Legal entity: Acme India", "Employment type: Permanent", "Probation until 1 Sept 2026"]) assert.ok(first.lines.includes(s), s);
});

t("they read the same facts, and nothing anybody said about them (AC-2)", async () => {
  const own = await storyOf(id, "2027-06-01", "own"), all = JSON.stringify(own);
  assert.deepEqual(own.map(line), [
    "2027-01-01 | Department: Sales", "2027-01-01 | Promoted to Team lead | Promoted.pdf", "2026-12-15 | Moved to Pune", "2026-11-28 | Probation confirmed | Confirmed.pdf",
    "2026-08-20 | Probation extended to 1 Dec 2026", "2026-03-02 | Joined as Field officer", "2026-03-02 | Appointment letter signed | Appointment letter", "2026-02-13 | Offer accepted | Offer letter",
  ]);
  assert.doesNotMatch(all, /REMARK|DRAFT|Asha|Old reference|planned|undone/);
  for (const e of own) assert.deepEqual(Object.keys(e).sort(), ["day", "docs", "lines", "title"]);
});

t("what is planned is theirs on its day, not the day before (AC-4)", async () => {
  await change(id, "2027-07-01", { DESIGNATION: "officer" }, "REMARK-later", true);
  const has = async (today: string) => (await storyOf(id, today, "own")).some((e) => e.day === "2027-07-01");
  assert.deepEqual([await has("2027-06-30"), await has("2027-07-01")], [false, true]);
});

t("a promotion moved to another day after its letter went out: the letter stands by itself", async () => {
  await correctChange(HR, id, await version(id), await row(id, "lead"), { value: "lead", startsOn: "2027-01-10", reason: "REMARK-typo" });
  await markPromotion(HR, id, await version(id), "2027-01-01", false); // the grade, which stayed on the 1st
  const own = await storyOf(id, "2027-06-01", "own"), by = own.find((e) => e.docs.some((x) => x.name === "Promoted.pdf"))!;
  assert.equal(by.title, "Promoted");
  assert.ok(own.some((e) => e.day === "2027-01-10" && e.title === "Promoted to Team lead" && !e.docs.length));
  const grade = own.find((e) => e.title === "Grade: G4")!;
  assert.deepEqual(grade.lines, ["Before: G3"]);
  assert.equal((await storyOf(id, "2027-06-01", "hr")).find((e) => e.title === "Grade: G4")!.promotion, false, "it could be marked again");
  assert.ok((await storyOf(id, "2027-06-01", "hr")).some((e) => e.state === "corrected"));
});

t("leaving: HR sees all of it; they see their own notice and last day once it is confirmed, never a cancelled one", async () => {
  const x = await openExit(await admin(), w.ids.dev, { kind: "RESIGNED", note: "REMARK-note" });
  const own = async (who: string) => (await storyOf(who, "2027-06-01", "own")).map((e) => e.title);
  const hr = async (who: string) => (await storyOf(who, "2027-06-01", "hr")).map((e) => e.title);
  assert.ok((await hr(w.ids.dev)).includes("Resigned") && !(await own(w.ids.dev)).includes("Resigned"));
  await confirmExit(await admin(), x, { noticeFrom: "2027-06-01", lastDay: "2027-07-30", version: await version(w.ids.dev), ...({ why: "REMARK-short" } as object) });
  assert.deepEqual((await own(w.ids.dev)).slice(0, 2), ["Last day", "Notice given"]);
  const leaving = await makeLetterFor(await admin(), w.ids.dev, "LEAVING", { file: await file("Relieving.pdf") });
  await releaseLetters(await admin(), x, "REMARK-early");
  assert.equal((await storyOf(w.ids.dev, "2027-06-01", "own"))[0].docs[0].href, `/api/employee-files/${leaving}`);
  await cancelExit(await admin(), x, "REMARK-stays");
  assert.ok(!(await own(w.ids.dev)).some((s) => /Last day|Notice|Exit/.test(s)));
  assert.ok((await hr(w.ids.dev)).includes("Exit cancelled"));
  assert.doesNotMatch(JSON.stringify(await storyOf(w.ids.dev, "2027-06-01", "own")), /REMARK|Relieving/);
});

t("the company ended it in probation: they read a last day and no other word (BR-4)", async () => {
  await setProbation(await admin(), w.ids.bala, "2027-08-01", "REMARK");
  await decide(await admin(), (await probationOf(w.ids.bala))!.id, "ENDED", "REMARK-ended", async (tx, periodId) => tx.exit.create({ data: { id: "bala-exit", periodId, kind: "DISMISSED", createdById: "admin" } }));
  await confirmExit(await admin(), "bala-exit", { noticeFrom: "2027-06-01", lastDay: "2027-07-01", version: await version(w.ids.bala), ...({ why: "REMARK" } as object) });
  const own = await storyOf(w.ids.bala, "2027-06-01", "own");
  assert.deepEqual(own.map((e) => e.title), ["Last day", "Joined"]);
  assert.ok((await storyOf(w.ids.bala, "2027-06-01", "hr")).some((e) => e.title === "Probation ended, they are leaving" && e.notes[0].startsWith("REMARK-ended")));
});

t("here twice, and brought in from elsewhere: both first days, and from when the past is known (FR-A8)", async () => {
  const who = w.ids.chitra;
  await setLeaving(HR, who, await version(who), { noticeFrom: null, lastDay: "2025-01-31", reason: "REMARK-moved away" });
  await d.query(`INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn") VALUES ('again', '${who}', '2026-01-01')`);
  await addDocument(await admin(), who, { what: "CONFIRMATION", name: "", day: "2023-07-01", seen: true, file: await file("c.pdf") });
  const own = await storyOf(who, "2027-06-01", "own");
  assert.deepEqual(own.map((e) => `${e.day} ${e.title}`), ["2026-01-01 Joined again", "2025-01-31 Last day", "2023-07-01 Letter confirming probation", "2023-01-01 Joined"]);
  await d.query(`UPDATE "Employee" SET "knownFrom" = '2023-01-01' WHERE id = '${w.ids.pune}'`);
  await d.query(`UPDATE "EmploymentPeriod" SET "joinedOn" = '2019-04-01' WHERE "employeeId" = '${w.ids.pune}'`);
  const [known, joinedFirst] = await storyOf(w.ids.pune, "2027-06-01", "hr");
  assert.deepEqual([known.title, joinedFirst.title, joinedFirst.lines], ["Known here from 1 Jan 2023", "Joined", []]);
  assert.ok(known.lines.includes("Location: Pune") && known.notes.includes("Before that: not known here"));
  assert.deepEqual(await storyOf(w.ids.pune, "2019-03-31", "own"), [], "not here yet");
});

t("a letter released before its promotion starts stands by itself for them (BR-3); a promotion corrected to none is none, and every page still opens", async () => {
  const who = w.ids.mira;
  await change(who, "2027-08-01", { DESIGNATION: "lead" }, "REMARK-soon", true);
  await releaseLetter(await admin("2027-06-01"), await makeLetterFor(await admin("2027-06-01"), who, "PROMOTION", { file: await file("Early.pdf") }, { promotedOn: "2027-08-01" }));
  const at = async (today: string) => (await storyOf(who, today, "own")).filter((e) => e.docs.length).map((e) => [e.title, e.docs[0].name]);
  assert.deepEqual([await at("2027-06-01"), await at("2027-08-01")], [[["Early", "Early.pdf"]], [["Promoted to Team lead", "Early.pdf"]]]);
  const made = await prisma.employmentChange.findFirstOrThrow({ where: { employeeId: who, field: "DESIGNATION", current: true } });
  await correctChange(HR, who, await version(who), made.id, { value: null, startsOn: "2027-08-01", reason: "REMARK-none" });
  assert.equal(await prisma.employmentChange.count({ where: { employeeId: who, current: true, promotion: true } }), 0);
  for (const all of [await storyOf(who, "2027-09-01", "own"), await storyOf(who, "2027-09-01", "hr")]) assert.ok(all.some((e) => e.title === "Designation: none"));
});

t("given notice for another reason, they read that too, once it is confirmed (FR-A2)", async () => {
  const x = await openExit(await admin(), w.ids.dev, { kind: "DISMISSED", note: "REMARK-note" });
  await confirmExit(await admin(), x, { noticeFrom: "2027-06-01", lastDay: "2027-07-30", version: await version(w.ids.dev), ...({ why: "REMARK-short" } as object) });
  assert.deepEqual((await storyOf(w.ids.dev, "2027-06-01", "own")).slice(0, 2).map((e) => e.title), ["Last day", "Notice given"]);
});
