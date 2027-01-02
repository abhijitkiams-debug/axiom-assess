// hiring-plan task 8 (FR-A6, AC-8, DESIGN section 6): a job on the plan whose places are filled, closing it, and keeping someone for another job.
import "../helpers/server-only.cjs";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "@cantoo/pdf-lib";
import { prisma } from "../../src/lib/db";
import { interviewers, setInterview } from "../../src/lib/interviews-server";
import { approve, createOffer } from "../../src/lib/offers/offers";
import { newStatusLink } from "../../src/lib/openings/applicants";
import { addByHand, apply, jobFor, jobsToday, sealResume, statusOf, withdraw } from "../../src/lib/openings/apply";
import { purgeOpenings } from "../../src/lib/openings/cleanup";
import { factsOf } from "../../src/lib/candidates/facts";
import { addKept, answerKeep, byLink, keepAsks, keepFor, otherJobs, standing } from "../../src/lib/openings/closing";
import { moveIn, turnDown } from "../../src/lib/openings/deciding";
import { setOpeningState } from "../../src/lib/openings/openings";
import { openResume } from "../../src/lib/openings/resume";
import { viewerFor } from "../../src/lib/people/access";
import { runPlans } from "../../src/lib/plan/run";
import { ACTOR, asHome, peopleDb, person as employee, refused, TODAY } from "../helpers/people";
import { applied, at, job as plainJob, person, planBasics } from "../helpers/plan";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
let pdf: Uint8Array;

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await planBasics(d.query);
  await d.query(`UPDATE "Company" SET name = 'Acme', slug = 'acme' WHERE id = 'home'`);
  await d.query(`UPDATE "User" SET active = true WHERE id = 'neha'`);
  const p = await PDFDocument.create(); p.addPage().drawText("Made-up resume"); pdf = new Uint8Array(await p.save());
});
after(async () => { await d?.close(); });

const job = async (places = 1, x: Parameters<typeof plainJob>[0] = {}) => { const k = await plainJob(x); await prisma.opening.update({ where: { id: `${k}o` }, data: { places, entityId: "acme" } }); return k; };
let n = 0;
/** Someone selected for this job who has joined. */
async function joins(k: string) {
  const id = await person(k, 120), employeeId = await employee(`Joined ${++n}`);
  for (const r of [1, 2]) await prisma.roundDecision.create({ data: { roundId: `${k}r${r}`, userId: id, decision: r === 1 ? "SHORTLISTED" : "PASS", decidedById: "admin" } });
  await prisma.offer.create({ data: { id: `${id}f`, candidateId: id, driveId: k, state: "JOINED", endedAt: new Date(), employeeId, versions: { create: { number: 1, name: id, title: "x", entityId: "acme", locationId: "pune", editorIds: ["admin"] } } } });
  await prisma.offerFile.create({ data: { id: `${id}l`, offerId: `${id}f`, kind: "LETTER", name: "x.pdf", type: "pdf", size: 1, sha256: "x", data: Buffer.from("x"), createdById: "admin" } });
  await prisma.offerVersion.updateMany({ where: { offerId: `${id}f` }, data: { letterId: `${id}l`, joinOn: new Date("2026-12-01"), employmentType: "PERMANENT", submittedAt: new Date(), approvedById: "neha", approvedAt: new Date() } });
  return id;
}
let ip = 0;
async function applies(k: string) {
  const f = new FormData();
  for (const [key, v] of Object.entries({ name: "Meera Joshi", email: `m${++ip}@example.test`, phone: "+91 98765 43210", consent: "yes", form: JSON.stringify({ kind: "FRESHER", city: "Pune", skills: ["Excel"], education: [{ level: "Graduate", institute: "Some Institute" }] }), key: randomBytes(32).toString("base64url"), file: new File([new Uint8Array(pdf)], "cv.pdf") })) f.set(key, v);
  const r = new Response(f), body = await r.arrayBuffer();
  return apply("acme", `${k}o`, new Request("http://localhost/api/apply", { method: "POST", body, headers: { "content-type": r.headers.get("content-type")!, "content-length": String(body.byteLength), "x-real-ip": `10.9.0.${ip}` } }));
}
/** As `applied`, with a resume that can be read. */
async function appliedWithResume(k: string, x: Record<string, unknown> = {}) {
  const a = await applied(k, x);
  await prisma.applicationFile.update({ where: { applicationId: a.id }, data: sealResume({ bytes: pdf, type: "pdf", name: "cv.pdf", size: pdf.length, sha256: "x" }, a.id) });
  return a;
}
const keep = (k: string, ids: string[]) => turnDown(ACTOR, `${k}o`, ids, "FILLED");
const says = (code: string, yes: boolean) => byLink("acme", code, (w) => answerKeep(w, yes));
const close = (k: string, today = TODAY) => setOpeningState({ ...ACTOR, today }, `${k}o`, "CLOSED");
const app = (id: string) => prisma.application.findUnique({ where: { id }, include: { file: true } });

