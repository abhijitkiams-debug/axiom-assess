// hiring-plan tasks 11, 14 and 16 (FR-B8, FR-B10): a held time is no interview yet, for anyone who reads one; and what the dashboard says of them.
import "../helpers/server-only.cjs";
process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { rowsOf, type LineKey } from "../../src/lib/home/lines";
import { saveHours } from "../../src/lib/interview-times/hours";
import { arrange } from "../../src/lib/interview-times/times";
import { proofFor, saveProof } from "../../src/lib/interview-proof";
import { canEditScorecard, canSeeScorecard } from "../../src/lib/interviews";
import { openResume } from "../../src/lib/openings/resume";
import { sealResume } from "../../src/lib/openings/apply";
import { companyToday, viewerFor } from "../../src/lib/people/access";
import { addDays } from "../../src/lib/people/fields";
import { JPEG } from "../fixtures/photo";
import { asHome, peopleDb, refused } from "../helpers/people";
import { job as plainJob, person, planBasics } from "../helpers/plan";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, today = "";
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const NEHA = { id: "neha", role: "INTERVIEWER" } as const;
const lines = async (key: LineKey, k: string) => (await rowsOf(await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, today), key, {})).filter((r) => r.detail?.includes(k));
const ago = (n: number) => new Date(`${addDays(today, -n)}T06:00:00Z`);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await planBasics(d.query);
  await d.query(`UPDATE "User" SET active = true WHERE id = 'neha'`);
  today = await asHome(companyToday);
});
after(async () => { await d?.close(); });

async function talk(x: object = {}, who = ["neha"]) {
  const k = await plainJob(), id = await person(k, 120);
  await prisma.driveRound.update({ where: { id: `${k}r2` }, data: { interviewerIds: who } });
  await prisma.roundDecision.create({ data: { roundId: `${k}r1`, userId: id, decision: "SHORTLISTED", decidedById: "plan" } });
  const b = await prisma.interviewBooking.create({ data: { roundId: `${k}r2`, studentId: id, interviewerId: "neha", startsAt: new Date(Date.now() - 86_400_000 * ++n), minutes: 30, status: "HELD", askedAt: new Date(), changes: 0, createdById: "plan", ...x } });
  return { k, id, b };
}
let n = 5;

test("a held time gives no scorecard, to see or to write", () => {
  const b = { interviewerId: "neha", status: "HELD", startsAt: new Date(0) } as const;
  assert.equal(canSeeScorecard(NEHA, [b]), false);
  assert.equal(canEditScorecard(NEHA, b, false), false);
  assert.equal(canEditScorecard({ id: "hr", role: "HR" }, b, false), false);
});

t("a held time opens no picture and no resume, and no scorecard is missing for it", async () => {
  const { k, id, b } = await talk(), bytes = new Uint8Array(Buffer.from("%PDF-1.4 made up"));
  await prisma.applicationFile.create({ data: { applicationId: `${id}a`, ...sealResume({ bytes, type: "pdf", name: "cv.pdf", size: bytes.length, sha256: "x" }, `${id}a`) } });
  const neha = { ...NEHA, name: "Neha" } as never;
  await refused(saveProof(NEHA, b.id, JPEG), /not found/);
  assert.equal(await proofFor(NEHA, b.id), null);
  assert.equal(await openResume(neha, `${id}a`), null);
  assert.equal((await lines("scorecards", k)).length, 0);
  await prisma.interviewBooking.update({ where: { id: b.id }, data: { status: "BOOKED" } });
  assert.ok(await openResume(neha, `${id}a`), "once booked it opens");
  assert.equal((await lines("scorecards", k)).length, 1);
});

t("waiting for a yes: from whom, and since when", async () => {
  const { k, id, b } = await talk({ askedAt: ago(1) });
  const row = async () => (await lines("times", k)).map((r) => [r.what, r.who, r.since, r.late, r.href]);
  const href = `/console/drives/${k}/rounds/${k}r2`;
  assert.deepEqual(await row(), [[id, "Neha and the candidate", addDays(today, -1), false, href]]);
  await prisma.interviewBooking.update({ where: { id: b.id }, data: { interviewerYesAt: new Date() } });
  assert.deepEqual(await row(), [[id, "The candidate", addDays(today, -1), false, href]]);
  await prisma.interviewBooking.update({ where: { id: b.id }, data: { interviewerYesAt: null, studentYesAt: new Date() } });
  assert.deepEqual(await row(), [[id, "Neha", addDays(today, -1), false, href]]);
  await prisma.interviewBooking.update({ where: { id: b.id }, data: { status: "BOOKED" } });
  assert.deepEqual(await row(), []);
});

