// openings tasks 4 to 6: what anyone outside can see and do. The jobs, applying (BR-2, AC-A2 to AC-A4, AC-A8, AC-A9), where you stand (AC-A7), withdrawing (FR-A7).
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PDFDocument, PDFName, PDFString } from "@cantoo/pdf-lib";
import JSZip from "jszip";
import { newStatusLink, stagesOf } from "../../src/lib/openings/applicants";
import { askedFor, search } from "../../src/lib/openings/search";
import { apply, consentFor, jobFor, openJobs, statusOf, withdraw } from "../../src/lib/openings/apply";
import { setOpeningState, saveOpening } from "../../src/lib/openings/openings";
import { saveCompany } from "../../src/lib/company";
import { prisma, runAs } from "../../src/lib/db";
import { todayIn } from "../../src/lib/people/fields";
import { openBytes } from "../../src/lib/secrets";
import { ACTOR, asHome, peopleDb, person, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
let pdf: Uint8Array, docx: Uint8Array, job = "", theirs = "";
const today = todayIn("Asia/Kolkata");
const actor = { ...ACTOR, today };

const file = (bytes: Uint8Array, name = "resume.pdf") => new File([new Uint8Array(bytes)], name);
type Form = Record<string, string | File | null>;
const TOLD = { kind: "FRESHER", city: "Pune", skills: ["Excel"], education: [{ level: "Graduate", institute: "Some Institute" }] };
const FORM = (): Form => ({ name: "Meera Joshi", email: "meera@example.test", phone: "+91 98765 43210", form: JSON.stringify(TOLD), consent: "yes", key: randomBytes(32).toString("base64url"), from: "linkedin", file: file(pdf) });
let ip = 0;
/** As the browser sends it: the size is known before the body is read. */
async function request(x: Form = {}, from = `10.0.${ip >> 8}.${ip++ & 255}`, headers: Record<string, string> = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ ...FORM(), ...x })) if (v !== null) f.set(k, v);
  const r = new Response(f);
  const body = await r.arrayBuffer();
  return new Request("http://localhost/api/apply", { method: "POST", body, headers: { "content-type": r.headers.get("content-type")!, "content-length": String(body.byteLength), "x-real-ip": from, ...headers } });
}
const send = async (x: Form = {}, to = job, slug = "acme") => apply(slug, to, await request(x));
const ok = (r: Awaited<ReturnType<typeof apply>>) => { assert.ok("link" in r, JSON.stringify(r)); assert.match(r.link, /^\/c\/acme\/application\/[\w-]{43}$/); return r.link.split("/").pop()!; };
const no = async (r: ReturnType<typeof apply> | Awaited<ReturnType<typeof apply>>, why: RegExp, status = 400) => { const x = await r; assert.ok("error" in x, "it was taken"); assert.match([x.error, ...Object.values(x.fields ?? {})].join("\n"), why); assert.equal(x.status, status); };
const count = () => asHome(() => prisma.application.count());
const make = (x: object = {}) => saveOpening(actor, null, { title: "Accounts Executive", roleId: "acc", description: "Look after the books.\n\nIn Pune.", entityId: "acme", locationId: "pune", departmentId: "sales", employmentType: "PERMANENT", places: 2, lastDay: null, ...x });

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  await d.query(`INSERT INTO "JobRole"(id, name, "companyId") VALUES ('acc2', 'Their bookkeeping', 'other')`);
  await d.query(`INSERT INTO "OrgItem"(id, kind, name, "companyId") VALUES ('there', 'LOCATION', 'Elsewhere', 'other')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('known', 'Known Person', 'CANDIDATE', 'x', 'known@example.test')`);
  await asHome(async () => { await saveCompany(ACTOR, { name: "Acme India", slug: "acme" }); job = await make(); await setOpeningState(actor, job, "OPEN"); });
  await runAs("other", async () => {
    theirs = await saveOpening(actor, null, { title: "Their job", roleId: "acc2", description: "x", entityId: null, locationId: "there", departmentId: null, employmentType: null, places: 1, lastDay: null });
    await setOpeningState(actor, theirs, "OPEN");
  });
  const p = await PDFDocument.create(); p.addPage().drawText("Meera Joshi, accountant"); pdf = new Uint8Array(await p.save());
  const z = new JSZip(); z.file("word/document.xml", "<w:document/>"); docx = await z.generateAsync({ type: "uint8array" });
});
beforeEach(async () => { if (hasTestDb) await d.query(`DELETE FROM "RateLimit"`); });
after(async () => { await d?.close(); });

/* The jobs (task 4) */