test("the last place is filled: nobody can apply, be added, be given an interview or an offer, and the plan moves nobody; a new place starts it all again", opts, () => asHome(async () => {
  const k = await job(1);
  await joins(k);
  const [waits, waiting, selected] = [await person(k, 120), await applied(k), await person(k, 120)];
  for (const r of [1, 2]) await prisma.roundDecision.create({ data: { roundId: `${k}r${r}`, userId: selected, decision: r === 1 ? "SHORTLISTED" : "PASS", decidedById: "admin" } });
  const talks = await person(k, 120);
  await prisma.roundDecision.create({ data: { roundId: `${k}r1`, userId: talks, decision: "SHORTLISTED", decidedById: "admin" } });
  const open = async () => [(await jobFor("acme", `${k}o`))!.open, (await jobsToday()).some((j) => j.id === `${k}o`)];
  const hand = () => { const f = new FormData(); for (const [a, b] of Object.entries({ name: "By Hand", phone: "9876543210", source: "Walked in", agreed: "yes" })) f.set(a, b); return addByHand(ACTOR, `${k}o`, f); };
  const asha = await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, TODAY);
  const offer = () => createOffer(asha, ACTOR, { candidateId: selected, driveId: k }, { name: "x", title: "x", entityId: "acme", locationId: "pune", departmentId: null, gradeId: null, designationId: null, costCentreId: null, managerId: null, employmentType: "PERMANENT", joinOn: null, answerBy: null, letter: null } as never);
  const talk = () => setInterview("admin", { roundId: `${k}r2`, studentId: talks, interviewerId: "neha", date: "2030-03-04", time: "11:00", minutes: 30, link: "" });

  assert.deepEqual(await open(), [false, false]);
  const r = await applies(k);
  assert.ok("error" in r && r.status === 409, JSON.stringify(r));
  await refused(hand(), /Every place in this job is filled/);
  await refused(offer(), /Every place in this job is filled/);
  await refused(talk(), /Every place in this job is filled/);
  await runPlans();
  assert.deepEqual([(await at(waits)).length, (await app(waiting.id))!.movedAt, await prisma.offer.count({ where: { candidateId: selected } })], [0, null, 0]);

  await prisma.opening.update({ where: { id: `${k}o` }, data: { places: 2 } });
  assert.deepEqual(await open(), [true, true]);
  assert.ok("link" in (await applies(k)));
  await hand();
  await talk();
  await runPlans();
  assert.equal((await at(waits)).length, 1);
  assert.ok((await app(waiting.id))!.movedAt);
  assert.equal(await prisma.offer.count({ where: { candidateId: selected } }), 1);
}));

test("an interview set before the last place was filled can still be moved", opts, () => asHome(async () => {
  const k = await job(1), id = await person(k, 120);
  await prisma.roundDecision.create({ data: { roundId: `${k}r1`, userId: id, decision: "SHORTLISTED", decidedById: "admin" } });
  const set = (time: string) => setInterview("admin", { roundId: `${k}r2`, studentId: id, interviewerId: "neha", date: "2030-05-06", time, minutes: 30, link: "" });
  await set("11:00");
  await joins(k);
  await set("15:00");
  assert.ok((await interviewers()).length);
}));

test("a job HR decides alone behaves as today when it is filled, and closes with people unanswered", opts, () => asHome(async () => {
  const k = await job(1, { one: null, two: null });
  await joins(k);
  assert.equal((await jobFor("acme", `${k}o`))!.open, true);
  assert.ok("link" in (await applies(k)));
  const a = await applied(k);
  await keep(k, [a.id]);
  assert.deepEqual(await byLink("acme", a.code, keepAsks), []);
  assert.equal(await says(a.code, true), false);
  await close(k);
}));