t("no interviewer free: nobody named, no hours given, or no time left; gone once there is a time", async () => {
  const set = (k: string, who: string[]) => prisma.driveRound.update({ where: { id: `${k}r2` }, data: { interviewerIds: who } });
  const { k, b } = await talk({ status: "CANCELLED", why: "AGAIN" }, []);
  const why = async () => (await lines("nobody", k)).map((r) => r.detail!.split(": ")[1]);
  assert.deepEqual(await why(), ["nobody is named for this round"]);
  await set(k, ["neha"]);
  assert.deepEqual(await why(), ["whoever is named hasn’t given their hours"]);
  await saveHours("neha", { hours: [{ day: 1, from: "09:00", to: "09:30" }], most: 1, link: "" });
  assert.deepEqual(await why(), ["nobody named is free in the next ten working days"]);
  await saveHours("neha", { hours: [1, 2, 3, 4, 5].map((day) => ({ day, from: "09:00", to: "18:00" })), most: 9, link: "" });
  assert.equal(await arrange(), 0);
  assert.equal((await prisma.interviewBooking.findUniqueOrThrow({ where: { id: b.id } })).status, "HELD");
  assert.deepEqual(await why(), []);
  assert.equal((await lines("rounds", k)).length, 0);
});

t("what the plan gave up on waits for HR, with the reason", async () => {
  const cases: [object, string][] = [
    [{ status: "CANCELLED", why: "SILENT" }, "no answer about an interview time"], [{ status: "CANCELLED", why: "CHANGES" }, "no interview time suited them"],
    [{ status: "CANCELLED", why: "GONE" }, "the interviewer isn’t available any more"], [{ status: "CANCELLED", why: "MISSED" }, "didn’t come to the interview"],
    [{ status: "CANCELLED" }, "the interview was cancelled"], [{ status: "BOOKED", interviewerYesAt: new Date(), studentYesAt: new Date(), startsAt: new Date(Date.now() + 9e8) }, "the interview has no link yet"],
  ];
  for (const [x, why] of cases) {
    const { k, id } = await talk(x);
    assert.deepEqual((await lines("rounds", k)).map((r) => [r.what, r.detail!.split(": ")[1]]), [[id, why]]);
    assert.equal((await lines("nobody", k)).length, 0);
  }
  const { k } = await talk();
  assert.equal((await lines("rounds", k)).length, 0, "held: the two of them are asked");
});

t("whoever was told that HR arranges it is on HR's list, paused or not", async () => {
  for (const x of [{ status: "CANCELLED", why: "SILENT" }, { status: "CANCELLED", why: "CHANGES" }, { status: "CANCELLED", why: "GONE" }, { status: "BOOKED", interviewerYesAt: new Date(), studentYesAt: new Date(), startsAt: new Date(Date.now() + 9e8 + 1e8 * n++) }]) {
    const { k, id } = await talk(x);
    await prisma.drive.update({ where: { id: k }, data: { movesPausedAt: new Date() } });
    assert.deepEqual((await lines("rounds", k)).map((r) => r.what), [id], JSON.stringify(x));
    await prisma.drive.update({ where: { id: k }, data: { movesPausedAt: null } });
    await prisma.application.update({ where: { id: `${id}a` }, data: { movesPausedAt: new Date() } });
    assert.deepEqual((await lines("rounds", k)).map((r) => r.what), [id], JSON.stringify(x));
  }
  const { k } = await talk({ status: "CANCELLED", why: "AGAIN" });
  await prisma.drive.update({ where: { id: k }, data: { movesPausedAt: new Date() } });
  assert.deepEqual(await lines("rounds", k), [], "the plan goes on with this one");
});

t("nobody left to ask is not the same as nobody free", async () => {
  const { k, b } = await talk({ status: "CANCELLED", why: "AGAIN", tried: ["neha"] });
  assert.match((await lines("nobody", k))[0].detail!, /whoever was asked didn’t answer or can’t/);
  await prisma.interviewBooking.delete({ where: { id: b.id } });
});

t("a scorecard is late after one working day (FR-B8)", async () => {
  const { homeLimits } = await import("../../src/lib/home/limits");
  assert.equal((await homeLimits()).scorecards, 1);
});
