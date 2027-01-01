// field-hiring task 22 (section 5, FR-A11, AC-4, AC-5): the stage "Selection form", what waits for it, and the exceptions to it.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { answerException, askException, listExceptions } from "../../src/lib/field/exceptions";
import { owes, paperSetup, savePaperAsk, switchPapers } from "../../src/lib/field/paper-list";
import { addPaper, answerPaper, sayYes } from "../../src/lib/field/papers";
import { latePeople, staged, stageDays } from "../../src/lib/field/stage";
import { setStageDays } from "../../src/lib/field/lists";
import { startJoining } from "../../src/lib/offers/setup";
import { createOffer, submit } from "../../src/lib/offers/offers";
import { setEmployeeAccess, viewerFor } from "../../src/lib/people/access";
import { draftOffer, withoutOffer } from "../../src/lib/plan/drafts";
import { came, fieldBasics, mandate, offered, someone } from "../helpers/field";
import { ADMIN, BOSS, chosen, DAY, HR, jpg, papersOn, RAVI, WORDS } from "../helpers/papers";
import { asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb(); await fieldBasics(d.query);
  await d.query(`INSERT INTO "Setting"(key, value, "updatedAt") VALUES ('field.on', 'true', now())`);
  await asHome(() => setEmployeeAccess(ADMIN, "hema", { everyone: true, entityIds: [], locationIds: [] }));
});
after(async () => { await d?.close(); });
const on = async (since = "2026-12-01T00:00:00Z") => { await papersOn(); await prisma.setting.updateMany({ where: { key: "field.papers" }, data: { value: { ...(await paperSetup()), since } } }); };
const at = async (app: string) => (await prisma.$queryRaw<{ stage: string; since: string }[]>`SELECT s.stage, s.since FROM (${staged("Asia/Kolkata", undefined, DAY)}) s WHERE s."id" = ${app}`)[0];
const all = async () => (await prisma.$queryRaw<{ id: string; stage: string; since: string }[]>`SELECT s."id", s.stage, s.since FROM (${staged("Asia/Kolkata", undefined, DAY)}) s ORDER BY 1`);
type One = Awaited<ReturnType<typeof chosen>>;
const EXTRA: Record<string, object> = { "aadhaar-front": { last4: "0124" }, licence: { expiresOn: "2030-01-01" }, police: { issuedOn: "2026-12-01", expiresOn: "2027-12-01" } };
let n = 2000;
const add = (x: One, askId: string) => addPaper(x.me, x.app, { askId, file: jpg(), ...(askId === "pan" ? { pan: `ABCPS${++n}F` } : EXTRA[askId]) });
const ALL = ["aadhaar-front", "aadhaar-back", "pan", "resume", "education", "marksheet", "licence"];
const everything = async (x: One) => { await sayYes(x.me, x.app, WORDS); for (const a of ALL) await add(x, a); };

t("switched on with people at every stage: whoever has an offer with the approver or further stays; switched off, all is as it was", async () => {
  const k = await mandate({ places: 20 }), src = await someone(k), inRound = await someone(k, { moved: "2026-12-22T06:00:00Z" });
  const people = []; for (let i = 0; i < 7; i++) people.push(await chosen());
  const [none, draft, waiting, sent, accepted, unpaid, here] = people;
  await offered(draft.k, draft.who);
  const w = await offered(waiting.k, waiting.who); await prisma.offer.update({ where: { id: w }, data: { state: "WAITING" } });
  const s = await offered(sent.k, sent.who, "2026-12-24T09:00:00Z"); await prisma.offer.update({ where: { id: s }, data: { state: "DECLINED", endedAt: new Date("2026-12-24T10:00:00Z") } });
  await offered(accepted.k, accepted.who, "2026-12-24T09:00:00Z"); await offered(unpaid.k, unpaid.who, "2026-12-24T09:00:00Z", false);
  await came(here.k, here.who, "2026-12-20");
  const before = await all(), stage = (app: string) => before.find((x) => x.id === app)!.stage;
  assert.deepEqual([src + "a", inRound + "a", none.app, draft.app, waiting.app, sent.app, accepted.app, unpaid.app, here.app].map(stage), ["SOURCING", "ROUND", "OFFER", "OFFER", "OFFER", "OUT", "FIRST_VISIT", "OFFER", "FIRST_VISIT"]);
  await on();
  const moved = (await all()).filter((x) => x.stage !== stage(x.id));
  assert.deepEqual(moved.map((x) => [x.id, x.stage]).sort(), [[none.app, "PAPERS"], [draft.app, "PAPERS"]].sort());
  await switchPapers(ADMIN, false);
  assert.deepEqual(await all(), before);
  await on();
});

