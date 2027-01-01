// field-hiring tasks 23 and 24 (FR-B4, FR-B5, BR-5; DESIGN-PART-B sections 7 and 9): a verification that is due, papers that expire, and the day papers go.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { expiring, noNewCases, toCheck, verificationsDue } from "../../src/lib/field/due";
import { answerException, askException } from "../../src/lib/field/exceptions";
import { savePaperWords, switchPapers } from "../../src/lib/field/paper-list";
import { addPaper, sayYes, takeBack } from "../../src/lib/field/papers";
import { rowsOf } from "../../src/lib/home/lines";
import { purgeOpenings, purgePapers } from "../../src/lib/openings/cleanup";
import { leave } from "../../src/lib/openings/apply";
import { setEmployeeAccess, viewerFor } from "../../src/lib/people/access";
import { came, fieldBasics, offered } from "../helpers/field";
import { ADMIN, BOSS, chosen, DAY, jpg, papersOn, RAVI, WORDS } from "../helpers/papers";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb(); await fieldBasics(d.query);
  await d.query(`INSERT INTO "Setting"(key, value, "updatedAt") VALUES ('field.on', 'true', now())`);
  await asHome(async () => { await setEmployeeAccess(ADMIN, "hema", { everyone: true, entityIds: [], locationIds: [] }); await papersOn(); });
});
after(async () => { await d?.close(); });
const ALL = { mandates: "all" } as const, ON = "2026-12-24";
type One = Awaited<ReturnType<typeof chosen>>;
/** A paper as it stands, without going through the page. */
const paper = (x: One, askId: string, expiresOn: string | null = null, state = "ACCEPTED") => prisma.paper.create({ data: { applicationId: x.app, askId, name: "x.jpg", type: "jpg", size: 1, sha256: "x", data: Buffer.from("x"), state, addedById: x.who, expiresOn: expiresOn && new Date(expiresOn) }, select: { id: true } });
const has = async (x: One) => [await prisma.fieldIdentity.count({ where: { applicationId: x.app } }), await prisma.paper.count({ where: { applicationId: x.app } })];
const line = async (key: Parameters<typeof rowsOf>[1], today = DAY) => rowsOf(await viewerFor(BOSS, today), key, {});

t("a verification is owed from the day the offer was accepted, late from day 8, and later still with more time", async () => {
  const [x, none, notAsked] = [await chosen({ verification: true }), await chosen({ verification: true }), await chosen()];
  for (const y of [x, none, notAsked]) await sayYes(y.me, y.app, WORDS);
  assert.deepEqual(await verificationsDue(ALL, DAY), [], "nobody has accepted an offer");
  await offered(x.k, x.who, "2026-12-23T20:00:00Z"); // the 24th here
  await offered(notAsked.k, notAsked.who, `${ON}T06:00:00Z`);
  const at = async (today: string) => (await verificationsDue(ALL, today)).map((r) => [r.id, r.dueOn, r.left]);
  assert.deepEqual(await at(DAY), [[x.app, "2026-12-31", 6]]);
  assert.deepEqual(await at("2026-12-31"), [[x.app, "2026-12-31", 0]], "day 7");
  assert.deepEqual(await at("2027-01-01"), [[x.app, "2026-12-31", -1]], "day 8");
  assert.deepEqual([(await line("verifications", "2026-12-31")).length, (await line("verifications", "2027-01-01")).map((r) => [r.id, r.late, r.lateBy])], [0, [[x.app, true, 1]]]);
  const id = await askException(RAVI, x.k, x.app, "PAPER:police", "The station is closed.", DAY);
  await answerException(BOSS, id, { yes: true, until: "2027-01-10", note: "" }, DAY);
  assert.deepEqual(await at("2027-01-10"), [[x.app, "2027-01-10", 0]]);
  assert.deepEqual(await at("2027-01-11"), [[x.app, "2027-01-10", -1]]);
  assert.deepEqual((await verificationsDue({ assigneeId: "sara" }, DAY)).length, 0, "another recruiter's");
  const p = await paper(x, "police", "2027-12-01", "WAITING");
  assert.deepEqual(await at(DAY), []);
  await prisma.paper.update({ where: { id: p.id }, data: { state: "AGAIN", why: "Blurred." } });
  assert.equal((await at(DAY)).length, 1, "asked for again, it is owed again");
  await prisma.offer.updateMany({ where: { candidateId: x.who }, data: { state: "NO_SHOW", endedAt: new Date() } });
  assert.deepEqual(await at(DAY), [], "never came");
});

