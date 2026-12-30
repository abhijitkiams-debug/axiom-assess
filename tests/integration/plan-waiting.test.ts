// hiring-plan task 9 (FR-B10 in part, DESIGN section 6): who waits for HR in the rounds, each once and with the reason, on the dashboard.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { rowsOf, type Places } from "../../src/lib/home/lines";
import { addDays } from "../../src/lib/people/fields";
import { companyToday, viewerFor } from "../../src/lib/people/access";
import { runPlans } from "../../src/lib/plan/run";
import { asHome, peopleDb, person as employee } from "../helpers/people";
import { job, person, planBasics, sat, talked } from "../helpers/plan";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
let today = "";
const rows = async (f: Places = {}) => rowsOf(await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, today), "rounds", f);
/** Of this job only: [name, reason]. */
const waiting = async (k: string) => (await rows()).filter((r) => r.href.includes(`/${k}`)).map((r) => [r.what, r.detail!.split(": ")[1]]).sort();
const ago = (n: number) => new Date(`${addDays(today, -n)}T06:00:00Z`);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await planBasics(d.query);
  today = await asHome(companyToday);
});
after(async () => { await d?.close(); });

t("after a test: under the mark, with a warning, or ended; whoever moves by themselves, sits it or was decided on isn't there", async () => {
  const k = await job();
  const [below, warned, ended] = [await person(k, 99), await person(k, 140, { warnings: ["PENDING", "PENDING"] }), await person(k, 140, { status: "TERMINATED" })];
  await person(k, 140); await person(k, null); await person(k, 99, { status: "IN_PROGRESS" });
  const decided = await person(k, 50), out = await person(k, 50), paused = await person(k, 50);
  await prisma.roundDecision.create({ data: { roundId: `${k}r1`, userId: decided, decision: "NOT_SHORTLISTED", decidedById: "admin" } });
  await prisma.application.update({ where: { id: `${out}a` }, data: { withdrawnAt: new Date() } });
  await prisma.application.update({ where: { id: `${paused}a` }, data: { movesPausedAt: new Date() } });
  assert.deepEqual(await waiting(k), [[below, "below the mark"], [warned, "a warning to look at"], [ended, "the test ended without a result"]].sort());
  const [r] = (await rows()).filter((x) => x.what === below);
  assert.deepEqual([r.href, r.since, r.detail], [`/console/openings/${k}o/${below}a`, today, `${k}, Test: below the mark`]);
  assert.equal((await rows({ location: "blr" })).length, 0);
});

t("after an interview: a scorecard to read, a picture missing; a result that changed later, before and after the draft offer", async () => {
  const k = await job(), [hold, yes, pic, changed, drafted] = [await person(k, 120), await person(k, 120), await person(k, 120), await person(k, 120), await person(k, 120)];
  await runPlans();
  await talked(k, hold, "HOLD", { Skill: 5 }); await talked(k, yes, "HIRE", { Skill: 5 });
  await prisma.attempt.update({ where: { id: `${changed}t` }, data: { iq: 80 } });
  assert.deepEqual(await waiting(k), [[hold, "an interview to decide"], [changed, "a result changed"]].sort());
  await talked(k, changed, "HIRE", { Skill: 5 });
  assert.deepEqual((await waiting(k)).filter(([who]) => who === changed), [[changed, "a result changed"]], "once, not twice");
  await prisma.driveRound.update({ where: { id: `${k}r2` }, data: { proof: true } });
  await talked(k, pic, "HIRE", { Skill: 5 });
  assert.deepEqual((await waiting(k)).filter(([who]) => who === pic), [[pic, "the interview’s picture is missing"]]);
  await prisma.roundDecision.create({ data: { roundId: `${k}r2`, userId: drafted, decision: "PASS", decidedById: "admin" } });
  await prisma.offer.create({ data: { candidateId: drafted, driveId: k, versions: { create: { number: 1, name: "x", title: "x", entityId: "acme", locationId: "pune", editorIds: [] } } } });
  assert.deepEqual((await waiting(k)).filter(([who]) => who === drafted), [[drafted, "a draft offer to finish"]]);
  await prisma.attempt.update({ where: { id: `${drafted}t` }, data: { iq: 80 } });
  assert.deepEqual((await waiting(k)).filter(([who]) => who === drafted), [[drafted, "a result changed"]]);
});

t("selected, and no draft offer can be made: the job has no legal entity", async () => {
  const k = await job(), who = await person(k, 120);
  await runPlans(); await talked(k, who, "HIRE", { Skill: 5 }); await runPlans();
  assert.deepEqual(await waiting(k), [[who, "no draft offer could be made"]]);
  assert.match((await rows()).find((r) => r.what === who)!.detail!, /, Selected: /);
  await prisma.opening.update({ where: { id: `${k}o` }, data: { entityId: "acme" } });
  assert.deepEqual(await waiting(k), [], "the plan makes one within a minute");
});

