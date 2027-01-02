// experienced-candidates tasks 2 to 5 and 11: people with no job yet, into a job and on to round 1, "already here?", and the day they go (AC-1, AC-3, AC-6, BR-1 to BR-3, BR-6).
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "@cantoo/pdf-lib";
import { already, tell } from "../../src/lib/candidates/already";
import { addProspect, changeProspect, deleteProspect, lastDayOf, openProspectFile, prospectFor, purgeProspects, putInJob } from "../../src/lib/candidates/prospects";
import { addByHand, statusOf, withdraw } from "../../src/lib/openings/apply";
import { newStatusLink } from "../../src/lib/openings/applicants";
import { moveIn } from "../../src/lib/openings/deciding";
import { saveOpening, setOpeningState } from "../../src/lib/openings/openings";
import { openResume } from "../../src/lib/openings/resume";
import { saveCompany } from "../../src/lib/company";
import { prisma, runAs } from "../../src/lib/db";
import { addDays, todayIn } from "../../src/lib/people/fields";
import type { Staff } from "../../src/lib/modules";
import type { SessionUser } from "../../src/lib/session";
import { ACTOR, asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, pdf: Uint8Array, job = "", job2 = "";
const today = todayIn("Asia/Kolkata"), actor = { ...ACTOR, today }, nextYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
const hr = { id: "admin", role: "SUPER_ADMIN", collegeId: null } as SessionUser;
const staff = (x: Partial<Staff>) => ({ id: "made", role: "STAFF", collegeId: null, staff: { role: "R", levels: { OPENINGS: "MANAGE", CANDIDATES: "SEE" }, ticks: [], organisations: [], openings: [], allMandates: false, ...x } }) as unknown as SessionUser;
type Typed = Record<string, string | File | null>;
const RAVI = { name: "Ravi Menon", email: "ravi@example.test", phone: "+91 98765 43210", link: "linkedin.com/in/ravi", note: "Knows Tally", source: "A friend", years: "6.5", company: "Acme", title: "Accountant", city: "Pune", noticeDays: "30", agreed: "yes" };
const form = (x: Typed = {}) => { const f = new FormData(); for (const [k, v] of Object.entries({ ...RAVI, key: randomUUID(), ...x })) if (v !== null) f.set(k, v); return f; };
const file = (bytes: Uint8Array = pdf, name = "ravi.pdf") => new File([new Uint8Array(bytes)], name);
const add = (x: Typed = {}) => asHome(() => addProspect(actor, form(x)));
const one = async <T>(sql: string) => (await d.query<{ n: T }>(sql))[0]?.n;
const logs = (id: string) => d.query<{ action: string; meta: unknown }>(`SELECT action, meta FROM "AuditLog" WHERE "entityId" = '${id}' ORDER BY "createdAt", id`);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  const make = (title: string) => saveOpening(actor, null, { title, roleId: "acc", description: "Look after the books.", entityId: "acme", locationId: "pune", departmentId: "sales", employmentType: "PERMANENT", places: 2, lastDay: null });
  await asHome(async () => {
    await saveCompany(ACTOR, { name: "Acme India", slug: "acme" });
    job = await make("Accountant"); job2 = await make("Auditor");
    for (const id of [job, job2]) await setOpeningState(actor, id, "OPEN");
    const { driveId } = await prisma.opening.findUniqueOrThrow({ where: { id: job } });
    await prisma.driveRound.create({ data: { driveId, order: 1, title: "Talk", kind: "INTERVIEW" } });
  });
  const p = await PDFDocument.create(); p.addPage().drawText("Ravi Menon, accountant"); pdf = new Uint8Array(await p.save());
});
beforeEach(async () => { if (hasTestDb) { await d.query(`DELETE FROM "Application"`); await d.query(`DELETE FROM "Prospect"`); await d.query(`DELETE FROM "User" WHERE role = 'CANDIDATE'`); } });
after(async () => { await d?.close(); });