t("papers show 30 and 7 days before they expire, then as expired until the new one is accepted", async () => {
  const x = await chosen({ verification: true });
  await sayYes(x.me, x.app, WORDS);
  const old = await paper(x, "police", "2027-01-24"), licence = await paper(x, "licence", "2030-01-01");
  const at = async (today: string) => (await expiring(ALL, today)).filter((r) => r.id === x.app).map((r) => [r.askId, r.left, r.near]);
  assert.deepEqual(await at("2026-12-24"), [], "31 days");
  for (const [today, left, near] of [[DAY, 30, false], ["2027-01-16", 8, false], ["2027-01-17", 7, true], ["2027-01-23", 1, true], ["2027-01-24", 0, true], ["2027-01-25", -1, true]] as const) assert.deepEqual(await at(today), [["police", left, near]], today);
  assert.deepEqual([await noNewCases([x.app], "2027-01-24"), await noNewCases([x.app], "2027-01-25")], [new Set(), new Set([x.app])]);
  assert.deepEqual((await line("expiring", "2027-01-25")).map((r) => [r.what, r.late]), [[x.who, true]]);
  const other = await paper(x, "dra", "2027-01-24", "WAITING");
  assert.deepEqual(await at("2027-01-24"), [["dra", 0, true], ["police", 0, true]], "nobody has accepted this one yet: it counts as it is");
  await prisma.paper.delete({ where: { id: other.id } });
  const early = await paper(x, "licence", "2027-01-20", "WAITING");
  assert.deepEqual(await at("2027-01-24"), [["police", 0, true]], "the accepted licence counts, not the one that waits");
  await prisma.paper.delete({ where: { id: early.id } });
  const next = await paper(x, "police", "2028-01-01", "WAITING");
  assert.equal((await noNewCases([x.app], "2027-01-25")).size, 1, "until HR accepts the new one");
  await prisma.paper.delete({ where: { id: old.id } }); await prisma.paper.update({ where: { id: next.id }, data: { state: "ACCEPTED" } });
  assert.deepEqual([await at("2027-01-25"), (await noNewCases([x.app], "2027-01-25")).size], [[], 0]);
  await prisma.paper.update({ where: { id: licence.id }, data: { expiresOn: new Date("2027-01-01") } });
  assert.deepEqual([await at("2027-01-25"), (await noNewCases([x.app], "2027-01-25")).size], [[["licence", -24, true]], 0], "a licence doesn't stop cases");
  const gone = await chosen(); await came(gone.k, gone.who, "2026-12-10", "2026-12-20"); await prisma.fieldIdentity.create({ data: { applicationId: gone.app, consentText: "x", consentAt: new Date() } }); await paper(gone, "licence", "2026-12-26");
  assert.equal((await expiring(ALL, DAY)).some((r) => r.id === gone.app), false, "they left");
  await prisma.employmentPeriod.create({ data: { employeeId: `${gone.who}e`, joinedOn: new Date("2026-12-24") } });
  assert.equal((await expiring(ALL, DAY)).some((r) => r.id === gone.app), false, "hired again elsewhere, that mandate is still over");
});

t("what waits for HR: papers to check, a PAN somebody else has, a yes taken back with an offer under way", async () => {
  const x = await chosen(), other = await chosen();
  for (const y of [x, other]) { await sayYes(y.me, y.app, WORDS); }
  await addPaper(other.me, other.app, { askId: "pan", file: jpg(), pan: "ABCPD1234E" });
  await paper(x, "education", null, "WAITING"); await paper(x, "marksheet", null, "WAITING");
  const mine = async () => (await toCheck(ALL, DAY)).filter((r) => r.id === x.app).map((r) => [r.papers, r.samePan]);
  assert.deepEqual(await mine(), [[2, false]]);
  await refused(addPaper(x.me, x.app, { askId: "pan", file: jpg(), pan: "ABCPD1234E" }), /already known/);
  assert.deepEqual(await mine(), [[2, true]]);
  await addPaper(x.me, x.app, { askId: "aadhaar-front", file: jpg(), last4: "0124" });
  assert.deepEqual(await mine(), [[3, true]], "the last four settle nothing");
  await prisma.paper.deleteMany({ where: { applicationId: x.app, askId: "aadhaar-front" } });
  await addPaper(x.me, x.app, { askId: "pan", file: jpg(), pan: "ABCPX1234E" });
  assert.deepEqual(await mine(), [[3, false]], "they corrected it");
  const y = await chosen(), theirs = async () => (await toCheck(ALL, DAY)).filter((r) => r.id === y.app).map((r) => [r.papers, r.samePan]);
  await sayYes(y.me, y.app, WORDS);
  await refused(addPaper(y.me, y.app, { askId: "pan", file: jpg(), pan: "ABCPD1234E" }), /already known/);
  assert.deepEqual(await theirs(), [[0, true]], "also without a paper that waits");
  await takeBack(y.me, y.app);
  await prisma.application.update({ where: { id: y.app }, data: { withdrawnAt: null } });
  await sayYes(y.me, y.app, WORDS);
  assert.deepEqual(await theirs(), [], "a new yes begins anew");
  assert.ok((await line("papers")).some((r) => r.id === x.app));
  assert.deepEqual(await line("takenback"), []);
  const o = await offered(x.k, x.who); await prisma.offer.update({ where: { id: o }, data: { state: "WAITING" } });
  await takeBack(x.me, x.app);
  assert.deepEqual((await line("takenback")).map((r) => r.id), [x.app]);
  await prisma.offer.update({ where: { id: o }, data: { state: "ACCEPTED" } });
  assert.deepEqual((await line("takenback")).map((r) => r.id), [x.app], "accepted without a yes, HR still has to know");
  await prisma.offer.update({ where: { id: o }, data: { state: "WITHDRAWN", endedAt: new Date() } });
  assert.deepEqual(await line("takenback"), []);
});