test("the last place is filled while people apply: each is taken or told it is closed, and none is lost", opts, () => asHome(async () => {
  const k = await job(1);
  const [, ...answers] = await Promise.all([joins(k), ...Array.from({ length: 4 }, () => applies(k))]);
  const taken = answers.filter((r) => "link" in (r as object)).length;
  for (const r of answers as Awaited<ReturnType<typeof apply>>[]) assert.ok("link" in r || r.status === 409 || r.status === 503, JSON.stringify(r));
  assert.equal(await prisma.application.count({ where: { openingId: `${k}o`, movedAt: null } }), taken);
}));

test("the closing page's three lists; it doesn't close while anyone has no answer, not even someone selected (AC-8)", opts, () => asHome(async () => {
  const k = await job(1);
  const [joined, inRounds, waiting] = [await joins(k), await person(k, 80), await applied(k)];
  const chosen = await person(k, 120);
  for (const r of [1, 2]) await prisma.roundDecision.create({ data: { roundId: `${k}r${r}`, userId: chosen, decision: r === 1 ? "SHORTLISTED" : "PASS", decidedById: "admin" } });
  const s = await standing(`${k}o`);
  assert.deepEqual(s.joined.map((p) => p.id), [`${joined}a`]);
  assert.deepEqual(new Map(s.undecided.map((p) => [p.id, p.at])), new Map([[`${inRounds}a`, "Test"], [waiting.id, "Applied"], [`${chosen}a`, "Selected"]]));
  assert.equal(s.left, 3);
  await refused(close(k), /3 people have no answer yet/);
  await turnDown(ACTOR, `${k}o`, [`${inRounds}a`, `${chosen}a`], "SKILLS");
  await refused(close(k), /1 person has no answer yet/);
  assert.deepEqual(await keep(k, [waiting.id]), { done: 1, offered: 0 });
  assert.deepEqual((await standing(`${k}o`)).kept.map((p) => [p.id, p.yes]), [[waiting.id, null]]);
  await close(k);
  assert.equal((await prisma.opening.findUniqueOrThrow({ where: { id: `${k}o` } })).state, "CLOSED");
}));

test("everyone left can be told the place is filled at once, but not when a place is free", opts, () => asHome(async () => {
  const k = await job(1), a = await applied(k);
  await refused(turnDown(ACTOR, `${k}o`, [a.id], "FILLED", "", true), /open again/);
  await joins(k);
  assert.equal((await turnDown(ACTOR, `${k}o`, [a.id], "FILLED", "", true)).done, 1);
}));

test("only those HR keeps are asked; a yes is stored in the words they saw, can be taken back, and works after the job has closed", opts, () => asHome(async () => {
  const k = await job(1), [kept, down] = [await applied(k), await applied(k)];
  await joins(k);
  await keep(k, [kept.id]);
  await turnDown(ACTOR, `${k}o`, [down.id], "SKILLS");
  const ask = async (code: string) => (await byLink("acme", code, keepAsks))![0];
  assert.equal(await ask(down.code), undefined);
  assert.equal(await says(down.code, true), false);
  assert.deepEqual(await ask(kept.code), { id: kept.id, job: k, words: keepFor("Acme"), yes: null, filled: true, until: null });
  await close(k);
  assert.equal(await says(kept.code, true), true);
  const a = (await app(kept.id))!;
  assert.ok(a.keepAt && a.keepText === keepFor("Acme"));
  assert.deepEqual([(await ask(kept.code))!.yes !== null, (await ask(kept.code))!.until], [true, "2027-12-25"]);
  assert.equal(await says(kept.code, true), true, "a second yes changes nothing");
  assert.equal((await app(kept.id))!.keepAt!.getTime(), a.keepAt!.getTime());
  assert.equal(await says(kept.code, false), true);
  assert.equal((await app(kept.id))!.keepAt, null);
  assert.equal(await says("x".repeat(43), true), false);
  assert.equal(await byLink("nobody", kept.code, (w) => answerKeep(w, true)), null);
  assert.deepEqual((await prisma.auditLog.findMany({ where: { entityId: kept.id, action: { startsWith: "application.keep" } }, orderBy: { createdAt: "asc" } })).map((l) => l.action), ["application.keep-yes", "application.keep-no"]);
}));

test("someone signed in answers for their own applications only", opts, () => asHome(async () => {
  const k = await job(1), [me, other] = [await person(k, 80), await person(k, 80)];
  await keep(k, [`${me}a`, `${other}a`]);
  assert.deepEqual((await keepAsks({ userId: me })).map((x) => x.id), [`${me}a`]);
  assert.equal(await answerKeep({ userId: me, id: `${other}a` }, true), false);
  assert.equal(await answerKeep({ userId: me, id: `${me}a` }, true), true);
  assert.deepEqual([!!(await app(`${me}a`))!.keepAt, !!(await app(`${other}a`))!.keepAt], [true, false]);
}));

