// hiring-plan task 9 (FR-A1, DESIGN section 7): the picture for an interview: who adds it, what is kept of it, who opens it, and when it goes.
import "../helpers/server-only.cjs";
process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { needsProof, proofFor, saveProof } from "../../src/lib/interview-proof";
import { withdraw } from "../../src/lib/openings/apply";
import { fingerprint } from "../../src/lib/openings/applicants";
import { runPlans } from "../../src/lib/plan/run";
import { JPEG, withPart } from "../fixtures/photo";
import { asHome, peopleDb, refused } from "../helpers/people";
import { job, person, planBasics } from "../helpers/plan";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const [NEHA, OTHER, HR, STUDENT] = [{ id: "neha", role: "INTERVIEWER" }, { id: "omi", role: "INTERVIEWER" }, { id: "hr1", role: "HR" }, { id: "s1", role: "CANDIDATE" }] as const;
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await planBasics(d.query);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('omi', 'Omi', 'INTERVIEWER', 'x'), ('hr1', 'Hana', 'HR', 'x')`);
});
after(async () => { await d?.close(); });

/** Someone past the test, whose interview with Neha began an hour ago, in a round that asks for a picture. */
async function talk(startsAt = hoursAgo(1)) {
  const k = await job(), who = await person(k, 120);
  await runPlans();
  await prisma.driveRound.update({ where: { id: `${k}r2` }, data: { proof: true } });
  await prisma.interviewBooking.updateMany({ where: { interviewerId: "neha", status: "BOOKED" }, data: { status: "DONE" } }); // one at a time
  const { id } = await prisma.interviewBooking.create({ data: { roundId: `${k}r2`, studentId: who, interviewerId: "neha", startsAt, minutes: 30, status: "BOOKED", createdById: "admin" } });
  return { k, who, id };
}

t("the interviewer adds it; it is kept sealed and without its place, and the next one takes its place", async () => {
  const { id } = await talk();
  assert.equal(await needsProof(id), true);
  await saveProof(NEHA, id, withPart(JPEG, 0xe1, "Exif GPS 18.52"));
  await saveProof(NEHA, id, withPart(JPEG, 0xe1, "Exif GPS 18.52"));
  assert.equal(await needsProof(id), false);
  const got = await proofFor(NEHA, id);
  assert.ok(got && got[0] === 0xff && !Buffer.from(got).includes("GPS"));
  const row = await prisma.interviewProof.findUniqueOrThrow({ where: { bookingId: id } });
  assert.deepEqual([row.size, row.data[0] === 0xff && row.data[1] === 0xd8], [got.length, false]);
  assert.equal(await prisma.auditLog.count({ where: { action: "interview.proof", entityId: id } }), 2);
});

t("only HR and that interviewer open it, and an interviewer no longer once it is cancelled", async () => {
  const { id, who } = await talk();
  await saveProof(NEHA, id, JPEG);
  assert.ok(await proofFor(HR, id));
  for (const u of [OTHER, STUDENT, { id: who, role: "CANDIDATE" } as const]) assert.equal(await proofFor(u, id), null);
  await refused(saveProof(OTHER, id, JPEG), /not found/i);
  await prisma.interviewBooking.update({ where: { id }, data: { status: "CANCELLED" } });
  assert.equal(await proofFor(NEHA, id), null);
  await refused(saveProof(NEHA, id, JPEG), /not found/i);
});

t("not a picture, before the interview, or after HR decided: refused", async () => {
  const { id, k, who } = await talk();
  await refused(saveProof(NEHA, id, new Uint8Array(Buffer.from("%PDF-1.7"))), /JPEG/);
  await refused(saveProof(NEHA, (await talk(new Date(Date.now() + 3600_000))).id, JPEG), /starts/);
  await prisma.roundDecision.create({ data: { roundId: `${k}r2`, userId: who, decision: "FAIL", decidedById: "admin" } });
  await refused(saveProof(NEHA, id, JPEG), /decided/);
});

t("a round without the setting needs none; one with it isn't passed by the plan without, and a picture of an earlier time doesn't count", async () => {
  const { id, k, who } = await talk();
  await prisma.scorecard.create({ data: { bookingId: id, recommendation: "HIRE", ratings: { Skill: 5 } } });
  assert.equal((await runPlans()).moved, 0);
  await saveProof(NEHA, id, JPEG);
  await prisma.interviewProof.update({ where: { bookingId: id }, data: { createdAt: hoursAgo(5) } });
  assert.deepEqual([await needsProof(id), (await runPlans()).moved], [true, 0]);
  await saveProof(NEHA, id, JPEG);
  assert.equal((await runPlans()).moved, 1);
  assert.equal(await prisma.roundDecision.count({ where: { roundId: `${k}r2`, userId: who, decision: "PASS" } }), 1);
  const other = await talk();
  await prisma.driveRound.update({ where: { id: `${other.k}r2` }, data: { proof: null } });
  assert.equal(await needsProof(other.id), false);
});

t("it goes when the person withdraws, though the interview stays, and with the interview itself", async () => {
  const { id, who } = await talk();
  await saveProof(NEHA, id, JPEG);
  await prisma.application.update({ where: { id: `${who}a` }, data: { statusHash: fingerprint("the-code") } });
  const { slug } = await prisma.company.findUniqueOrThrow({ where: { id: "home" }, select: { slug: true } });
  assert.equal(await withdraw(slug, "the-code"), true);
  assert.deepEqual([await prisma.interviewProof.count({ where: { bookingId: id } }), await prisma.interviewBooking.count({ where: { id } })], [0, 1]);
  const next = await talk();
  await saveProof(NEHA, next.id, JPEG);
  await prisma.interviewBooking.delete({ where: { id: next.id } });
  assert.equal(await prisma.interviewProof.count({ where: { bookingId: next.id } }), 0);
});