t("switched off, nothing is due and no line shows", async () => {
  await switchPapers(ADMIN, false);
  assert.deepEqual([await verificationsDue(ALL, "2027-06-01"), await expiring(ALL, "2027-06-01"), await toCheck(ALL, DAY), (await noNewCases(["x"], DAY)).size], [[], [], [], 0]);
  for (const key of ["papers", "verifications", "expiring", "takenback"] as const) assert.deepEqual(await line(key), []);
  await switchPapers(ADMIN, true);
});

/* When papers go */

const withPapers = async () => { const x = await chosen(); await sayYes(x.me, x.app, WORDS); await paper(x, "education"); await paper(x, "marksheet"); return x; };
const day = (x: One, deleteOn: string) => prisma.application.update({ where: { id: x.app }, data: { deleteOn: new Date(deleteOn) } });
const logged = async (x: One) => (await prisma.auditLog.findMany({ where: { entityId: x.app, action: "field.papers.purge" } })).map((l) => l.meta);

t("whoever withdraws: at once", async () => {
  const x = await withPapers();
  await prisma.$transaction(async (tx) => leave(tx, (await tx.application.findUniqueOrThrow({ where: { id: x.app } }))));
  assert.deepEqual(await has(x), [0, 0]);
  assert.deepEqual(await logged(x), [{ papers: 2 }]);
});

t("not hired: on the day fixed for the mandate, not before; an offer that is kept keeps no paper; run twice, once in the log", async () => {
  const [out, declined, live, accepted] = [await withPapers(), await withPapers(), await withPapers(), await withPapers()];
  await prisma.application.update({ where: { id: out.app }, data: { stoppedAt: new Date(), stoppedById: "hema", reason: "SKILLS" } });
  const o = await offered(declined.k, declined.who, `${ON}T06:00:00Z`); await prisma.offer.update({ where: { id: o }, data: { state: "NO_SHOW", endedAt: new Date() } });
  const w = await offered(live.k, live.who); await prisma.offer.update({ where: { id: w }, data: { state: "WAITING" } });
  await offered(accepted.k, accepted.who, `${ON}T06:00:00Z`);
  for (const x of [out, declined, live, accepted]) await day(x, "2027-12-25");
  await purgePapers("2027-12-24");
  assert.deepEqual(await has(out), [1, 2]);
  await purgePapers("2027-12-25"); await purgePapers("2027-12-25");
  assert.deepEqual([await has(out), await has(declined), await has(live), await has(accepted)], [[0, 0], [0, 0], [1, 2], [1, 2]]);
  assert.deepEqual([await logged(out), await logged(declined)], [[{ papers: 2 }], [{ papers: 2 }]]);
  await purgeOpenings("2027-12-25");
  assert.deepEqual([await prisma.application.count({ where: { id: declined.app } }), await prisma.offer.count({ where: { id: o } })], [1, 1], "the offer and its account stay for their own time");
});

t("worked here: so many months after the last day; hired again, the clock stops; also while papers are off", async () => {
  const [left, back, here, asCandidate] = [await withPapers(), await withPapers(), await withPapers(), await withPapers()];
  await came(left.k, left.who, "2026-06-01", "2026-08-31"); await came(back.k, back.who, "2026-06-01", "2026-08-31"); await came(here.k, here.who, "2026-06-01"); await came(asCandidate.k, asCandidate.who, "2026-06-01", "2026-08-31");
  await prisma.employmentPeriod.create({ data: { employeeId: `${back.who}e`, joinedOn: new Date("2027-01-04") } });
  await prisma.employee.create({ data: { id: "again", number: "again", name: "again", candidateId: asCandidate.who, periods: { create: { joinedOn: new Date("2027-02-01") } } } }).catch(() => undefined);
  for (const x of [left, back, here]) await day(x, "2026-12-25"); // the mandate closed long ago; they were hired, so this day isn't theirs
  await savePaperWords(ADMIN, { text: WORDS, months: 6 });
  await purgePapers("2027-02-27");
  assert.deepEqual(await has(left), [1, 2]);
  await switchPapers(ADMIN, false);
  await purgePapers("2027-02-28"); // 31 August and six months
  assert.deepEqual([await has(left), await has(back), await has(here)], [[0, 0], [1, 2], [1, 2]]);
  assert.deepEqual(await logged(left), [{ papers: 2 }]);
  assert.equal(await prisma.employee.count({ where: { id: `${left.who}e` } }), 1);
  await switchPapers(ADMIN, true);
});