test("no yes, no other job; with one, the resume is readable there, the consent is theirs, and nobody is added twice", opts, () => asHome(async () => {
  const [k, next, full] = [await job(1), await job(3), await job(1)];
  await joins(full);
  const a = await appliedWithResume(k);
  await refused(addKept(ACTOR, a.id, `${next}o`), /haven’t said yes/);
  await keep(k, [a.id]);
  await close(k);
  await refused(addKept(ACTOR, a.id, `${next}o`), /haven’t said yes/);
  await says(a.code, true);
  const jobs = (await otherJobs(a.id)).map((o) => o.id);
  assert.deepEqual([jobs.includes(`${next}o`), jobs.includes(`${k}o`), jobs.includes(`${full}o`)], [true, false, false]);
  await refused(addKept(ACTOR, a.id, `${full}o`), /filled/);
  await refused(addKept(ACTOR, a.id, `${k}o`), /closed/);
  await prisma.application.update({ where: { id: a.id }, data: { years: 6.5, company: "Acme", title: "Clerk", city: "Pune", noticeDays: 30 } });
  const id = await addKept(ACTOR, a.id, `${next}o`);
  assert.deepEqual(factsOf((await app(id))!), { years: 6.5, company: "Acme", title: "Clerk", city: "Pune", noticeDays: 30 }, "nobody asks them again");
  const [was, is] = [(await app(a.id))!, (await app(id))!];
  assert.deepEqual([is.openingId, is.email, is.phone, is.consentText, is.consentAt, is.addedById, is.statusHash, is.source, is.deleteOn], [`${next}o`, was.email, was.phone, was.keepText, was.keepAt, "admin", null, "Kept from another job", null]);
  const f = (await openResume({ id: "admin", role: "SUPER_ADMIN" } as never, id))!;
  assert.deepEqual([Buffer.from(f.bytes).equals(Buffer.from(pdf)), f.name], [true, "cv.pdf"]);
  await refused(addKept(ACTOR, a.id, `${next}o`), /already applied/);
  await runPlans();
  assert.equal((await app(id))!.movedAt, null, "HR added them, so HR moves them in");
}));

test("two people in HR add the same person at once: they are there once", opts, () => asHome(async () => {
  const [k, next] = [await job(1), await job(3)], a = await appliedWithResume(k);
  await keep(k, [a.id]); await says(a.code, true);
  const r = await Promise.allSettled([addKept(ACTOR, a.id, `${next}o`), addKept({ ...ACTOR, id: "neha" }, a.id, `${next}o`)]);
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(await prisma.application.count({ where: { openingId: `${next}o` } }), 1);
}));

test("taking the yes back takes them out of the jobs they were added to; what they sent for the first one goes on its day", opts, () => asHome(async () => {
  const [k, waits, inRounds] = [await job(1), await job(3), await job(3)], a = await appliedWithResume(k);
  await keep(k, [a.id]); await close(k);
  await says(a.code, true);
  const [one, two] = [await addKept(ACTOR, a.id, `${waits}o`), await addKept(ACTOR, a.id, `${inRounds}o`)];
  assert.equal((await moveIn(ACTOR, `${inRounds}o`, [{ id: two }])).moved.length, 1);
  assert.equal(await says(a.code, false), true);
  assert.equal(await app(one), null);
  const gone = (await app(two))!;
  assert.deepEqual([!!gone.withdrawnAt, gone.phone, gone.file], [true, null, null]);
  assert.ok((await app(a.id))!.file);
}));

test("silence and yes alike: the first application goes on its day; the one in the new job stays its own time", opts, () => asHome(async () => {
  const [k, next] = [await job(1), await job(3)], [silent, yes] = [await appliedWithResume(k), await appliedWithResume(k)];
  await keep(k, [silent.id, yes.id]); await close(k);
  await says(yes.code, true);
  const id = await addKept(ACTOR, yes.id, `${next}o`);
  await prisma.opening.updateMany({ data: { activeAt: new Date("2027-12-01") } }); // so none closes by itself on the way
  await purgeOpenings("2027-12-24");
  assert.ok((await app(silent.id)) && (await app(yes.id)));
  await purgeOpenings("2027-12-25");
  assert.deepEqual([await app(silent.id), await app(yes.id)], [null, null]);
  assert.ok((await app(id))!.file);
}));