t("over the days allowed counts working days of the job's place, in rounds HR decides too", async () => {
  const k = await job({ one: null }), who = await person(k, null), fresh = await person(k, null);
  await prisma.driveRound.update({ where: { id: `${k}r1` }, data: { days: 3 } });
  await prisma.application.update({ where: { id: `${who}a` }, data: { movedAt: ago(7) } }); // any seven days hold five working ones
  const mine = async () => (await rows()).filter((r) => r.what === who);
  const [r] = await mine();
  assert.deepEqual([r.detail, r.late, r.lateBy], [`${k}, Test: past the 3 days allowed`, true, 2]);
  assert.deepEqual((await waiting(k)).map((x) => x[0]), [who], `${fresh} still has time`);
  const work = [1, 2, 3, 4, 5, 6].map((n) => addDays(today, -n)).filter((x) => ![0, 6].includes(new Date(x).getUTCDay())).slice(0, 2);
  for (const day of work) await d.query(`INSERT INTO "Holiday"(id, "locationId", day, name) VALUES ('h${day}', 'pune', '${day}', 'Made-up day')`);
  assert.deepEqual(await mine(), [], "two holidays give them two more days");
  await prisma.application.update({ where: { id: `${who}a` }, data: { movedAt: ago(28) } });
  assert.equal((await mine()).length, 1);
  await prisma.attempt.create({ data: { id: "old", assessmentId: `${k}t`, candidateId: who, status: "SUBMITTED", iq: 1, items: [], deadlineAt: new Date(), replacedAt: new Date() } });
  assert.deepEqual(await mine(), [], "a retest given today starts the days again");
});

t("a filled job is one line that leads to closing it, and its people aren't counted one by one", async () => {
  const k = await job(), left = await person(k, 50), joined = await person(k, 120);
  await prisma.opening.update({ where: { id: `${k}o` }, data: { places: 1 } });
  await d.query(`ALTER TABLE "Offer" DISABLE TRIGGER USER`);
  await d.query(`INSERT INTO "Offer"(id, "candidateId", "driveId", state, "answerBy", "employeeId", "endedAt") VALUES ('${k}f', '${joined}', '${k}', 'JOINED', '2026-12-01', '${await employee("Jo Joined")}', now())`);
  const chosen = await person(k, 120);
  await prisma.roundDecision.createMany({ data: ["r1", "r2"].map((r) => ({ roundId: `${k}${r}`, userId: chosen, decision: "PASS" as const, decidedById: "admin" })) });
  const got = (await rows()).filter((r) => r.href.includes(`/${k}o`));
  assert.deepEqual(got.map((r) => [r.what, r.detail, r.href]), [[k, "Every place is filled. Close the job", `/console/openings/${k}o/close`]]);
  assert.ok(left);
});

t("a campus drive on the plan: the round's page is where HR decides", async () => {
  const k = await job(), who = `${k}s`;
  await prisma.opening.delete({ where: { id: `${k}o` } });
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('c1', 'North College', 'N')`);
  await prisma.user.create({ data: { id: who, name: who, role: "CANDIDATE", passwordHash: "x", collegeId: "c1" } });
  await prisma.driveCollege.create({ data: { driveId: k, collegeId: "c1" } });
  await prisma.studentJobRole.create({ data: { userId: who, roleId: "field" } });
  await sat(`${k}t`, who, 90);
  assert.deepEqual((await rows()).filter((r) => r.what === who).map((r) => [r.detail, r.href]), [[`${k}, Test: below the mark`, `/console/drives/${k}/rounds/${k}r1`]]);
});

t("in a round HR decides, of a job on the plan: a finished test and a sent scorecard wait too", async () => {
  const k = await job({ two: null }), who = await person(k, 120);
  await runPlans(); await talked(k, who, "HIRE", { Skill: 5 });
  assert.deepEqual(await waiting(k), [[who, "an interview to decide"]]);
  const h = await job({ one: null }), sits = await person(h, 120);
  assert.deepEqual(await waiting(h), [[sits, "a finished test to decide"]]);
  const none = await job({ one: null, two: null }); await person(none, 120);
  assert.deepEqual(await waiting(none), [], "a job without a plan is as it was");
});

t("a draft the plan made waits for HR to finish it, until HR has saved it", async () => {
  const k = await job(), who = await person(k, 120);
  await prisma.opening.update({ where: { id: `${k}o` }, data: { entityId: "acme" } });
  await runPlans(); await talked(k, who, "HIRE", { Skill: 5 }); await runPlans();
  assert.deepEqual(await waiting(k), [[who, "a draft offer to finish"]]);
  await prisma.offer.updateMany({ where: { driveId: k }, data: { revision: 2 } });
  assert.deepEqual(await waiting(k), []);
});

t("an interviewer's Hire for someone they referred moves nobody: HR decides", async () => {
  const k = await job(), who = await person(k, 120), e = await employee("Neha Referrer");
  await d.query(`UPDATE "Employee" SET "userId" = 'neha' WHERE id = '${e}'`);
  await prisma.application.update({ where: { id: `${who}a` }, data: { referredById: e } });
  await runPlans(); await talked(k, who, "HIRE", { Skill: 5 });
  await prisma.scorecard.updateMany({ where: { booking: { studentId: who } }, data: { authorId: "neha" } });
  await runPlans();
  assert.equal(await prisma.roundDecision.count({ where: { userId: who } }), 1);
  assert.deepEqual(await waiting(k), [[who, "an interview to decide"]]);
});