t("left once the yes and the last required paper are there, accepted or not; the offer's time runs from then; asked for again, they are back", async () => {
  const x = await chosen();
  assert.deepEqual(await at(x.app), { stage: "PAPERS", since: "2026-12-24" });
  await everything(x);
  await prisma.paper.updateMany({ where: { applicationId: x.app }, data: { addedAt: new Date("2026-12-24T20:00:00Z") } });
  assert.deepEqual(await at(x.app), { stage: "OFFER", since: "2026-12-25" }, "after midnight here");
  await prisma.paper.updateMany({ where: { applicationId: x.app, askId: { not: "resume" } }, data: { addedAt: new Date("2026-12-23T06:00:00Z") } });
  assert.equal((await at(x.app)).since, "2026-12-25", "from the last one, not the first");
  const p = await prisma.paper.findFirstOrThrow({ where: { applicationId: x.app, askId: "education" } });
  await answerPaper(HR, p.id, { yes: false, why: "Blurred." });
  assert.equal((await at(x.app)).stage, "PAPERS");
  const o = await offered(x.k, x.who); await prisma.offer.update({ where: { id: o }, data: { state: "WAITING" } });
  assert.equal((await at(x.app)).stage, "OFFER", "with the approver, nobody goes back");
});

t("the time doesn't run from before papers were switched on", async () => {
  const x = await chosen({}, "2026-11-02T06:00:00Z");
  await on("2026-12-23T20:00:00Z");
  assert.equal((await at(x.app)).since, "2026-12-24");
  await on();
});

t("late after three working days, or as many as Company Admin says", async () => {
  const x = await chosen({}, "2026-12-14T06:00:00Z"), late = async () => (await latePeople({ mandates: "all" }, DAY)).find((p) => p.id === x.app)?.lateBy ?? 0;
  const three = await late();
  assert.ok(three > 0);
  const days = await stageDays();
  await setStageDays(ADMIN, { ...days, PAPERS: 4 });
  assert.equal(await late(), three - 1);
  await setStageDays(ADMIN, days);
});

t("the code and the database agree on who owes what, for each kind, DRA, verification and paper", async () => {
  await savePaperAsk(ADMIN, null, { name: "Bank proof", why: "For your salary.", when: "NO" });
  const { list } = await paperSetup();
  for (const kind of ["FIELD", "CALLING"] as const) for (const dra of ["CERTIFIED", "NONE", null]) for (const verification of [true, false]) {
    const x = await chosen({ kind, verification });
    await prisma.fieldDetail.create({ data: { applicationId: x.app, dra } });
    await sayYes(x.me, x.app, WORDS);
    const must = owes(list, { kind, dra: dra === "CERTIFIED", verification }).filter((a) => a.id !== "police");
    await prisma.paper.createMany({ data: must.map((a) => ({ applicationId: x.app, askId: a.id, name: "x.jpg", type: "jpg", size: 1, sha256: "x", data: Buffer.from("x"), addedById: x.who })) });
    assert.equal((await at(x.app)).stage, "OFFER", `${kind} ${dra} ${verification}`);
    for (const a of must) {
      await prisma.paper.updateMany({ where: { applicationId: x.app, askId: a.id }, data: { state: "AGAIN" } });
      assert.equal((await at(x.app)).stage, "PAPERS", `${kind} ${dra} ${verification} without ${a.id}`);
      await prisma.paper.updateMany({ where: { applicationId: x.app, askId: a.id }, data: { state: "WAITING" } });
    }
  }
});

