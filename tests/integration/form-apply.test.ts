// apply-page tasks 4, 5, 13 and 14: applying with the long form, a profile without a job, and where all of it goes (AC-1 to AC-3, AC-7, AC-8, BR-3, BR-7, BR-8).
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PDFDocument } from "@cantoo/pdf-lib";
import { leaveProfile, profilePage, profileStatus, withdrawProfile } from "../../src/lib/candidates/site";
import { changeProspect, purgeProspects, putInJob } from "../../src/lib/candidates/prospects";
import { lastTold, openPay, personOf, readsPay } from "../../src/lib/candidates/told";
import type { SessionUser } from "../../src/lib/session";
import { apply, jobFor, statusOf, withdraw } from "../../src/lib/openings/apply";
import { exportApplicants, filterFrom, listApplicants } from "../../src/lib/openings/applicants";
import { readSheet } from "../../src/lib/sheets";
import { purgeOpenings } from "../../src/lib/openings/cleanup";
import { saveOpening, setOpeningState } from "../../src/lib/openings/openings";
import { moveIn } from "../../src/lib/openings/deciding";
import { EMPTY_PROFILE } from "../../src/lib/profile";
import { saveCompany } from "../../src/lib/company";
import { prisma } from "../../src/lib/db";
import { todayIn } from "../../src/lib/people/fields";
import { ACTOR, asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, pdf: Uint8Array, job = "", job2 = "";
const today = todayIn("Asia/Kolkata"), actor = { ...ACTOR, today }, nextYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;

const WORKED = { kind: "EXPERIENCED", city: "Pune", years: "6", months: "6", notice: "30", headline: "Six years of GST", skills: ["GST", "Tally"], jobs: [{ title: "Accountant", company: "Old Co", from: "2020-04" }], education: [{ level: "Graduate", institute: "Some Institute" }], note: "Can start soon" };
const FRESH = { kind: "FRESHER", city: "Pune", skills: ["Excel"], education: [{ level: "Graduate", institute: "Some Institute" }] };
type Typed = Record<string, string | File | null | object>;
const key = () => randomBytes(32).toString("base64url");
let ip = 0;
async function request(x: Typed = {}, from = `10.1.${ip >> 8}.${ip++ & 255}`) {
  const f = new FormData();
  const all: Typed = { name: "Ravi Menon", email: "ravi@example.test", phone: "+91 98765 43210", consent: "yes", key: key(), file: new File([new Uint8Array(pdf)], "ravi.pdf"), form: WORKED, ...x };
  for (const [k, v] of Object.entries(all)) if (v !== null) f.set(k, v instanceof File || typeof v === "string" ? v : JSON.stringify(v));
  const r = new Response(f), body = await r.arrayBuffer();
  return new Request("http://localhost/x", { method: "POST", body, headers: { "content-type": r.headers.get("content-type")!, "content-length": String(body.byteLength), "x-real-ip": from } });
}
const send = async (x: Typed = {}, to = job) => apply("acme", to, await request(x));
const leave = async (x: Typed = {}, slug = "acme") => leaveProfile(slug, await request(x));
type Said = Awaited<ReturnType<typeof apply>>;
const ok = (r: Said) => { assert.ok("link" in r, JSON.stringify(r)); return r.link.split("/").pop()!; };
const no = (r: Said, fields: string[], status = 400) => { assert.ok("error" in r, "it was taken"); assert.equal(r.status, status, r.error); assert.deepEqual(Object.keys(r.fields ?? {}).sort(), fields); return r; };
const set = (key: string, rule: string, more: object = {}) => asHome(() => prisma.formField.create({ data: { key, rule, ...more } }));
const last = () => asHome(() => prisma.application.findFirstOrThrow({ orderBy: { createdAt: "desc" }, include: { file: true } }));
const waiting = () => asHome(() => prisma.prospect.findMany({ include: { file: true } }));

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  const make = (title: string) => saveOpening(actor, null, { title, roleId: "acc", description: "Look after the books.", entityId: "acme", locationId: "pune", departmentId: "sales", employmentType: "PERMANENT", places: 2, lastDay: null });
  await asHome(async () => {
    await saveCompany(ACTOR, { name: "Acme India", slug: "acme" });
    job = await make("Accountant"); job2 = await make("Auditor");
    for (const id of [job, job2]) await setOpeningState(actor, id, "OPEN");
  });
  const p = await PDFDocument.create(); p.addPage().drawText("Ravi Menon, accountant"); pdf = new Uint8Array(await p.save());
});
beforeEach(async () => { if (hasTestDb) for (const t of ["RateLimit", "Application", "Prospect", "FormField"]) await d.query(`DELETE FROM "${t}"`); });
after(async () => { await d?.close(); });