test("somebody with no job is kept with everything typed, the words, the day they go and a sealed resume", opts, async () => {
  const id = await add({ file: file() });
  const p = (await asHome(() => prospectFor(id)))!;
  assert.deepEqual([p.name, p.email, p.phone, p.link, p.note, p.source], ["Ravi Menon", "ravi@example.test", "+91 98765 43210", "https://linkedin.com/in/ravi", "Knows Tally", "A friend"]);
  assert.deepEqual([Number(p.years), p.company, p.title, p.city, p.noticeDays, p.file?.name], [6.5, "Acme", "Accountant", "Pune", 30, "ravi.pdf"]);
  assert.match(p.consentText, /12 months from that day if they have no job yet/);
  assert.equal(p.deleteOn.toISOString().slice(0, 10), nextYear);
  assert.equal(await one(`SELECT count(*)::int AS n FROM "ProspectFile" WHERE position('%PDF'::bytea IN data) > 0`), 0, "sealed");
  assert.equal(await one(`SELECT count(*)::int AS n FROM "User" WHERE email = 'ravi@example.test'`), 0, "no sign-in (BR-1)");
  assert.ok(!/ravi|98765/i.test(JSON.stringify(await logs(id))), "the log holds no name, email or phone");
});

test("what is missing or wrong is said, and nothing is kept", opts, async () => {
  for (const [x, why] of [[{ name: "" }, /Enter their name/], [{ email: "", phone: "" }, /email or a phone/], [{ source: "" }, /how they came/], [{ agreed: null }, /Tick the box/], [{ years: "many" }, /years of experience/], [{ file: file(new Uint8Array([1, 2, 3])) }, /PDF or Word/]] as [Typed, RegExp][]) await refused(add(x), why);
  assert.equal(await one(`SELECT count(*)::int AS n FROM "Prospect"`), 0);
});

test("the same form pressed twice, even at once, is one person; with a job too", opts, async () => {
  const key = randomUUID();
  const ids = await Promise.all([add({ key }), add({ key }), add({ key })]);
  assert.equal(new Set([...ids, await add({ key })]).size, 1);
  const press = () => asHome(() => addByHand(actor, job, form({ key })));
  assert.equal(new Set([...(await Promise.all([press(), press()])), await press()]).size, 1);
  assert.deepEqual([await one(`SELECT count(*)::int AS n FROM "Prospect"`), await one(`SELECT count(*)::int AS n FROM "Application"`)], [1, 1]);
});

test("details and resume can be changed, and somebody deleted is gone with the resume", opts, async () => {
  const id = await add({ file: file() });
  await asHome(() => changeProspect(actor, id, form({ city: "Mumbai", email: "", agreed: null, file: file(pdf, "newer.pdf") })));
  const p = (await asHome(() => prospectFor(id)))!;
  assert.deepEqual([p.city, p.email, p.file?.name], ["Mumbai", null, "newer.pdf"]);
  await asHome(() => changeProspect(actor, id, form({ agreed: null })));
  assert.equal((await asHome(() => prospectFor(id)))!.file?.name, "newer.pdf", "no new file keeps the one there");
  await refused(asHome(() => changeProspect(actor, id, form({ email: "", phone: "" }))), /email or a phone/);
  await asHome(() => deleteProspect(actor, id));
  assert.equal(await one(`SELECT count(*)::int AS n FROM "ProspectFile"`), 0);
  await refused(asHome(() => deleteProspect(actor, id)), /no longer/);
  await refused(asHome(() => changeProspect(actor, id, form())), /no longer/);
});

test("their resume opens for whoever has all jobs, each opening is logged, and for nobody else (BR-5, BR-6)", opts, async () => {
  const id = await add({ file: file() });
  const open = (u: SessionUser) => asHome(() => openProspectFile(u, id));
  assert.deepEqual(Buffer.from((await open(hr))!.bytes), Buffer.from(pdf));
  assert.ok(await open(staff({ openings: null, levels: { OPENINGS: "SEE" } })));
  assert.equal((await logs(id)).filter((l) => l.action === "prospect.open").length, 2);
  for (const u of [staff({ openings: [job] }), staff({ openings: null, levels: { CANDIDATES: "MANAGE" } }), { ...hr, role: "COLLEGE_ADMIN", collegeId: "x" }, { ...hr, role: "VIEWER" }, { ...hr, role: "INTERVIEWER" }, { ...hr, role: "RECRUITER" }] as SessionUser[]) assert.equal(await open(u), null, u.role);
  assert.equal(await runAs("other", () => openProspectFile(hr, id)), null);
  assert.equal((await logs(id)).filter((l) => l.action === "prospect.open").length, 2);
});