test("the jobs page lists open jobs only, and search finds words, not patterns", opts, async () => {
  const [draft, paused, closed, last] = await asHome(async () => {
    const all = [await make({ title: "Draft job" }), await make({ title: "Paused job" }), await make({ title: "Closed job" }), await make({ title: "Closing job", description: "Mind the shop.", locationId: "blr", lastDay: today })];
    for (const id of all.slice(1)) await setOpeningState(actor, id, "OPEN");
    await setOpeningState(actor, all[1], "PAUSED"); await setOpeningState(actor, all[2], "CLOSED");
    return all;
  });
  const titles = async (q = "") => search((await openJobs("acme"))!.jobs, askedFor({ q }), new Date()).jobs.map((j) => j.title).sort();
  assert.deepEqual(await titles(), ["Accounts Executive", "Closing job"]);
  assert.deepEqual([await titles("PUNE"), await titles("sales exec"), await titles("%"), await titles("_")], [["Accounts Executive"], ["Accounts Executive"], [], []]);
  assert.deepEqual(await titles("account"), ["Accounts Executive"]);
  assert.equal((await openJobs("ACME"))!.company.name, "Acme India");
  assert.equal(await openJobs("nobody"), null);
  const state = async (id: string, slug = "acme") => (await jobFor(slug, id))?.open ?? null;
  assert.deepEqual([await state(job), await state(last), await state(closed)], [true, true, false]);
  for (const id of [draft, paused, theirs, "nothing", "x".repeat(100)]) assert.equal(await state(id), null, "not there");
  assert.equal(await state(theirs, "other"), true);
  await d.query(`UPDATE "Opening" SET "lastDay" = '2026-01-01' WHERE id = '${last}'`);
  assert.equal(await state(last), false, "past its last day it reads as closed");
  assert.deepEqual(await titles(), ["Accounts Executive"]);
  await d.query(`UPDATE "Company" SET status = 'SUSPENDED' WHERE id = 'home'`);
  assert.deepEqual([await openJobs("acme"), await state(job)], [null, null]);
  await d.query(`UPDATE "Company" SET status = 'ACTIVE' WHERE id = 'home'`);
});

test("a visitor is shown the job and nothing else about it", opts, async () => {
  assert.deepEqual(Object.keys((await jobFor("acme", job))!.job).sort(), ["department", "description", "education", "id", "lastDay", "left", "location", "pay", "since", "skills", "takes", "title", "type", "workMode", "yearsFrom", "yearsTo"]);
});

/* Applying (task 5) */

test("applying saves what was typed, the consent and a sealed resume, and makes no account (AC-A4, AC-A8)", opts, async () => {
  const users = await d.query(`SELECT count(*)::int n FROM "User"`);
  const code = ok(await send({ name: "  Meera   Joshi ", form: JSON.stringify({ ...TOLD, note: " I can start in May. " }) }));
  const a = await asHome(() => prisma.application.findFirstOrThrow({ orderBy: { createdAt: "desc" }, include: { file: true } }));
  assert.deepEqual([a.name, a.email, a.phone, a.note, a.source, a.userId, a.addedById], ["Meera Joshi", "meera@example.test", "+91 98765 43210", "I can start in May.", "LinkedIn", null, null]);
  assert.equal(a.consentText, consentFor("Acme India"));
  assert.match(a.consentText, /Acme India.*12 months/s);
  assert.deepEqual([a.file!.name, a.file!.type, a.file!.size], ["resume.pdf", "pdf", pdf.length]);
  assert.ok(!Buffer.from(a.file!.data).includes("%PDF"), "not readable in the database");
  assert.deepEqual(new Uint8Array(openBytes(a.file!.data, `application-file:${a.id}`)), pdf);
  assert.throws(() => openBytes(a.file!.data, "application-file:someone-else"));
  assert.ok(!JSON.stringify({ ...a, file: null }).includes(code), "the link itself is kept nowhere");
  assert.deepEqual(await d.query(`SELECT count(*)::int n FROM "User"`), users);
  const log = await asHome(() => prisma.auditLog.findMany({ where: { action: "application.create", entityId: a.id } }));
  assert.equal(log.length, 1);
  assert.doesNotMatch(JSON.stringify(log), /meera/i);
});

test("a known email and an unknown one get the same answer (BR-2, AC-A3)", opts, async () => {
  const shape = (r: object) => Object.entries(r).map(([k, v]) => [k, typeof v, String(v).length]);
  const [known, unknown, again] = [await send({ email: "known@example.test" }), await send({ email: "fresh@example.test" }), await send({ email: "known@example.test" })];
  assert.deepEqual(shape(known), shape(unknown));
  assert.deepEqual(shape(again), shape(unknown));
  assert.equal(new Set([known, unknown, again].map(ok)).size, 3, "each has a link of its own");
});