t("no draft from the plan and none from HR before the papers are there; submitting asks once more", async () => {
  const x = await chosen(), v = await viewerFor(HR);
  await prisma.driveRound.updateMany({ where: { driveId: x.k }, data: { moves: "PLAN", mark: null, days: null } });
  const who = { userId: x.who, openingId: `${x.k}o`, driveId: x.k, may: true };
  const drafts = async () => (await withoutOffer(DAY)).some((s) => s.userId === x.who);
  const terms = { name: x.who, title: "Field officer", entityId: "acme", locationId: "pune", departmentId: null, gradeId: null, designationId: null, costCentreId: null, managerId: null, employmentType: "PERMANENT", employerId: null, joinOn: "2027-01-04", answerBy: "2027-01-02", letter: null } as never;
  assert.equal(await drafts(), false);
  assert.equal(await prisma.$transaction((tx) => draftOffer(tx, ADMIN, who)), false);
  await refused(createOffer(v, { id: "hema", today: DAY }, { candidateId: x.who, driveId: x.k }, terms), /papers/i);
  await everything(x);
  assert.equal(await drafts(), true);
  assert.equal(await prisma.$transaction((tx) => draftOffer(tx, ADMIN, who)), true);
  const p = await prisma.paper.findFirstOrThrow({ where: { applicationId: x.app, askId: "pan" } });
  await answerPaper(HR, p.id, { yes: false, why: "Blurred." });
  const o = await prisma.offer.findFirstOrThrow({ where: { candidateId: x.who } });
  await refused(submit(v, { id: "hema", today: DAY }, o.id, o.revision), /papers/i);
});

t("an exception lets one named paper go, until its day; the yes can't be asked for; police only once it is owed", async () => {
  const x = await chosen({ verification: true });
  await sayYes(x.me, x.app, WORDS);
  for (const a of ALL.filter((y) => y !== "marksheet")) await add(x, a);
  await refused(askException(RAVI, x.k, x.app, "PAPER:pan", "x", DAY), /isn't missing/);
  await refused(askException(RAVI, x.k, x.app, "PAPER:consent", "x", DAY), /isn't missing/);
  await refused(askException(RAVI, x.k, x.app, "CONSENT", "x", DAY), /can't be asked for/);
  const id = await askException(RAVI, x.k, x.app, "PAPER:marksheet", "The board sends it in January.", DAY);
  assert.equal((await listExceptions(HR, DAY, x.app))![0].what, "Go on without: 10th or 12th marksheet");
  assert.equal((await at(x.app)).stage, "PAPERS");
  await answerException(BOSS, id, { yes: true, until: DAY, note: "" }, DAY);
  assert.equal((await at(x.app)).stage, "OFFER");
  const next = await prisma.$queryRaw<{ stage: string }[]>`SELECT s.stage FROM (${staged("Asia/Kolkata", undefined, "2026-12-26")}) s WHERE s."id" = ${x.app}`;
  assert.equal(next[0].stage, "PAPERS", "the day after");
  await askException(RAVI, x.k, x.app, "PAPER:police", "The station is closed.", DAY);
  const y = await chosen();
  await askException(RAVI, y.k, y.app, "TIME:PAPERS", "They are travelling.", DAY);
});

t("people from a mandate aren't asked for the joining list as well; others are, and so is everybody while papers are off", async () => {
  const list = async () => { const x = await chosen(), o = await offered(x.k, x.who, "2026-12-24T09:00:00Z"); await prisma.$transaction((tx) => startJoining(tx, o, DAY)); return ((await prisma.joining.findUniqueOrThrow({ where: { offerId: o } })).documents as unknown[]).length; };
  assert.equal(await list(), 0);
  await switchPapers(ADMIN, false);
  assert.ok((await list()) > 0);
});
