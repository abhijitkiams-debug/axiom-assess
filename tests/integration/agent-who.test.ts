// agent-chases task 2: who has to act on each thing the dashboard shows, and who tells them (AC-1, AC-2, FR-A2, FR-A4, FR-B7, FR-D5, BR-5, DESIGN section 4).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { everyone, whoFor, type Asked } from "../../src/lib/agent/who";
import { KINDS, type Kind } from "../../src/lib/agent/words";
import { rowsOf, type Row } from "../../src/lib/home/lines";
import { viewerFor } from "../../src/lib/people/access";
import { agentWorld, AGREED, NOW, type World } from "../helpers/agent";
import { came } from "../helpers/field";
import { chosen } from "../helpers/papers";
import { asHome } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
let w: World;
before(async () => { if (hasTestDb) { w = await agentWorld(); await w.query(`ALTER TABLE "EmploymentChange" DISABLE TRIGGER USER`); } }); // history can't be rewritten; here a manager changes for a moment
after(async () => { await w?.close(); });

const rows = (kind: Kind, day = NOW): Promise<Row[]> => rowsOf(everyone(day), kind, {});
const who = async (kind: Kind, day = NOW): Promise<Asked[]> => whoFor(kind, await rows(kind, day), day);
/** Each as "what: whom, by whom" or why it is the accountable person's. */
const said = async (kind: Kind, day = NOW) => (await who(kind, day)).map((a) => `${a.row.id}: ${a.why ?? `${a.userId} by ${a.senderId ?? "-"}`}`).sort();
const one = async (kind: Kind) => { const all = await said(kind); assert.equal(all.length, 1, all.join("; ")); return all[0].split(": ")[1]; };
const leave = async (who: string, day: string, parts = [1, 2]) => {
  await w.query(`INSERT INTO "LeaveType"(id, name, paid, private) VALUES ('sick', 'Sick', true, true) ON CONFLICT DO NOTHING`);
  await w.query(`INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "fromDay", "toDay", state, "createdById", "answeredById", "answeredAt") VALUES ('lv-${who}', '${w.e[who]}', 'sick', '${day}', '${day}', 'APPROVED', '${who}', 'admin', now())`);
  for (const p of parts) await w.query(`INSERT INTO "LeaveDay"(id, "requestId", "employeeId", "typeId", day, part) VALUES ('ld-${who}-${p}', 'lv-${who}', '${w.e[who]}', 'sick', '${day}', ${p})`);
};
const back = (who: string) => w.query(`DELETE FROM "LeaveRequest" WHERE id = 'lv-${who}'`);
/** For as long as `fn` runs. */
const during = async (on: string, off: string, fn: () => Promise<void>) => { await w.query(on); try { await fn(); } finally { await w.query(off); } };

t("all 15 kinds: of whom, and by whom", async () => {
  const { e, vera, item } = w;
  const WANT: Record<Kind, string[]> = {
    policies: [`${e.rahul} pol: rahul by meera`], items: [`${item.rahul}: rahul by meera`],
    joining: ["j-desk: dev by meera", "j-hr: OWN", "j-man: dev by meera", "j-per: rahul by meera"],
    exits: [`x-desk: dev by meera`, `x-gone ${w.desk}: dev by meera`, "x-hr: OWN", "x-man: meera by boss"],
    signins: [`${e.gone}: OWN`], times: ["held: asha by hema", "held: ina by meera"], scorecards: ["done: neha by -"], nobody: [`${w.stuck}r1 ${w.alone}: neha by -`],
    jobs: ["j1o: hema by -"], documents: [`${w.asha}: asha by hema`], unanswered: [`${w.cara}: NO_CONSENT`],
    mandates: [`${w.late}: ravi by -`], stages: [`${w.stage}a: ravi by -`, `${vera.app}: ravi by -`], verifications: [`${vera.app}: ${vera.who} by ravi`], expiring: [`${vera.app} licence: ${vera.who} by ravi`],
  };
  for (const k of Object.keys(KINDS) as Kind[]) assert.deepEqual(await said(k), WANT[k].sort(), k);
});

