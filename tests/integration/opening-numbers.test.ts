// openings task 17: every number on an opening is the length of the list it opens (FR-B5, FR-B6, AC-B3).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { exportApplicants, filterFrom, listApplicants, samePerson } from "../../src/lib/openings/applicants";
import { decideInOpening, moveIn, turnDown, undoTurnDown } from "../../src/lib/openings/deciding";
import { numbersFor } from "../../src/lib/openings/numbers";
import { holdOpening, saveOpening, setOpeningState } from "../../src/lib/openings/openings";
import { myReferrals } from "../../src/lib/openings/referrals";
import { saveCompany } from "../../src/lib/company";
import { prisma } from "../../src/lib/db";
import { todayIn } from "../../src/lib/people/fields";
import { readSheet } from "../../src/lib/sheets";
import { ACTOR, asHome, peopleDb, person } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const actor = { ...ACTOR, today: todayIn("Asia/Kolkata") };
let d: Awaited<ReturnType<typeof peopleDb>>;
let job = "", drive = "", n = 0;

const applied = async (name: string, source: string, email = `${name}@example.test`) => {
  await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "createdAt") VALUES ('${name}', '${job}', '${name}', '${email}', '${source.replaceAll("'", "''")}', 'yes', now(), now() + interval '${++n} minutes')`);
  return name;
};
const user = async (id: string) => (await asHome(() => prisma.application.findUniqueOrThrow({ where: { id } }))).userId!;
/** An offer whose first version was approved, unless `sent` is false, and answered so many days after the job opened. */
async function offer(id: string, state: string, x: { sent?: boolean; answer?: string; days?: number } = {}) {
  const [f, by] = [`f-${id}`, await user(id)];
  await d.query(`INSERT INTO "Offer"(id, "candidateId", "driveId", state, "answerBy", "endedAt", "employeeId") VALUES ('${f}', '${by}', '${drive}', '${state}', current_date + 7, ${state === "WAITING" ? "NULL" : "now()"}, ${state === "JOINED" ? `(SELECT id FROM "Employee" LIMIT 1)` : "NULL"})`);
  await d.query(`INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById") VALUES ('l-${id}', '${f}', 'LETTER', 'l.pdf', 'pdf', 1, 'x', 'x', 'admin'), ('s-${id}', '${f}', 'SIGNED', 's.pdf', 'pdf', 1, 'x', 'x', 'admin')`);
  await d.query(`INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "employmentType", "joinOn", "letterId", "editorIds", "submittedAt", "approvedById", "approvedAt", answer, "answeredAt", "typedName", "letterSha", "signedId", "recordedById", "answerNote") VALUES
    ('v-${id}', '${f}', 1, 'x', 'x', 'acme', 'pune', 'PERMANENT', current_date + 30, 'l-${id}', ARRAY['x'], now(), ${x.sent === false ? "NULL, NULL" : "'admin', now()"}, ${x.answer ? `'${x.answer}', (SELECT "openedAt" FROM "Opening" WHERE id = '${job}') + interval '${x.days} days 1 hour', ${x.answer === "PAPER" ? "NULL, 'x'" : "'x', 'x'"}, 's-${id}', ${x.answer === "PAPER" ? "'admin', 'x'" : "NULL, NULL"}` : "NULL, NULL, NULL, NULL, NULL, NULL, NULL"})`);
}

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  await asHome(async () => {
    await saveCompany(ACTOR, { name: "Acme India", slug: "acme" });
    job = await saveOpening(actor, null, { title: "Accounts Executive", roleId: "acc", description: "Books.", entityId: "acme", locationId: "pune", departmentId: null, employmentType: null, places: 2, lastDay: null });
    await setOpeningState(actor, job, "OPEN");
    drive = (await prisma.opening.findUniqueOrThrow({ where: { id: job } })).driveId;
  });
  await person("Ana Joined");
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind) VALUES ('r1', '${drive}', 1, 'Talk', 'INTERVIEW'), ('r2', '${drive}', 2, 'Team', 'INTERVIEW')`);
});
after(async () => { await d?.close(); });

test("a job nobody applied for has zeros, not blanks", opts, async () => {
  const x = await asHome(() => numbersFor(job));
  assert.deepEqual(x.steps.map((s) => [s.label, s.total]), [["Applied", 0], ["Moved forward", 0], ["Passed Talk", 0], ["Passed Team", 0], ["Offered", 0], ["Accepted", 0], ["Joined", 0]]);
  assert.deepEqual([x.sources, x.reasons, x.days], [[], [], null]);
});

test("each number, in total and by source, and each reason, is the length of the list it opens (AC-B3)", opts, async () => {
  const inside = ["ana", "bo", "cy", "di", "ed", "flo"];
  for (const [i, who] of inside.entries()) await applied(who, i % 2 ? "LinkedIn" : "Referral");
  await applied("gus", "LinkedIn"); await applied("hal", "It's 100%"); await applied("ida", "Our site"); await applied("ida2", "LinkedIn", "ida2@example.test");
  await asHome(() => samePerson(actor, "ida", "ida2")); // one person: counted once
  await asHome(() => moveIn(actor, job, inside.map((id) => ({ id }))));
  for (const [id, r1, r2] of [["ana", "PASS", "PASS"], ["bo", "PASS", "PASS"], ["cy", "PASS", "PASS"], ["di", "PASS", "PASS"], ["ed", "PASS", null]] as const)
    for (const [round, was] of [["r1", r1], ["r2", r2]]) if (was) await d.query(`INSERT INTO "RoundDecision"("roundId", "userId", decision, "decidedById") VALUES ('${round}', '${await user(id)}', '${was}', 'admin')`);
  await offer("ana", "JOINED", { answer: "ACCEPTED", days: 10 });
  await offer("bo", "WITHDRAWN", { answer: "PAPER", days: 31 }); // they had accepted
  await offer("cy", "DECLINED");
  await offer("di", "WAITING", { sent: false }); // not approved yet, so nobody was offered anything
  await asHome(async () => { await turnDown(actor, job, ["ed", "gus"], "SKILLS"); await turnDown(actor, job, ["hal"], "LOCATION"); });

  const x = await asHome(() => numbersFor(job));
  assert.deepEqual(x.steps.map((s) => [s.label, s.total]), [["Applied", 9], ["Moved forward", 6], ["Passed Talk", 5], ["Passed Team", 4], ["Offered", 3], ["Accepted", 2], ["Joined", 1]]);
  assert.deepEqual(x.sources, ["It's 100%", "LinkedIn", "Our site", "Referral"]);
  assert.deepEqual(x.steps.map((s) => s.by["Referral"] ?? 0), [3, 3, 3, 2, 2, 1, 1]);
  assert.deepEqual(x.reasons, [{ reason: "SKILLS", n: 2 }, { reason: "LOCATION", n: 1 }]);
  assert.deepEqual(x.days, { median: 20, people: 2 });

  // What the page's links do: the same address, read the same way.
  const opens = async (q: Record<string, string>) => {
    const f = filterFrom(job, q);
    const [{ rows, total }, sheet] = await asHome(async () => [await listApplicants({ ...f, page: 1 }), (await readSheet(await exportApplicants(actor, f), "a.xlsx")).rows] as const);
    assert.equal(rows.length, total);
    assert.equal(sheet.length, total, "and the download");
    return total;
  };
  let checked = 0;
  for (const s of x.steps) {
    const q: Record<string, string> = s.step ? { step: s.step } : {};
    assert.equal(await opens(q), s.total, s.label);
    for (const source of x.sources) { assert.equal(await opens({ ...q, source }), s.by[source] ?? 0, `${s.label} by ${source}`); checked++; }
  }
  for (const r of x.reasons) { assert.equal(await opens({ reason: r.reason }), r.n, r.reason); checked++; }
  assert.equal(checked, 7 * 4 + 2);
});

test("whoever passed the last round still did, once they are turned down; a decision HR corrects doesn't count", opts, async () => {
  const passed = async () => (await asHome(() => numbersFor(job))).steps.find((s) => s.label === "Passed Team")!.total;
  assert.equal(await passed(), 4);
  await asHome(() => turnDown(actor, job, ["bo"], "FILLED")); // selected, and their offer has ended
  assert.equal(await passed(), 4);
  assert.equal((await asHome(() => listApplicants({ ...filterFrom(job, { step: "round:r2" }), page: 1 }))).total, 4);
  await asHome(() => undoTurnDown(actor, job, ["bo"]));
  assert.equal(await passed(), 4);
  const who = await user("bo");
  await asHome(() => prisma.$transaction(async (tx) => decideInOpening(tx, actor, await holdOpening(tx, job), { roundId: "r2", userIds: [who], decision: "FAIL", reason: "SKILLS" })));
  assert.equal(await passed(), 3);
});

test("a step nobody knows shows everyone, and another job's round nobody", opts, async () => {
  assert.equal(filterFrom(job, { step: "'; drop" }).step, "");
  assert.equal(filterFrom(job, { reason: "constructor" }).reason, "");
  assert.equal((await asHome(() => listApplicants({ ...filterFrom(job, { step: "round:elsewhere" }), page: 1 }))).total, 0);
});

test("a job with 5,000 applicants: its list and an employee's referrals don't read the whole table for each person", opts, async () => {
  const [{ id: ana }] = await d.query<{ id: string }>(`SELECT id FROM "Employee" WHERE name = 'Ana Joined'`);
  await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "referredById") SELECT 'many'||g, '${job}', 'Many '||g, 'many'||g||'@example.test', 'Our site', 'yes', now(), CASE WHEN g <= 200 THEN '${ana}' END FROM generate_series(1, 5000) g`);
  await d.query("ANALYZE");
  const took = async (f: () => Promise<unknown>) => { const t = Date.now(); await asHome(f); return Date.now() - t; };
  const [list, mine] = [await took(() => listApplicants({ ...filterFrom(job, {}), page: 1 })), await took(() => myReferrals(ana))];
  // 0.4 s on a quiet computer and 1.6 s on a very busy one; reading the whole table each time took 5 to 6 s.
  assert.ok(list < 3000 && mine < 3000, `list ${list} ms, referrals ${mine} ms`);
});