test("a fresher and somebody with experience apply, and everything they said is kept (AC-1)", opts, async () => {
  await set("q1", "REQUIRED", { words: "Own a bike?", kind: "YESNO" });
  await set("expectedPay", "REQUIRED");
  ok(await send({ form: { ...WORKED, answers: { q1: "yes", other: "x" }, expectedPay: "9,00,000", secret: 1 } }));
  const a = await last();
  assert.deepEqual([a.kind, Number(a.years), a.company, a.title, a.city, a.noticeDays, a.note], ["EXPERIENCED", 6.5, "Old Co", "Accountant", "Pune", 30, "Can start soon"]);
  assert.deepEqual((a.profile as { headline: string }).headline, "Six years of GST");
  assert.deepEqual(a.answers, [{ id: "q1", words: "Own a bike?", kind: "YESNO", value: true }]);
  assert.ok(!JSON.stringify({ ...a, file: null }).match(/900000|9,00,000|secret/), "expected pay is sealed, and what wasn't asked is dropped");
  assert.equal(openPay(a), 900000);
  ok(await send({ email: "new@example.test", form: { ...FRESH, answers: { q1: "no" } } }));
  const b = await last();
  assert.deepEqual([b.kind, b.years, b.company, b.expectedPay], ["FRESHER", null, null, null]);
});

test("without a resume, or something required, nobody gets in, and each mistake is said at its place (AC-2)", opts, async () => {
  for (const go of [send, leave]) {
    no(await go({ file: null }), ["file"]);
    no(await go({ file: new File(["hello"], "cv.pdf") }), ["file"]);
    no(await go({ name: "", email: "x", phone: "1", consent: null, form: { ...WORKED, city: "", jobs: [] } }), ["city", "consent", "email", "jobs", "name", "phone"]);
    for (const form of ["{", "null", "5", "x".repeat(200_000)]) assert.ok("error" in (await go({ form })));
    assert.ok("error" in (await go({ trap: "http://spam.test" })), "only a robot fills that");
  }
  assert.ok("error" in (await leave({ form: null })), "a profile has no older form");
  assert.equal((await asHome(() => prisma.application.count())) + (await waiting()).length, 0);
});

test("the form as it is now counts, and comes back with what is missing", opts, async () => {
  await set("q1", "REQUIRED", { words: "Own a bike?", kind: "YESNO", openingId: job });
  const r = no(await send(), ["answers.q1"]);
  assert.equal(r.form!.questions[0].words, "Own a bike?");
  ok(await send({}, job2));
  await asHome(() => prisma.opening.update({ where: { id: job2 }, data: { takes: "FRESHER" } }));
  no(await send({}, job2), ["kind"]);
  assert.deepEqual((await jobFor("acme", job2))!.form.kinds, ["FRESHER"]);
  await asHome(() => prisma.opening.update({ where: { id: job2 }, data: { takes: null } }));
});

test("the form from before this release is still taken, and the rest is not asked (AC-8)", opts, async () => {
  ok(await send({ form: null, link: "linkedin.com/in/ravi", note: "Hello" }));
  const a = await last();
  assert.deepEqual([a.kind, a.profile, a.answers, a.link, a.note], [null, null, null, "https://linkedin.com/in/ravi", "Hello"]);
  const r = await send({ form: null, phone: "" });
  assert.ok("error" in r && /phone/.test(r.error), "an old page shows only this line");
});

test("a profile without a job is kept a year, seen and withdrawn by its link alone (AC-3, AC-7)", opts, async () => {
  const page = (await profilePage("acme"))!;
  assert.ok(page.open && page.form.fields.FRESHER.some((f) => f.key === "wanted"));
  const k = key(), code = ok(await leave({ key: k }));
  assert.equal(ok(await leave({ key: k })), code, "pressed twice");
  const [p, ...more] = await waiting();
  assert.equal(more.length, 0);
  assert.deepEqual([p.name, p.kind, p.source, p.addedById, p.deleteOn.toISOString().slice(0, 10), p.consentText, !!p.file], ["Ravi Menon", "EXPERIENCED", "Our site", "site", nextYear, page.consent, true]);
  assert.ok(!JSON.stringify({ ...p, file: null }).includes(code));
  assert.deepEqual(await profileStatus("acme", code), { sentOn: today, until: nextYear });
  assert.equal(await profileStatus("acme", key()), null);
  assert.equal(await statusOf("acme", code), null);
  assert.equal(await withdrawProfile("acme", key()), false);
  assert.equal(await withdrawProfile("acme", code), true);
  assert.equal((await waiting()).length + (await asHome(() => prisma.prospectFile.count())), 0);
  assert.equal(await withdrawProfile("acme", code), false);
  const log = await d.query<{ action: string }>(`SELECT action FROM "AuditLog" WHERE "entityId" = '${p.id}' ORDER BY "createdAt"`);
  assert.deepEqual(log.map((x) => x.action), ["prospect.create", "prospect.withdraw"]);
});

