// roles-and-users ADR-016 D2, FR-3: what a company-made role can't get round, found by the security review of release 33.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { putMember, saveDesk } from "../../src/lib/desks/desks";
import { openEmployeeFile } from "../../src/lib/exit/letters";
import { setProbation, extend, probationOf } from "../../src/lib/exit/probation";
import { ticksFrom, type Tick } from "../../src/lib/modules";
import { checked } from "../../src/lib/offers/files";
import { makeLetter } from "../../src/lib/offers/pdf";
import { bossFrom, notBack, type Viewer } from "../../src/lib/people/access";
import { changeValues } from "../../src/lib/people/changes";
import { addDocument } from "../../src/lib/people/documents";
import { confirmImport, matchImport, matchView, previewImport, saveWords, startImport, undoImport } from "../../src/lib/people/import";
import type { Target } from "../../src/lib/people/import-read";
import { storyOf } from "../../src/lib/people/story";
import { admin, as, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
before(async () => { if (!hasTestDb) return; d = await peopleDb(); await asHome(async () => { w = await leaveWorld(d); }); });
after(async () => { await d?.close(); });

const number = async (id: string) => (await d.query<{ number: string }>(`SELECT number FROM "Employee" WHERE id = '${id}'`))[0].number;
/** Mira, who has a team, with a role of the company's own that looks after everyone. */
const made = async (ticks: Tick[] = []): Promise<Viewer> => {
  const v = await as("mira");
  return { ...v, scope: "all", staff: { id: v.userId, role: "STAFF", staff: { role: "Made", levels: { EMPLOYEES: "MANAGE", LETTERS: "MANAGE", ASSETS: "MANAGE" }, ticks: ticksFrom(ticks), organisations: [], openings: [], allMandates: false } } };
};

t("nobody is put under whoever has the role, directly or through their team", async () => {
  const v = await made(), mira = await number(w.ids.mira), under = await number(v.reports[0]), other = (await d.query<{ id: string; number: string }>(`SELECT id, number FROM "Employee"`)).find((e) => !v.reports.includes(e.id) && !v.selves.includes(e.id))!;
  await refused(bossFrom(v, mira), /under you/);
  await refused(bossFrom(v, under), /under you/);
  assert.equal(await bossFrom(v, other.number), other.id);
  assert.equal(await bossFrom(await admin(), mira), w.ids.mira, "a Company Admin as before");
});

const HEAD = "Employee Number,Employee Name,Date Of Joining,Legal Entity,Location,Worker Type,Reporting Manager Employee Number";
/** A file of people, up to its last step: what confirming it does. */
const file = async (v: Viewer, row: string, head = HEAD) => {
  const actor = { id: v.userId, today: NOW }, id = await startImport(actor, Buffer.from(`${head}\n${row}`), "people.csv", "PEOPLE"), m = await matchView(id);
  await matchImport(actor, id, { sheet: m.sheet, row: m.row, columns: m.columns as (Target | null)[], order: null, same: {} });
  await saveWords(actor, id, {});
  const p = await previewImport(v, id);
  return { id, actor, confirm: () => confirmImport(v, actor, id, { digest: p.digest, take: p.lines.flatMap((l) => l.changes.filter((c) => c.ask).map((c) => c.id)) }) };
};
const version = async (id: string) => (await d.query<{ version: number }>(`SELECT version FROM "Employee" WHERE id = '${id}'`))[0].version;

t("nor by a file", async () => {
  await refused((await file(await made(), `NEW-1,Nora New,2022-01-01,Acme India,Pune,Permanent,${await number(w.ids.mira)}`)).confirm(), /under you/);
  assert.equal((await d.query(`SELECT 1 FROM "Employee" WHERE number = 'NEW-1'`)).length, 0);
});

t("nor by taking back the change that moved somebody away from them", async () => {
  const a = { id: "admin", today: NOW };
  await changeValues(a, w.ids.bala, await version(w.ids.bala), { values: { MANAGER: w.ids.ceo }, startsOn: "2027-07-01", reason: "Moved" });
  const [away] = await d.query<{ id: string }>(`SELECT id FROM "EmploymentChange" WHERE "employeeId" = '${w.ids.bala}' AND "managerId" = '${w.ids.ceo}' AND current`);
  const [first] = await d.query<{ id: string }>(`SELECT id FROM "EmploymentChange" WHERE "employeeId" = '${w.ids.ceo}' LIMIT 1`);
  await refused(notBack(await made(), w.ids.bala, away.id), /under you/);
  await notBack(await admin(), w.ids.bala, away.id);
  await notBack(await made(), w.ids.ceo, first.id);
});

t("nor by undoing a file somebody else brought in, and their own they may", async () => {
  const row = async (n: string, boss: string) => `${n},Nora New,2022-01-01,Acme India,Pune,Permanent,${await number(boss)}`;
  const theirs = await file(await admin(), await row("NEW-2", w.ids.ceo));
  await theirs.confirm();
  await refused(undoImport(await made(), { id: w.ids.mira, today: NOW }, theirs.id), /Somebody else brought/);
  const own = await file(await made(), await row("NEW-3", w.ids.ceo));
  await own.confirm();
  await undoImport(await made(), own.actor, own.id);
  assert.equal((await d.query(`SELECT 1 FROM "Employee" WHERE number = 'NEW-3'`)).length, 0);
});

t("a file doesn't end anybody's work: that is for Exits, where HR answers a resignation", async () => {
  const [e] = await d.query<{ number: string; name: string; joined: string }>(`SELECT e.number, e.name, p."joinedOn"::text AS joined FROM "Employee" e JOIN "EmploymentPeriod" p ON p."employeeId" = e.id WHERE e.id = '${w.ids.chitra}'`);
  const row = `${e.number},${e.name},${e.joined.slice(0, 10)},Acme India,Bengaluru,Permanent,${await number(w.ids.mira)},2027-06-01,2027-06-15`, head = `${HEAD},Notice Date,Last Working Day`;
  const last = async () => (await d.query<{ on: string | null }>(`SELECT "lastDay"::text AS on FROM "EmploymentPeriod" WHERE "employeeId" = '${w.ids.chitra}'`))[0].on;
  await refused((await file(await made(), row, head)).confirm(), /Exits/);
  assert.equal(await last(), null);
  await (await file(await admin(), row, head)).confirm();
  assert.match((await last())!, /^2027-06-15/, "a Company Admin as before");
});

t("nobody puts themself on a desk, whose questions are private", async () => {
  await saveDesk(await admin(), null, { name: "Complaints", locationId: null, lettersWait: false });
  const [{ id }] = await d.query<{ id: string }>(`SELECT id FROM "Desk" WHERE name = 'Complaints'`);
  await refused(putMember(await made(), id, w.ids.mira, true), /yourself/);
  await putMember(await made(), id, w.ids.dev, true);
  await putMember(await admin(), id, w.ids.mira, false);
});

t("an added letter that says the pay needs the salary tick, and one that may be an identity paper the papers tick", async () => {
  const pdf = async (n: string) => checked(await makeLetter("Acme India", n), "pdf", `${n}.pdf`);
  const add = async (what: "OFFER" | "APPOINTMENT" | "PROMOTION" | "CONFIRMATION" | "OTHER") => addDocument(await admin(), w.ids.dev, { what, day: "2021-03-01", name: what === "OTHER" ? "Scan" : "", seen: false, file: await pdf(what) });
  const opens = async (id: string, ...ticks: Tick[]) => !!(await openEmployeeFile(await made(ticks), id));
  for (const what of ["OFFER", "APPOINTMENT", "PROMOTION"] as const) { const id = await add(what); assert.deepEqual([await opens(id), await opens(id, "PAPERS"), await opens(id, "SALARY")], [false, false, true], what); }
  const other = await add("OTHER"), plain = await add("CONFIRMATION");
  assert.deepEqual([await opens(other), await opens(other, "SALARY"), await opens(other, "PAPERS"), await opens(plain)], [false, false, true, true]);
  assert.ok(await openEmployeeFile(await admin(), other));
});

t("the timeline keeps why from whoever doesn't have the module", async () => {
  const a = await admin(), id = w.ids.dev;
  await setProbation(a, id, "2027-09-01", "Set");
  await extend(a, (await probationOf(id))!.id, "2027-11-01", "REMARK-slow");
  const words = async (shut: ("PROBATION" | "EXITS")[]) => JSON.stringify(await storyOf(id, NOW, "hr", shut));
  assert.match(await words([]), /REMARK-slow/);
  assert.doesNotMatch(await words(["PROBATION"]), /REMARK-slow|extended|Probation until/);
});