test("pressed twice, or sent again after the connection dropped: one application and the same link", opts, async () => {
  const [key, was] = [FORM().key, await count()];
  const all = await Promise.all([1, 2, 3].map(() => send({ key })));
  all.push(await send({ key }));
  assert.equal(new Set(all.map(ok)).size, 1);
  assert.equal(await count(), was + 1);
});

test("a job that isn't open takes nothing, also from a form opened earlier (AC-A2)", opts, async () => {
  const id = await asHome(() => make());
  const was = await count();
  const to = (s: "OPEN" | "PAUSED" | "CLOSED") => asHome(() => setOpeningState(actor, id, s));
  await no(send({}, id), /not found/i, 404);
  await to("OPEN"); await to("PAUSED");
  await no(send({}, id), /isn't taking applications/, 409);
  await to("CLOSED");
  await no(send({}, id), /isn't taking applications/, 409);
  await to("OPEN");
  await d.query(`UPDATE "Opening" SET "lastDay" = '2026-01-01' WHERE id = '${id}'`);
  await no(send({}, id), /isn't taking applications/, 409);
  await no(send({}, theirs), /not found/i, 404);
  await no(send({}, job, "nobody"), /not found/i, 404);
  assert.equal(await count(), was);
});

test("closing while an application is on its way: it is in before the close, or refused; never in with no date to go", opts, async () => {
  const id = await asHome(async () => { const x = await make(); await setOpeningState(actor, x, "OPEN"); return x; });
  const reqs = await Promise.all(Array.from({ length: 6 }, () => request()));
  await Promise.all([...reqs.map((r) => apply("acme", id, r)), asHome(() => setOpeningState(actor, id, "CLOSED"))]);
  assert.equal(await asHome(() => prisma.application.count({ where: { openingId: id, deleteOn: null } })), 0);
});

test("what is missing or wrong is said plainly, and nothing is saved", opts, async () => {
  const was = await count();
  for (const [x, why] of [
    [{ name: " " }, /name/], [{ name: "x".repeat(121) }, /name|long/], [{ email: "" }, /email/], [{ email: "meera" }, /email/], [{ phone: "" }, /phone/], [{ phone: "call me" }, /phone/], [{ phone: "12345" }, /phone/],
    [{ consent: null }, /tick/i], [{ consent: "" }, /tick/i], [{ key: "short" }, /reload/i], [{ key: null }, /reload/i],
  ] as [Form, RegExp][]) await no(send(x), why);
  assert.equal(await count(), was);
});

test("files are known by what they hold (AC-A9)", opts, async () => {
  const was = await count();
  const bad = await PDFDocument.create(); bad.addPage(); bad.catalog.set(PDFName.of("OpenAction"), bad.context.obj({ S: "JavaScript", JS: PDFString.of("app.alert(1)") }));
  await no(send({ file: null }), /resume/i);
  await no(send({ file: file(new Uint8Array()) }), /PDF or Word/);
  await no(send({ file: file(new TextEncoder().encode("MZ a program"), "resume.pdf") }), /PDF or Word/);
  await no(send({ file: file(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), "resume.doc") }), /Save it as PDF or Word \(\.docx\)/);
  await no(send({ file: file(pdf.slice(0, 200)) }), /damaged|could not be read/);
  await no(send({ file: file(await bad.save()) }), /script/);
  await no(send({ file: file(new Uint8Array(5 * 1024 * 1024 + 1).fill(37)) }), /too large/);
  assert.equal(await count(), was);
  ok(await send({ file: file(docx, "my cv.PDF") }));
  assert.equal((await asHome(() => prisma.applicationFile.findFirstOrThrow({ orderBy: { application: { createdAt: "desc" } } }))).type, "docx");
});

test("too much, or without a size, is refused before it is read", opts, async () => {
  const unread = (headers: Record<string, string>) => {
    const body = new ReadableStream({ pull() { throw new Error("it was read"); } }, { highWaterMark: 0 });
    return new Request("http://localhost/api/apply", { method: "POST", body, headers: { "content-type": "multipart/form-data; boundary=x", "x-real-ip": `10.9.0.${ip++ & 255}`, ...headers }, duplex: "half" } as RequestInit);
  };
  await no(apply("acme", job, unread({ "content-length": String(50 * 1024 * 1024) })), /too large/);
  await no(apply("acme", job, unread({})), /could not be read/, 411);
  await no(apply("acme", "nothing", unread({ "content-length": "500" })), /not found/i, 404);
});

test("20 an hour from one place, the 21st unread; 300 an hour for a company", opts, async () => {
  for (let i = 0; i < 20; i++) await no(apply("acme", job, await request({ consent: "" }, "10.8.0.1")), /tick/i);
  await no(apply("acme", job, await request({}, "10.8.0.1")), /hour/, 429);
  ok(await apply("acme", job, await request({}, "10.8.0.2")));
  await d.query(`UPDATE "RateLimit" SET n = 300 WHERE key = 'apply-company:home'`);
  await no(send(), /hour/, 429);
  assert.ok("link" in (await apply("other", theirs, await request({}))), "the other company is not held up");
});

test("a nearly full disk stops applications, not the rest", opts, async () => {
  process.env.DATABASE_DISK_GB = "0.001";
  await no(send(), /later/, 503);
  delete process.env.DATABASE_DISK_GB;
  ok(await send());
});

/* Where you stand (task 6) */

const last = () => asHome(() => prisma.application.findFirstOrThrow({ orderBy: { createdAt: "desc" } }));
const stage = async (code: string) => (await statusOf("acme", code))?.stage ?? null;

test("the status page says job, day and stage, and nothing else; a wrong link is not found (AC-A7)", opts, async () => {
  const code = ok(await send({ name: "Private Person" }));
  assert.deepEqual(await statusOf("acme", code), { job: "Accounts Executive", appliedOn: today, stage: "RECEIVED", canWithdraw: true });
  for (const [slug, c] of [["acme", ""], ["acme", "x"], ["acme", `${code}x`], ["acme", code.slice(1)], ["acme", code.toLowerCase()], ["other", code], ["nobody", code]]) assert.equal(await statusOf(slug, c), null, `${slug} ${c}`);
  const a = await last();
  assert.equal(await statusOf("acme", a.statusHash!), null, "the fingerprint is not the link");
  const next = await asHome(() => newStatusLink(actor, a.id));
  assert.equal(await stage(code), null, "the old link stops");
  assert.equal(await stage(next), "RECEIVED");
});

test("each stage, with an offer nobody approved yet reading “In progress”", opts, async () => {
  const code = ok(await send({ email: "stages@example.test" }));
  const { id } = await last();
  const { driveId } = await asHome(() => prisma.opening.findUniqueOrThrow({ where: { id: job } }));
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('stages', 'Stages', 'CANDIDATE', 'x')`);
  const app = (what: string) => d.query(`UPDATE "Application" SET ${what} WHERE id = '${id}'`);
  const now = async (want: string | null) => {
    assert.equal(await stage(code), want);
    assert.equal((await asHome(() => stagesOf([id]))).get(id) ?? null, want, "the list says the same");
  };
  await app(`"stoppedAt" = now(), "stoppedById" = 'admin', reason = 'SKILLS'`);
  await now("NOT_GOING_AHEAD");
  await app(`"stoppedAt" = NULL, "stoppedById" = NULL, reason = NULL, "movedAt" = now(), "movedById" = 'admin', "userId" = 'stages'`);
  await now("IN_PROGRESS");
  await d.query(`INSERT INTO "Offer"(id, "candidateId", "driveId", state) VALUES ('of1', 'stages', '${driveId}', 'DRAFT')`);
  await d.query(`INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "editorIds") VALUES ('ov1', 'of1', 1, 'Stages', 'Executive', 'acme', 'pune', '{admin}')`);
  await now("IN_PROGRESS");
  await d.query(`UPDATE "Offer" SET state = 'WAITING'`); await now("IN_PROGRESS");
  await d.query(`UPDATE "Offer" SET state = 'WITHDRAWN', "endedAt" = now()`); await now("IN_PROGRESS"); // they never knew of it
  await d.query(`ALTER TABLE "OfferVersion" DISABLE TRIGGER USER`);
  await d.query(`INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById") VALUES ('letter', 'of1', 'LETTER', 'x.pdf', 'pdf', 1, 'x', 'x', 'admin')`);
  await d.query(`UPDATE "OfferVersion" SET "letterId" = 'letter', "joinOn" = current_date + 30, "employmentType" = 'PERMANENT', "submittedAt" = now(), "approvedById" = 'hr', "approvedAt" = now()`);
  await d.query(`UPDATE "Offer" SET state = 'SENT', "endedAt" = NULL, "answerBy" = '${today}'`); await now("OFFER");
  assert.equal((await statusOf("acme", code))!.canWithdraw, false, "an offer is answered on its own page");
  assert.equal(await withdraw("acme", code), false);
  await d.query(`UPDATE "Offer" SET "answerBy" = '2026-01-01'`); await now("OFFER"); // HR may still extend it
  await d.query(`UPDATE "Offer" SET state = 'EXPIRED', "endedAt" = now()`); await now("NOT_GOING_AHEAD"); // closed for good
  await d.query(`UPDATE "Offer" SET state = 'DRAFT', "endedAt" = NULL, "answerBy" = '${today}'`); await now("OFFER"); // new terms are being prepared; the first are still theirs to read
  await d.query(`UPDATE "Offer" SET state = 'ACCEPTED'`); await now("OFFER");
  await d.query(`UPDATE "Offer" SET state = 'JOINED', "endedAt" = now(), "employeeId" = '${await person("Stages")}'`); await now("OFFER");
  for (const s of ["DECLINED", "NO_SHOW", "WITHDRAWN"]) { await d.query(`UPDATE "Offer" SET state = '${s}', "endedAt" = now(), "employeeId" = NULL`); await now("NOT_GOING_AHEAD"); }
});

test("withdrawing before the rounds deletes it at once; in the rounds, the resume and contact details", opts, async () => {
  const early = ok(await send({ email: "early@example.test" }));
  const a = await last();
  assert.equal(await withdraw("other", early), false);
  assert.equal(await withdraw("acme", early), true);
  assert.deepEqual([await stage(early), await withdraw("acme", early)], [null, false]);
  assert.deepEqual(await d.query(`SELECT id FROM "Application" WHERE id = '${a.id}' UNION ALL SELECT "applicationId" FROM "ApplicationFile" WHERE "applicationId" = '${a.id}'`), []);

  const [code, twin] = [ok(await send({ email: "late@example.test", form: JSON.stringify({ ...TOLD, note: "Hello" }) })), ok(await send({ email: "late@example.test" }))];
  const second = await last();
  const first = await asHome(() => prisma.application.findFirstOrThrow({ where: { email: "late@example.test", id: { not: second.id } } }));
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('late', 'Late', 'CANDIDATE', 'x')`);
  await d.query(`UPDATE "Application" SET "movedAt" = now(), "movedById" = 'admin', "userId" = 'late' WHERE id = '${first.id}'`);
  await d.query(`UPDATE "Application" SET "sameAsId" = '${first.id}' WHERE id = '${second.id}'`);
  assert.deepEqual([await stage(code), await stage(twin)], ["IN_PROGRESS", "RECEIVED"], "anyone can type someone else's email, so a link speaks only for its own form");
  assert.equal(await withdraw("acme", twin), true);
  assert.deepEqual([await stage(code), await stage(twin)], ["IN_PROGRESS", null], "and withdraws only that");
  assert.equal(await asHome(() => prisma.applicationFile.count({ where: { applicationId: first.id } })), 1);
  await d.query(`UPDATE "Application" SET "accountMade" = true WHERE id = '${first.id}'`);
  await d.query(`INSERT INTO "CandidateProfile"("userId", phone, "updatedAt") VALUES ('late', '+919876543210', now())`);
  assert.equal(await withdraw("acme", code), true);
  assert.equal((await asHome(() => prisma.candidateProfile.findUniqueOrThrow({ where: { userId: "late" } }))).phone, null, "the copy on the account goes too");
  assert.equal(await stage(code), "WITHDREW");
  const left = await asHome(() => prisma.application.findMany({ where: { email: "late@example.test" }, include: { file: true } }));
  assert.deepEqual(left.map((x) => [x.id, x.phone, x.link, x.note, x.file, x.userId]), [[first.id, null, null, null, null, "late"]]);
  assert.equal(await withdraw("acme", code), false, "once");
  assert.equal(await asHome(() => prisma.auditLog.count({ where: { action: "application.withdraw", entityId: { in: [a.id, first.id] } } })), 2);
});

test("a form with thousands of fields is refused, not worked through", opts, async () => {
  const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`x${i}`, "\0"]));
  await no(send(many), /Reload the page/);
});

test("only a few resumes wait to be checked at once; the rest are asked to try again", opts, async () => {
  const all = await Promise.all((await Promise.all(Array.from({ length: 9 }, () => request()))).map((r) => apply("acme", job, r)));
  const busy = all.filter((r) => "error" in r);
  assert.ok(busy.length >= 1 && busy.length <= 4, String(busy.length));
  for (const r of busy) await no(r, /minute/, 503);
  ok(await send());
});

test("a new link is HR's to make, for an application that is there", opts, () => asHome(() => refused(newStatusLink(actor, "nothing"), /not found/)));