test("the same profile pressed twice at the same moment is one", opts, async () => {
  const k = key(), [a, b] = await Promise.all([leave({ key: k }), leave({ key: k })]);
  assert.equal(ok(a), ok(b));
  assert.equal((await waiting()).length, 1);
});

test("profiles can be switched off, and have a limit of their own (BR-8)", opts, async () => {
  for (let i = 0; i < 10; i++) await leaveProfile("acme", await request({ form: "{" }, "10.9.9.9"));
  const r = await leaveProfile("acme", await request({}, "10.9.9.9"));
  assert.ok("error" in r && r.status === 429);
  assert.ok("link" in (await apply("acme", job, await request({}, "10.9.9.9"))), "applying isn't held up by it");
  await set("profiles", "OFF");
  assert.equal((await profilePage("acme"))!.open, false);
  no(await leave(), [], 409);
  assert.equal(await profilePage("nobody"), null);
  assert.ok("error" in (await leave({}, "nobody")));
});

test("profiles leave room on the disk for applications, and wait for the company's name", opts, async () => {
  const [{ gb }] = await d.query<{ gb: number }>(`SELECT pg_database_size(current_database())::float8 / 1024 ^ 3 AS gb`), was = process.env.DATABASE_DISK_GB;
  process.env.DATABASE_DISK_GB = String(gb / 0.7);
  try {
    no(await leave(), [], 503);
    ok(await send());
  } finally { if (was === undefined) delete process.env.DATABASE_DISK_GB; else process.env.DATABASE_DISK_GB = was; }
  await d.query(`UPDATE "Company" SET name = 'Our company' WHERE id = 'home'`);
  try {
    assert.equal((await profilePage("acme"))!.open, false);
    no(await leave(), [], 409);
  } finally { await d.query(`UPDATE "Company" SET name = 'Acme India' WHERE id = 'home'`); }
});

test("into a job goes everything, and their link goes on working (AC-3)", opts, async () => {
  await set("expectedPay", "OPTIONAL");
  await set("q1", "OPTIONAL", { words: "Own a bike?", kind: "YESNO" });
  const code = ok(await leave({ form: { ...WORKED, expectedPay: "900000", answers: { q1: "no" } } }));
  const [p] = await waiting(), id = await asHome(() => putInJob(actor, p.id, job));
  const a = await last();
  assert.equal(a.id, id);
  assert.deepEqual([a.kind, a.profile, a.answers, openPay(a), a.source], ["EXPERIENCED", p.profile, p.answers, 900000, "Our site"]);
  assert.equal(await profileStatus("acme", code), null);
  assert.equal((await statusOf("acme", code))!.job, "Accountant");
  assert.equal(await withdraw("acme", code), true);
  assert.equal(await asHome(() => prisma.application.count()), 0);
});

test("HR corrects a profile and what they said stays; on its day all of it goes (AC-7)", opts, async () => {
  const code = ok(await leave({ form: { ...WORKED, notice: "SERVING", lastDay: today } }));
  const [p] = await waiting(), f = new FormData();
  for (const [k, v] of Object.entries({ name: "Ravi M", email: "ravi@example.test", source: "Our site", noticeDays: "60" })) f.set(k, v);
  await asHome(() => changeProspect(actor, p.id, f));
  const [q] = await waiting(), said = q.profile as Record<string, unknown>;
  assert.deepEqual([q.name, q.kind, said.headline, said.notice, said.lastDay], ["Ravi M", "EXPERIENCED", "Six years of GST", undefined, undefined]);
  await asHome(() => purgeProspects(nextYear));
  assert.equal((await waiting()).length, 0);
  assert.equal(await profileStatus("acme", code), null);
});