test("into a job with nothing typed again, then to round 1 (AC-3)", opts, async () => {
  const id = await add({ file: file() }), before = (await asHome(() => prospectFor(id)))!;
  const to = await asHome(() => putInJob(actor, id, job));
  assert.equal(await one(`SELECT count(*)::int AS n FROM "Prospect"`), 0);
  const a = await asHome(() => prisma.application.findUniqueOrThrow({ where: { id: to } }));
  assert.deepEqual([a.name, a.email, a.phone, a.link, a.note, a.source, Number(a.years), a.company, a.title, a.city, a.noticeDays], ["Ravi Menon", "ravi@example.test", "+91 98765 43210", "https://linkedin.com/in/ravi", "Knows Tally", "A friend", 6.5, "Acme", "Accountant", "Pune", 30]);
  assert.deepEqual([a.consentText, a.consentAt, a.addedById], [before.consentText, before.consentAt, "admin"]);
  assert.deepEqual(Buffer.from((await asHome(() => openResume(hr, to)))!.bytes), Buffer.from(pdf));
  const { moved, failed } = await asHome(() => moveIn(actor, job, [{ id: to }]));
  assert.deepEqual([moved.map((m) => m.email), failed], [["ravi@example.test"], []]);
});

test("two people at once put them into one job, not two", opts, async () => {
  const id = await add();
  const r = await Promise.allSettled([job, job2, job].map((j) => asHome(() => putInJob(actor, id, j))));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  assert.deepEqual([await one(`SELECT count(*)::int AS n FROM "Application"`), await one(`SELECT count(*)::int AS n FROM "Prospect"`)], [1, 0]);
});

test("a job they are in, or one that is shut, leaves them waiting as they were", opts, async () => {
  const id = await add({ file: file() });
  await asHome(() => addByHand(actor, job, form({ name: "R. Menon", email: "RAVI@example.test", phone: "" })));
  await refused(asHome(() => putInJob(actor, id, job)), /already in that job/);
  await asHome(() => setOpeningState(actor, job2, "CLOSED"));
  await refused(asHome(() => putInJob(actor, id, job2)), /closed/);
  await asHome(() => setOpeningState(actor, job2, "OPEN"));
  await refused(asHome(() => putInJob(actor, id, "nothing")), /not found/);
  assert.equal((await asHome(() => prospectFor(id)))!.file?.name, "ravi.pdf");
  assert.equal(await one(`SELECT count(*)::int AS n FROM "Application"`), 1);
});