test("whoever withdrew isn't asked, and HR can't keep or add someone they referred", opts, () => asHome(async () => {
  const [k, next] = [await job(1), await job(3)], [left, mine] = [await applied(k), await appliedWithResume(k)];
  await withdraw("acme", left.code);
  assert.equal(await statusOf("acme", left.code), null);
  const e = await employee("Referrer");
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('rhr', 'Referrer', 'HR', 'x')`);
  await prisma.employee.update({ where: { id: e }, data: { userId: "rhr" } });
  await prisma.application.update({ where: { id: mine.id }, data: { referredById: e } });
  await refused(turnDown({ ...ACTOR, id: "rhr" }, `${k}o`, [mine.id], "FILLED"), /someone else in HR/i);
  await keep(k, [mine.id]); await says(mine.code, true);
  await refused(addKept({ ...ACTOR, id: "rhr" }, mine.id, `${next}o`), /someone else in HR/i);
  const id = await addKept(ACTOR, mine.id, `${next}o`);
  assert.equal((await app(id))!.referredById, e, "so they can't decide on them there either");
  const code = await newStatusLink(ACTOR, id);
  assert.equal((await statusOf("acme", code))!.stage, "RECEIVED");
}));

test("a link HR made can't say yes for them; signed in they can, and a no works from any link", opts, () => asHome(async () => {
  const k = await job(1), who = await person(k, 80);
  await keep(k, [`${who}a`]);
  const code = await newStatusLink(ACTOR, `${who}a`);
  assert.deepEqual([await byLink("acme", code, keepAsks), await says(code, true)], [[], false]);
  assert.equal(await answerKeep({ userId: who }, true), true);
  assert.equal((await byLink("acme", code, keepAsks))!.length, 1);
  assert.equal(await says(code, false), true);
  assert.equal((await app(`${who}a`))!.keepAt, null);
}));

test("taking it back also empties a copy that was turned down, and works after HR changed the first one's reason", opts, () => asHome(async () => {
  const [k, before, inRounds] = [await job(1), await job(3), await job(3)], a = await appliedWithResume(k);
  await keep(k, [a.id]); await says(a.code, true);
  const [one, two] = [await addKept(ACTOR, a.id, `${before}o`), await addKept(ACTOR, a.id, `${inRounds}o`)];
  await moveIn(ACTOR, `${inRounds}o`, [{ id: two }]);
  await turnDown(ACTOR, `${before}o`, [one], "SKILLS"); await turnDown(ACTOR, `${inRounds}o`, [two], "SKILLS");
  await prisma.application.update({ where: { id: a.id }, data: { reason: "SKILLS" } });
  assert.equal(await says(a.code, false), true);
  assert.equal(await app(one), null);
  const gone = (await app(two))!;
  assert.deepEqual([!!gone.withdrawnAt, gone.phone, gone.file], [true, null, null]);
}));

test("a job that closes by itself takes the plan's untouched drafts along, so those people's details go on their day", opts, () => asHome(async () => {
  const k = await job(3), who = await person(k, 120);
  await prisma.offer.create({ data: { candidateId: who, driveId: k, versions: { create: { number: 1, name: "x", title: "x", entityId: "acme", locationId: "pune", editorIds: [] } } } });
  await prisma.opening.updateMany({ data: { activeAt: new Date("2030-01-01") } });
  await prisma.opening.update({ where: { id: `${k}o` }, data: { activeAt: new Date("2025-01-01") } });
  await purgeOpenings("2026-12-25");
  assert.equal(await prisma.offer.count({ where: { driveId: k } }), 0);
  assert.ok((await app(`${who}a`))!.deleteOn);
}));

test("an offer that was waiting when the last place was filled can't be approved", opts, () => asHome(async () => {
  const k = await job(1), who = await person(k, 120);
  await prisma.offer.create({ data: { id: `${who}f`, candidateId: who, driveId: k, state: "WAITING", versions: { create: { number: 1, name: "x", title: "x", entityId: "acme", locationId: "pune", editorIds: ["neha"], submittedAt: new Date() } } } });
  await joins(k);
  await refused(approve(await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, TODAY), ACTOR, `${who}f`, (await prisma.offer.findUniqueOrThrow({ where: { id: `${who}f` } })).revision), /Every place in this job is filled/);
}));
