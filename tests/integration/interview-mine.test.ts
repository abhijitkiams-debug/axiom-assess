// hiring-plan task 16 (FR-B3, FR-B4, FR-B7, BR-6, AC-9): what a candidate and an interviewer see of their own interviews, and who may answer through a link.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { mine, said, throughLink, timesToAnswer } from "../../src/lib/interview-times/mine";
import { fingerprint } from "../../src/lib/openings/applicants";
import { asHome, peopleDb } from "../helpers/people";
import { job, person, planBasics } from "../helpers/plan";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const NOW = new Date("2030-01-07T05:30:00Z"), H = 3600_000, inHours = (n: number) => new Date(+NOW + n * H);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await planBasics(d.query);
  await d.query(`UPDATE "Company" SET slug = 'acme' WHERE id = 'home'`);
  await d.query(`UPDATE "User" SET name = 'Neha Kapoor' WHERE id = 'neha'`);
});
after(async () => { await d?.close(); });

let n = 0;
/** Someone in the interview round, with this booking. Each a day apart, since Neha can't be in two at once. */
async function talk(x: object = {}) {
  const k = await job(), id = await person(k, 120);
  await prisma.roundDecision.create({ data: { roundId: `${k}r1`, userId: id, decision: "SHORTLISTED", decidedById: "plan" } });
  const b = await prisma.interviewBooking.create({ data: { roundId: `${k}r2`, studentId: id, interviewerId: "neha", startsAt: inHours(24 * ++n), minutes: 45, status: "HELD", askedAt: NOW, changes: 0, meetUrl: null, createdById: "plan", ...x } });
  return { k, id, b };
}
const seen = async (id: string) => (await mine({ candidate: id }, NOW)).map((x) => x.state);

t("a candidate gets these fields and no others", async () => {
  const { k, id, b } = await talk();
  await prisma.driveRound.update({ where: { id: `${k}r2` }, data: { criteria: ["Clear speech"] } });
  assert.deepEqual(await mine({ candidate: id }, NOW), [{ id: b.id, job: k, state: "ask", startsAt: b.startsAt, minutes: 45, link: null, interviewer: "Neha", fixed: null, asked: NOW }]);
});

t("each state in turn: asked, waiting, booked, over, looking, with HR; and nothing of what HR has yet to decide", async () => {
  const cases: [object, string[]][] = [
    [{ studentYesAt: NOW }, ["waiting"]], [{ status: "BOOKED" }, ["booked"]], [{ status: "HELD", startsAt: inHours(-1) }, ["looking"]],
    [{ status: "BOOKED", startsAt: inHours(-5) }, ["over"]], [{ status: "DONE", startsAt: inHours(-9) }, ["over"]],
    [{ status: "CANCELLED", why: "AGAIN" }, ["looking"]], [{ status: "CANCELLED", why: "SILENT" }, ["hr"]], [{ status: "CANCELLED", why: "CHANGES" }, ["hr"]],
    [{ status: "CANCELLED", why: "GONE" }, ["hr"]], [{ status: "CANCELLED" }, ["hr"]], [{ status: "CANCELLED", why: "MISSED" }, []],
  ];
  for (const [x, want] of cases) {
    const { id } = await talk(x);
    assert.deepEqual(await seen(id), want, JSON.stringify(x));
    if (["looking", "hr"].includes(want[0])) assert.deepEqual((await mine({ candidate: id }, NOW)).map((m) => [m.startsAt, m.link, m.interviewer]), [[null, null, null]], "a time that was given back isn't shown");
  }
});

t("gone once HR has decided, the person withdrew, or was turned down; and never for a job without a plan", async () => {
  const { k, id } = await talk({ status: "BOOKED" });
  await prisma.roundDecision.create({ data: { roundId: `${k}r2`, userId: id, decision: "FAIL", decidedById: "admin" } });
  assert.deepEqual(await seen(id), []);
  const out = await talk();
  await prisma.application.update({ where: { id: `${out.id}a` }, data: { withdrawnAt: NOW } });
  assert.deepEqual(await seen(out.id), []);
  const hand = await talk({ status: "BOOKED", askedAt: null });
  assert.match((await mine({ candidate: hand.id }, NOW))[0].fixed!, /HR set this time/);
  await prisma.driveRound.updateMany({ where: { driveId: hand.k }, data: { moves: null } });
  assert.deepEqual(await seen(hand.id), []);
});

t("why it can't be moved any more, for both", async () => {
  const late = await talk({ status: "BOOKED", startsAt: inHours(3) }), three = await talk({ changes: 3 });
  assert.match((await mine({ candidate: late.id }, NOW))[0].fixed!, /less than 4 hours/);
  assert.match((await mine({ candidate: three.id }, NOW))[0].fixed!, /three times/);
});

t("through the private link: only that job's, only the link they got when they applied", async () => {
  const { id, b } = await talk(), use = (code: string, slug = "acme") => throughLink(slug, code, (who) => mine(who, NOW));
  const set = (x: object) => prisma.application.update({ where: { id: `${id}a` }, data: x });
  const later = new Date(Date.now() + 60_000);
  await set({ statusHash: fingerprint("secret-code"), linkById: null, accountMade: true });
  await prisma.user.update({ where: { id }, data: { createdAt: later } });
  assert.deepEqual((await use("secret-code"))!.map((x) => x.id), [b.id]);
  // Their other job isn't reached through this link.
  const two = await job();
  await prisma.application.create({ data: { id: `${id}b`, openingId: `${two}o`, name: id, phone: "9", source: "x", consentAt: NOW, consentText: "x", statusHash: fingerprint("other-code"), userId: id, accountMade: true, movedAt: NOW, movedById: "admin" } });
  assert.deepEqual(await use("other-code"), []);
  assert.equal(await use("wrong"), null);
  assert.equal(await use("secret-code", "nobody"), null);
  // An account that was there before may be somebody else's: whoever typed its email holds this link.
  await set({ accountMade: false });
  assert.equal(await use("secret-code"), null, "the account wasn't made for this application");
  await set({ accountMade: true });
  await prisma.user.update({ where: { id }, data: { createdAt: new Date(0) } });
  assert.equal(await use("secret-code"), null, "an earlier application made the account");
  await prisma.user.update({ where: { id }, data: { createdAt: later, active: false } });
  assert.equal(await use("secret-code"), null, "switched off");
  await prisma.user.update({ where: { id }, data: { active: true } });
  assert.equal((await use("secret-code"))!.length, 1);
  await set({ linkById: "admin" });
  assert.equal(await use("secret-code"), null, "HR made this link, so HR could have answered for them");
});

t("the interviewer: what waits for their yes, and nobody else's", async () => {
  await prisma.interviewBooking.updateMany({ where: { interviewerId: "neha", status: { in: ["HELD", "BOOKED"] } }, data: { status: "DONE" } });
  await talk(); await talk(); await talk({ interviewerYesAt: NOW }); await talk({ startsAt: inHours(-2) }); await talk({ status: "BOOKED" });
  assert.equal((await timesToAnswer("neha", NOW)).length, 2);
  assert.equal((await timesToAnswer("admin", NOW)).length, 0);
});

test("the words after an answer", () => {
  const at = new Date("2030-01-08T08:30:00Z");
  assert.match(said({ state: "booked" }, true)!.message!, /Booked/);
  assert.match(said({ state: "next" }, true)!.message!, /Someone else/);
  assert.match(said({ state: "hr" }, false)!.message!, /HR/);
  assert.match(said({ changed: at }, false)!.error!, /changed.*8 Jan/);
  assert.match(said({ changed: null }, false)!.error!, /no longer/);
});