test("already here: by email without case or the last ten digits, among the waiting, applicants, accounts and employees", opts, async () => {
  const waiting = await add({ email: "w@example.test", phone: "098765 00001" });
  const applied = await asHome(() => addByHand(actor, job, form({ name: "Ap Plied", email: "a@example.test", phone: "+91 98765 00002" })));
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('stud', 'Stu Dent', 'CANDIDATE', 'x', 'S@Example.test')`);
  await d.query(`INSERT INTO "CandidateProfile"("userId", phone, "updatedAt") VALUES ('stud', '98765-00003', now())`);
  const worker = await person("Wor Ker", {}, "2023-01-01", "worker@example.test");
  await d.query(`INSERT INTO "EmployeePrivate"("employeeId", phone, "personalEmail", "updatedAt") VALUES ('${worker}', '9876500004', 'home@example.test', now()) ON CONFLICT ("employeeId") DO UPDATE SET phone = EXCLUDED.phone, "personalEmail" = EXCLUDED."personalEmail"`);
  const find = async (email: string | null, phone: string | null = null) => (await asHome(() => already([{ email: "nobody@example.test", phone: null }, { email, phone }]))).map((x) => [x.n, x.kind, x.id]);
  assert.deepEqual(await find("W@example.test"), [[1, "waiting", waiting]]);
  assert.deepEqual(await find(null, "+91 98765 00001"), [[1, "waiting", waiting]]);
  assert.deepEqual(await find("x@example.test", "9876500002"), [[1, "applied", applied]]);
  assert.deepEqual(await find("s@example.test", "9876500003"), [[1, "account", "stud"]], "found both ways, said once");
  assert.deepEqual(await find("WORKER@example.test"), [[1, "works", worker]]);
  assert.deepEqual(await find("home@example.test", "0091 98765 00004"), [[1, "works", worker]]);
  assert.deepEqual(await find("asha@example.test"), [[1, "works", "admin"]], "whoever signs in to work here");
  assert.deepEqual(await find("w%@example.test"), [], "letters, not patterns");
  assert.deepEqual(await find(null, null), []);
  assert.deepEqual(await runAs("other", () => already([{ email: "w@example.test", phone: null }])), []);
  await asHome(() => moveIn(actor, job, [{ id: applied }]));
  const account = await one<string>(`SELECT "userId" AS n FROM "Application" WHERE id = '${applied}'`);
  assert.deepEqual(await find("a@example.test", "9876500002"), [[1, "account", account]], "in the rounds they are one person, not two");
});

test("who it may be is told only to those who may see them (BR-2)", opts, async () => {
  const waiting = await add({ email: "w@example.test", phone: null });
  const applied = await asHome(() => addByHand(actor, job, form({ name: "Ap Plied", email: "a@example.test", phone: null })));
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('stud', 'Stu Dent', 'CANDIDATE', 'x', 's@example.test')`);
  const say = (u: SessionUser, email: string) => asHome(async () => (await tell(u, await already([{ email, phone: null }]))).map((x) => [x.text, x.href]));
  assert.deepEqual(await say(hr, "w@example.test"), [["Ravi Menon, with no job yet", `/console/candidates/waiting/${waiting}`]]);
  assert.deepEqual(await say(hr, "a@example.test"), [["Ap Plied, in Accountant", `/console/openings/${job}/${applied}`]]);
  assert.deepEqual(await say(hr, "s@example.test"), [["Stu Dent", "/console/candidates/stud"]]);
  assert.deepEqual(await say(hr, "asha@example.test"), [["Someone who works or worked here", null]]);
  const HIDDEN = [[null, null]];
  assert.deepEqual(await say(staff({ openings: [job] }), "a@example.test"), [["Ap Plied, in Accountant", `/console/openings/${job}/${applied}`]]);
  for (const [u, email] of [[staff({ openings: [job2] }), "a@example.test"], [staff({ openings: [job] }), "w@example.test"], [staff({ openings: null }), "asha@example.test"], [staff({ openings: [job] }), "s@example.test"]] as const) assert.deepEqual(await say(u, email), HIDDEN, email);
});

test("twelve months from 29 February is the last of February, not a day later", () => {
  assert.deepEqual(["2028-02-29", "2027-02-28", "2027-01-31"].map((d) => lastDayOf(d as typeof today).toISOString().slice(0, 10)), ["2029-02-28", "2028-02-28", "2028-01-31"]);
});

test("twelve months after they agreed, the person and the resume are gone; not a day before (AC-6)", opts, async () => {
  const id = await add({ file: file() });
  await asHome(() => purgeProspects(addDays(nextYear, -1)));
  assert.ok(await asHome(() => prospectFor(id)));
  await asHome(() => purgeProspects(nextYear));
  assert.equal(await asHome(() => prospectFor(id)), null);
  assert.equal(await one(`SELECT count(*)::int AS n FROM "ProspectFile"`), 0);
  assert.equal((await logs(id)).at(-1)?.action, "prospect.purge");
  const other = await add({ file: file() }), to = await asHome(() => putInJob(actor, other, job));
  await asHome(() => purgeProspects(nextYear));
  assert.ok(await asHome(() => prisma.application.findUnique({ where: { id: to } })), "in a job, that job's rules count");
});

test("whoever withdraws from the rounds takes their work details along", opts, async () => {
  const id = await asHome(() => addByHand(actor, job, form()));
  const code = await asHome(() => newStatusLink(actor, id));
  await asHome(() => moveIn(actor, job, [{ id }]));
  assert.ok((await statusOf("acme", code))?.canWithdraw);
  await withdraw("acme", code);
  assert.deepEqual(await d.query(`SELECT years, company, "jobTitle", city, "noticeDays", phone FROM "Application" WHERE id = '${id}'`), [{ years: null, company: null, jobTitle: null, city: null, noticeDays: null, phone: null }]);
});