test("who is kept for an old offer, or withdrew from the rounds, loses what they said (AC-7)", opts, async () => {
  await set("expectedPay", "OPTIONAL");
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('cand', 'Ravi', 'CANDIDATE', 'x', 'ravi@example.test') ON CONFLICT DO NOTHING`);
  const left = (id: string) => d.query(`SELECT kind, profile, answers, "expectedPay", years FROM "Application" WHERE id = '${id}'`);
  const gone = [{ kind: null, profile: null, answers: null, expectedPay: null, years: null }];
  const code = ok(await send({ form: { ...WORKED, expectedPay: "900000" } })), a = await last();
  await d.query(`UPDATE "Application" SET "movedAt" = now(), "movedById" = 'admin', "userId" = 'cand' WHERE id = '${a.id}'`);
  assert.equal(await withdraw("acme", code), true);
  assert.deepEqual(await left(a.id), gone);

  ok(await send({ form: FRESH }, job2));
  const b = await last();
  const { driveId } = await asHome(() => prisma.opening.findUniqueOrThrow({ where: { id: job2 } }));
  await d.query(`UPDATE "Application" SET "movedAt" = now(), "movedById" = 'admin', "userId" = 'cand', "deleteOn" = '2026-01-01', note = NULL, link = NULL, phone = NULL, city = NULL WHERE id = '${b.id}'`);
  await d.query(`DELETE FROM "ApplicationFile" WHERE "applicationId" = '${b.id}'`);
  await d.query(`INSERT INTO "Offer"(id, "candidateId", "driveId", state, "endedAt") VALUES ('old', 'cand', '${driveId}', 'DECLINED', now())`);
  await asHome(() => purgeOpenings(today));
  assert.deepEqual(await left(b.id), gone, "also when the form is all that is left of them");
});

test("HR opens what they said; expected salary only with its tick, never as an interviewer", opts, async () => {
  await set("expectedPay", "OPTIONAL");
  ok(await send({ form: { ...WORKED, expectedPay: "900000" } }));
  const staff = (...ticks: string[]) => ({ role: "STAFF", staff: { ticks, levels: { OPENINGS: "SEE" } } }) as unknown as SessionUser, as = (role: string) => ({ role }) as SessionUser;
  for (const [u, may] of [[as("HR"), true], [as("SUPER_ADMIN"), true], [as("INTERVIEWER"), false], [as("VIEWER"), false], [as("COLLEGE_ADMIN"), false], [staff("SALARY"), true], [staff("DOWNLOADS"), false]] as const) assert.equal(readsPay(u), may, JSON.stringify(u));
  const a = await asHome(() => prisma.application.findFirstOrThrow({ include: { file: { select: { name: true, size: true } } } }));
  const seen = (u: SessionUser) => asHome(() => personOf(u, a, { id: job, takes: null }, "/x"));
  const hr = await seen(as("HR")), other = await seen(staff());
  assert.deepEqual([hr.name, hr.kind, hr.title, hr.years, hr.pay, hr.resume?.href, hr.profile.headline], ["Ravi Menon", "EXPERIENCED", "Accountant", "6.5 years", 900000, "/x", "Six years of GST"]);
  assert.equal(other.pay, null);
  assert.deepEqual({ ...other, pay: 900000 }, hr, "the rest is the same");
});

test("the list is filtered by facts, skills and answers, and the download has a column for each (AC-4)", opts, async () => {
  const ask = (key: string, kind: string, words: string, choices: string[] = []) => set(key, "OPTIONAL", { kind, words, choices });
  await ask("q-night", "YESNO", "=Can you work nights?"); await ask("q-tool", "ONE", "Which tool?", ["Tally", "Zoho"]); await ask("q-tongues", "MANY", "Which languages?", ["Hindi", "Marathi", "yes"]); await ask("q-why", "TEXT", "Why us?");
  await set("expectedPay", "OPTIONAL");
  ok(await send({ name: "Ravi", form: { ...WORKED, expectedPay: "900000", itSkills: [{ name: "SAP" }], answers: { "q-night": "yes", "q-tool": "Tally", "q-tongues": ["Hindi", "Marathi"], "q-why": "-1+1" } } }));
  ok(await send({ name: "Asha", email: "asha@example.test", phone: "98765 43211", form: { ...FRESH, answers: { "q-night": "no", "q-tool": "Zoho" } } }));
  await asHome(() => prisma.application.create({ data: { openingId: job, name: "Before", email: "before@example.test", source: "Our site", consentText: "yes", consentAt: new Date() } }));
  const found = async (x: Record<string, unknown>) => (await asHome(() => listApplicants({ ...filterFrom(job, x), page: 1 }))).rows.map((r) => r.name).sort().join(" ");
  for (const [x, names] of [
    [{}, "Asha Before Ravi"], [{ kind: "FRESHER" }, "Asha"], [{ kind: "EXPERIENCED" }, "Ravi"], [{ years: "6" }, "Ravi"], [{ years: "7" }, ""], [{ notice: "30" }, "Ravi"], [{ notice: "15" }, ""], [{ city: "pUNE" }, "Asha Ravi"], [{ city: "%" }, ""],
    [{ skill: "gst" }, "Ravi"], [{ skill: "sap" }, "Ravi"], [{ skill: "name" }, ""], [{ "a_q-night": "yes" }, "Ravi"], [{ "a_q-night": "no" }, "Asha"], [{ "a_q-tool": "Zoho" }, "Asha"], [{ "a_q-tongues": "Hindi" }, "Ravi"], [{ "a_q-tongues": "yes" }, ""],
    [{ "a_q-night": "yes", "a_q-tool": "Zoho" }, ""], [{ kind: "nobody", years: "x", notice: "7", city: ["a"], skill: " ", "a_'; drop": "1" }, "Asha Before Ravi"],
  ] as const) assert.equal(await found(x), names, JSON.stringify(x));
  const sheet = async (x: Record<string, unknown>, pay: boolean) => readSheet(await asHome(() => exportApplicants(actor, filterFrom(job, x), pay)), "a.xlsx");
  const all = await sheet({ kind: "EXPERIENCED" }, true), ravi = all.rows[0].cells;
  assert.equal(all.rows.length, 1);
  assert.deepEqual(["fresher or experienced", "years of experience", "current title", "current company", "current city", "notice period", "key skills", "it skills", "expected salary a year", "'=can you work nights?", "which tool?", "which languages?", "why us?"].map((c) => ravi[c]),
    ["Experienced", "6.5", "Accountant", "Old Co", "Pune", "30 days", "GST, Tally", "SAP", "900000", "Yes", "Tally", "Hindi, Marathi", "'-1+1"]);
  assert.match(ravi.employment, /^Accountant · Old Co · Apr 2020 to present$/);
  const without = await sheet({}, false);
  assert.equal(without.rows.length, 3);
  assert.ok(!/alary|900000/i.test(JSON.stringify(without)), "no tick, no salary");
});

test("how long somebody still serves is counted from today, not from the day they sent it", opts, async () => {
  ok(await send({ form: { ...WORKED, notice: "SERVING", lastDay: nextYear } }));
  const found = async (notice: string) => (await asHome(() => listApplicants({ ...filterFrom(job, { notice }), page: 1 }))).rows.length;
  assert.equal(await found("90"), 0);
  await d.query(`UPDATE "Application" SET profile = jsonb_set(profile, '{lastDay}', to_jsonb((current_date + 10)::text))`);
  assert.deepEqual([await found("0"), await found("15")], [0, 1]);
  await d.query(`UPDATE "Application" SET profile = jsonb_set(profile, '{lastDay}', to_jsonb((current_date - 10)::text))`);
  assert.equal(await found("0"), 1, "they left since");
});

test("moving somebody into the rounds doesn't hide what they said (AC-1)", opts, async () => {
  ok(await send({ email: "moved@example.test" }));
  const a = await last(), { driveId } = await asHome(() => prisma.opening.findUniqueOrThrow({ where: { id: job } }));
  await asHome(() => prisma.driveRound.create({ data: { driveId, order: 1, title: "Talk", kind: "INTERVIEW" } }));
  assert.deepEqual((await asHome(() => moveIn(actor, job, [{ id: a.id }]))).failed, []);
  const { userId } = await last(), row = await asHome(() => prisma.candidateProfile.findUniqueOrThrow({ where: { userId: userId! } }));
  assert.ok(row.updatedAt > a.createdAt, "moving in makes them a profile with a phone alone");
  const shown = (own: { updatedAt: Date } | null, p = EMPTY_PROFILE) => asHome(() => lastTold([a.id], own, p));
  assert.equal((await shown(row))?.id, a.id);
  assert.equal((await shown(null))?.id, a.id);
  assert.equal(await shown(row, { ...EMPTY_PROFILE, summary: "Wrote this later." }), null, "their own, when it is newer");
  assert.equal((await shown({ updatedAt: new Date(0) }, { ...EMPTY_PROFILE, summary: "Wrote this before." }))?.id, a.id);
});