t("it is the person the dashboard names", async () => {
  const names = new Map((await prisma.user.findMany({ select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  for (const k of Object.keys(KINDS) as Kind[]) for (const a of await who(k)) {
    if (a.why === "OWN") { assert.equal(a.row.who, "HR", k); continue; }
    const name = names.get(a.userId!)!;
    if (a.desk) assert.equal(a.row.who, "IT"); // its lead
    else if (k === "times") assert.match(a.row.who!, a.staff ? new RegExp(name) : /the candidate/i);
    else if (k === "documents" || k === "unanswered") assert.deepEqual([a.row.who, a.row.what], ["The candidate", a.userId]);
    else if (k === "verifications" || k === "expiring") assert.equal(a.row.what, name); // the dashboard says HR; the spec asks the candidate
    else if (k === "nobody") assert.equal(a.row.who, "HR"); // the spec asks the round's interviewers
    else assert.equal(a.row.who, name, `${k} ${a.row.id}`);
  }
});

t("it sees what the dashboard shows somebody who sees everyone, and their own things too", async () => {
  await w.query(`UPDATE "Employee" SET "userId" = NULL WHERE id = '${w.e.rahul}'`);
  await w.query(`UPDATE "Employee" SET "userId" = 'admin' WHERE id = '${w.e.rahul}'`);
  const admin = await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, NOW), ids = (r: Row[]) => r.map((x) => x.id);
  for (const k of Object.keys(KINDS) as Kind[]) if (k !== "policies" && k !== "items") assert.deepEqual(ids(await rows(k)), ids(await rowsOf(admin, k, {})), k);
  assert.deepEqual([(await rowsOf(admin, "policies", {})).length, await one("policies")], [0, "admin by meera"]);
  await w.query(`UPDATE "Employee" SET "userId" = 'rahul' WHERE id = '${w.e.rahul}'`);
});

t("only from its day on", async () => {
  assert.deepEqual([await said("policies", "2026-12-14"), (await said("policies", "2026-12-15")).length], [[], 1], "the day it is due");
  assert.deepEqual([await said("items", "2026-12-24"), (await said("items", "2026-12-28")).length], [[], 1], "late after three working days");
  assert.deepEqual([await said("unanswered", "2026-12-28"), await said("unanswered", "2027-01-01")], [[], [`${w.cara}: OVER`]]);
});

t("a manager who is away, has left or can't sign in is passed over, up to the accountable person", async () => {
  await leave("meera", NOW);
  assert.equal(await one("policies"), "rahul by boss");
  await during(`UPDATE "User" SET active = false WHERE id = 'boss'`, `UPDATE "User" SET active = true WHERE id = 'boss'`, async () => assert.equal(await one("policies"), "rahul by -"));
  await back("meera");
  await leave("meera", NOW, [1]);
  assert.equal(await one("policies"), "rahul by meera", "half a day off is a day she is here");
  await back("meera");
  await during(`UPDATE "Employee" SET "userId" = NULL WHERE id = '${w.e.meera}'`, `UPDATE "Employee" SET "userId" = 'meera' WHERE id = '${w.e.meera}'`, async () => assert.equal(await one("policies"), "rahul by boss"));
  await during(`UPDATE "EmploymentPeriod" SET "lastDay" = '2026-12-28' WHERE "employeeId" = '${w.e.meera}'`, `UPDATE "EmploymentPeriod" SET "lastDay" = NULL WHERE "employeeId" = '${w.e.meera}'`, async () => assert.equal(await one("policies"), "rahul by boss"));
  await during(`UPDATE "EmploymentChange" SET "managerId" = '${w.e.boss}' WHERE "employeeId" = '${w.e.rahul}' AND field = 'MANAGER'`, `UPDATE "EmploymentChange" SET "managerId" = '${w.e.meera}' WHERE "employeeId" = '${w.e.rahul}' AND field = 'MANAGER'`, async () => assert.equal(await one("policies"), "rahul by boss", "whoever is the manager today"));
});

t("whoever can't act, or said no reminders, is the accountable person's", async () => {
  await during(`UPDATE "User" SET active = false WHERE id = 'rahul'`, `UPDATE "User" SET active = true WHERE id = 'rahul'`, async () => assert.equal(await one("policies"), "NO_SIGNIN"));
  await during(`UPDATE "Employee" SET "userId" = NULL WHERE id = '${w.e.rahul}'`, `UPDATE "Employee" SET "userId" = 'rahul' WHERE id = '${w.e.rahul}'`, async () => {
    const [a] = await who("policies"); assert.deepEqual([a.why, a.userId], ["NO_SIGNIN", null]);
  });
  await during(`INSERT INTO "WorkReminder"("userId", off) VALUES ('rahul', true), ('asha', true)`, `DELETE FROM "WorkReminder"`, async () => assert.deepEqual([await one("policies"), await one("items"), await one("documents")], ["NO_REMINDERS", "NO_REMINDERS", "NO_REMINDERS"]));
  await during(`UPDATE "DeskMember" SET lead = false`, `UPDATE "DeskMember" SET lead = true WHERE "employeeId" = '${w.e.dev}'`, async () => assert.ok((await said("joining")).includes("j-desk: OWN"), "a desk without a lead"));
  await during(`UPDATE "InterviewHours" SET hours = '[]'`, `UPDATE "InterviewHours" SET hours = '[{"day":1,"from":600,"to":660}]' WHERE "userId" = 'ina'`, async () => assert.deepEqual((await said("nobody")).map((x) => x.split(": ")[1]), ["ina by meera", "neha by -"]));
  await during(`UPDATE "DriveRound" SET "interviewerIds" = '{ina}' WHERE id = '${w.stuck}r1'`, `UPDATE "DriveRound" SET "interviewerIds" = '{neha,ina}' WHERE id = '${w.stuck}r1'`, async () => assert.equal(await one("nobody"), "OWN", "everyone has given hours"));
});

t("a candidate hears from whoever owns their job, if that person may see it and is here", async () => {
  for (const [change, undo, why] of [
    [`UPDATE "User" SET active = false WHERE id = 'hema'`, `UPDATE "User" SET active = true WHERE id = 'hema'`, "can't sign in"],
    [`UPDATE "User" SET role = 'VIEWER' WHERE id = 'hema'`, `UPDATE "User" SET role = 'HR' WHERE id = 'hema'`, "isn't in hiring any more"],
    [`UPDATE "EmployeeAccess" SET everyone = false, "locationIds" = '{blr}' WHERE "userId" = 'hema'`, `UPDATE "EmployeeAccess" SET everyone = true, "locationIds" = '{}' WHERE "userId" = 'hema'`, "may not see this offer"],
  ]) await during(change, undo, async () => assert.equal(await one("documents"), "asha by -", why));
  await during(`UPDATE "Mandate" SET "assigneeId" = 'neha'`, `UPDATE "Mandate" SET "assigneeId" = 'ravi'`, async () => assert.deepEqual([await one("verifications"), (await said("mandates"))[0].split(": ")[1]], [`${w.vera.who} by -`, "NO_PAGE"], "someone who can't work on mandates"));
  await during(`UPDATE "Mandate" SET "assigneeId" = NULL`, `UPDATE "Mandate" SET "assigneeId" = 'ravi'`, async () => assert.equal((await said("mandates"))[0].split(": ")[1], "OWN"));
});

t("a role the company made is asked what its modules open, and sends for its own mandates only", async () => {
  const made = (levels: string) => `INSERT INTO "StaffRole"(id, name, levels) VALUES ('made', 'Made', '${levels}') ON CONFLICT (id) DO UPDATE SET levels = EXCLUDED.levels`;
  const as = async (who: string, was: string, levels: string, fn: () => Promise<void>) => {
    await w.query(made(levels)); await w.query(`INSERT INTO "StaffAccess"("userId", "roleId", "allOpenings") VALUES ('${who}', 'made', true)`);
    await during(`UPDATE "User" SET role = 'STAFF' WHERE id = '${who}'`, `UPDATE "User" SET role = '${was}' WHERE id = '${who}'`, fn);
    await w.query(`DELETE FROM "StaffAccess"`);
  };
  await as("neha", "INTERVIEWER", '{"INTERVIEWS":"SEE"}', async () => assert.equal(await one("scorecards"), "neha by -"));
  await as("neha", "INTERVIEWER", '{"TIME":"MANAGE"}', async () => assert.equal(await one("scorecards"), "NO_PAGE"));
  await as("ravi", "RECRUITER", '{"FIELD":"MANAGE"}', async () => { assert.equal(await one("mandates"), "ravi by -"); assert.match(await one("expiring"), /by ravi$/); });
  await as("ravi", "RECRUITER", '{"FIELD":"SEE"}', async () => { assert.equal(await one("mandates"), "NO_PAGE"); assert.match(await one("expiring"), /by -$/); });
});

t("a candidate who didn't agree to messages isn't written to", async () => {
  await prisma.application.updateMany({ data: { consentText: "I agree." } });
  for (const k of ["documents", "verifications", "expiring"] as const) assert.equal(await one(k), "NO_CONSENT", k);
  assert.deepEqual(await said("times"), ["held: NO_CONSENT", "held: ina by meera"]);
  await prisma.fieldIdentity.update({ where: { applicationId: w.vera.app }, data: { consentText: AGREED } });
  assert.equal(await one("verifications"), `${w.vera.who} by ravi`, "said with the yes to papers");
  await prisma.application.updateMany({ data: { consentText: AGREED } });
});

t("an interview time is one thing for each side, and a new time a new one", async () => {
  const refs = async () => (await who("times")).map((a) => a.ref).sort(), before = await refs();
  assert.equal(new Set(before).size, 2);
  await during(`UPDATE "InterviewBooking" SET "askedAt" = '2026-12-29 03:00' WHERE id = 'held'`, `UPDATE "InterviewBooking" SET "askedAt" = '2026-12-28 06:00' WHERE id = 'held'`, async () => assert.ok((await refs()).every((r) => !before.includes(r))));
  await during(`UPDATE "InterviewBooking" SET "studentYesAt" = now() WHERE id = 'held'`, `UPDATE "InterviewBooking" SET "studentYesAt" = NULL WHERE id = 'held'`, async () => assert.deepEqual(await said("times"), ["held: ina by meera"]));
});

t("whoever has joined works here: their manager tells them, and not without a page for it", async () => {
  const { k, who: who2 } = await chosen();
  await prisma.fieldIdentity.create({ data: { applicationId: `${who2}a`, consentText: "x", consentAt: new Date() } });
  await came(k, who2, "2026-12-07");
  await prisma.paper.create({ data: { applicationId: `${who2}a`, askId: "licence", name: "l.jpg", type: "jpg", size: 1, sha256: "x", data: Buffer.from("x"), state: "ACCEPTED", addedById: who2, expiresOn: new Date("2027-01-10") } });
  await w.query(`INSERT INTO "EmploymentChange"(id, "employeeId", field, "managerId", "startsOn", reason, "createdById") VALUES ('mgr2', '${who2}e', 'MANAGER', '${w.e.dev}', '2026-12-07', 'Joined', 'admin')`);
  const mine = async () => (await who("expiring")).find((a) => a.row.id === `${who2}a licence`)!;
  await w.query(`UPDATE "Employee" SET "userId" = '${who2}' WHERE id = '${who2}e'`);
  assert.deepEqual([(await mine()).staff, (await mine()).senderId, (await mine()).why, (await mine()).employeeId], [true, "dev", null, `${who2}e`], "no candidate's yes needed");
  await w.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('${who2}2', 'x', 'EMPLOYEE', 'x')`);
  await w.query(`UPDATE "Employee" SET "userId" = '${who2}2' WHERE id = '${who2}e'`);
  assert.deepEqual([(await mine()).userId, (await mine()).why], [`${who2}2`, "NO_PAGE"], "the papers page is for the account they applied with");
});

t("where somebody works, and whether they are away", async () => {
  await leave("rahul", NOW);
  const [a] = await who("policies"), [c] = await who("documents"), s = (await who("scorecards"))[0];
  assert.deepEqual([[a.place, a.away, a.staff], [c.place, c.away, c.staff], [s.place, s.away, s.staff]], [["pune", true, true], ["pune", false, false], [null, false, true]]);
  await back("rahul");
});
