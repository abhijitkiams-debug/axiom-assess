// agent-chases task 5: the day's run (AC-3, AC-8, AC-9, FR-A5 to A8, FR-B6, FR-B7, DESIGN sections 5 and 10, review focus 1 to 3 and 5).
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { agentRan, everyCompanysAgent, runAgent } from "../../src/lib/agent/run";
import { AGENT_LIST, startAgent, stopAgent } from "../../src/lib/agent/setup";
import type { Kind } from "../../src/lib/agent/words";
import { afresh, agentOn, at, chase as set, during as while_, HEMA, NOW, onLeave, type World } from "../helpers/agent";
import { asHome } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const TUE = NOW, WED = "2026-12-30", THU = "2026-12-31", FRI = "2027-01-01", SAT = "2027-01-02", MON = "2027-01-04", TUE2 = "2027-01-05", WED2 = "2027-01-06", FRI2 = "2027-01-08";
let w: World;
before(async () => { if (hasTestDb) w = await agentOn(); });
after(async () => { await w?.close(); });
const chase = (...kinds: Kind[]) => set(w, ...kinds);
beforeEach(async () => { if (hasTestDb) { await afresh(w); await chase("policies", "items"); } });

const run = (day: string, time?: string) => runAgent(at(day, time));
const messages = async (state = "WAITING") => (await prisma.agentMessage.findMany({ where: { state }, orderBy: { id: "asc" } }));
/** Each as "to by sender: kinds". */
const said = async (state?: string) => {
  const kind = new Map((await prisma.agentAsk.findMany()).map((a) => [a.id, a.kind]));
  return (await messages(state)).map((m) => `${m.toId} by ${m.senderId}: ${m.askIds.map((i) => kind.get(i)).sort().join(" ")}`).sort();
};
const asks = async () => (await prisma.agentAsk.findMany({ orderBy: [{ kind: "asc" }, { ref: "asc" }] })).map((a) => `${a.kind} ${a.userId ?? "-"} ${a.times} ${a.why ?? a.end ?? "open"}`);
/** As the sender's Sent does. */
const sent = async (day: string, state = "SENT") => { for (const m of await messages()) {
  await w.query(`UPDATE "AgentMessage" SET state = '${state}', "byId" = "senderId", at = '${day} 05:00' WHERE id = '${m.id}'`);
  if (state !== "AWAY") for (const a of m.askIds) await w.query(`UPDATE "AgentAsk" SET times = times + 1, "askedOn" = '${day}' WHERE id = '${a}'`);
} };
const during = (on: string, off: string, fn: () => Promise<void>) => while_(w, on, off, fn);
const BOTH = ["rahul by meera: items policies"];

t("at 9:00 where the company is, once a day, one message for everything", async () => {
  assert.equal(await run(TUE, "08:59"), null);
  const r = await run(TUE);
  assert.deepEqual([r, await said()], [{ wrote: 1, closed: 0, failed: [] }, BOTH]);
  const [m] = await messages();
  assert.deepEqual([m.firstSenderId, m.writtenOn, m.since, m.byId], ["meera", new Date(TUE), new Date(TUE), null]);
  assert.equal(await run(TUE, "15:00"), null, "not twice");
  assert.deepEqual([(await agentRan())!.day, (await agentRan())!.failed], [TUE, []]);
});

t("in another time zone it is 9:00 there, and moving the clock doesn't run it twice", async () => {
  await during(`UPDATE "Company" SET "timeZone" = 'America/New_York' WHERE id = 'home'`, `UPDATE "Company" SET "timeZone" = 'Asia/Kolkata' WHERE id = 'home'`, async () => {
    assert.equal(await runAgent(new Date(`${TUE}T13:59:00Z`)), null);
    assert.ok(await runAgent(new Date(`${TUE}T14:00:00Z`)));
  });
  assert.equal(await run(TUE, "21:00"), null);
  assert.ok(await run(WED));
});

t("the server was down at 9:00: later the same day will do", async () => { assert.ok(await run(TUE, "23:30")); assert.deepEqual(await said(), BOTH); });

t("again after 2 working days, 3 times, then it is the accountable person's (AC-3)", async () => {
  await run(TUE); await sent(TUE);
  await run(WED); assert.deepEqual(await said(), []);
  await run(THU); assert.deepEqual(await said(), BOTH); await sent(THU);
  await run(FRI); await run(SAT); await run("2027-01-03"); assert.deepEqual(await said(), [], "a weekend doesn't count");
  await run(MON); assert.deepEqual(await said(), BOTH); await sent(MON);
  await run(TUE2); assert.deepEqual([await said(), await asks()], [[], ["items rahul 3 open", "policies rahul 3 open"]], "the third has its 2 days too");
  await run(WED2); assert.deepEqual([await said(), await asks()], [[], ["items rahul 3 THREE", "policies rahul 3 THREE"]]);
  await run(FRI2); assert.deepEqual([await said(), await asks()], [[], ["items rahul 3 THREE", "policies rahul 3 THREE"]], "never a fourth");
});

t("nobody is asked on a weekend, a holiday where they work, or a day of leave", async () => {
  await run(SAT); assert.deepEqual(await said(), []);
  await w.query(`INSERT INTO "Holiday"(id, "locationId", day, name) VALUES ('h1', 'blr', '${WED}', 'Elsewhere'), ('h2', 'pune', '${THU}', 'Here')`);
  await w.query(`DELETE FROM "Setting" WHERE key = 'agent.ran'`);
  await run(TUE); await sent(TUE);
  await run(THU); assert.deepEqual(await said(), []);
  await run(FRI); assert.deepEqual(await said(), BOTH, "Tuesday, then Wednesday and Friday");
  await w.query(`DELETE FROM "Holiday"`); await w.query(`DELETE FROM "AgentMessage"`); await w.query(`DELETE FROM "Setting" WHERE key = 'agent.ran'`); await w.query(`DELETE FROM "AgentAsk"`);
  await w.query(`INSERT INTO "LeaveType"(id, name, paid, private) VALUES ('sick', 'Sick', true, true)`);
  await w.query(`INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "fromDay", "toDay", state, "createdById", "answeredById", "answeredAt") VALUES ('lv', '${w.e.rahul}', 'sick', '${TUE}', '${TUE}', 'APPROVED', 'rahul', 'admin', now())`);
  for (const p of [1, 2]) await w.query(`INSERT INTO "LeaveDay"(id, "requestId", "employeeId", "typeId", day, part) VALUES ('ld${p}', 'lv', '${w.e.rahul}', 'sick', '${TUE}', ${p})`);
  await run(TUE); assert.deepEqual([await said(), await asks()], [[], ["items rahul 0 open", "policies rahul 0 open"]]);
  await run(WED); assert.deepEqual(await said(), BOTH);
  await w.query(`DELETE FROM "LeaveRequest"`);
});

t("“they are away” waits 5 working days and isn't one of the three", async () => {
  await run(TUE); await sent(TUE, "AWAY");
  for (const d of [WED, THU, FRI, MON]) { await run(d); assert.deepEqual(await said(), [], d); }
  await run(TUE2); assert.deepEqual([await said(), await asks()], [BOTH, ["items rahul 0 open", "policies rahul 0 open"]]);
});

t("not sent within 2 working days: the accountable person's, with the sender's name, and not one of the three", async () => {
  await run(TUE); await run(WED); assert.deepEqual(await said(), BOTH);
  await run(THU);
  const [m, ...more] = await messages();
  assert.deepEqual([m.senderId, m.firstSenderId, m.writtenOn, m.since, more.length], ["hema", "meera", new Date(TUE), new Date(THU), 0]);
  await run(FRI2); assert.deepEqual([(await messages()).length, await asks()], [1, ["items rahul 0 open", "policies rahul 0 open"]]);
  // Whoever answers changes: what nobody sent goes along.
  await during(`UPDATE "User" SET active = false WHERE id = 'hema'`, `UPDATE "User" SET active = true WHERE id = 'hema'`, async () => { await run("2027-01-11"); assert.equal((await messages())[0].senderId, "admin"); });
});

t("what is new joins the next message and doesn't bring it forward; an unsent one takes it in", async () => {
  await chase("policies"); await run(TUE); await sent(TUE);
  await chase("policies", "items");
  await run(WED); assert.deepEqual(await said(), []);
  await run(THU); assert.deepEqual(await said(), BOTH);
  await w.query(`DELETE FROM "AgentMessage"`); await w.query(`DELETE FROM "AgentAsk"`);
  await chase("policies"); await run(FRI); assert.deepEqual(await said(), ["rahul by meera: policies"]);
  await chase("policies", "items"); await run(MON); assert.deepEqual(await said(), BOTH);
});

t("an interview time goes out the next morning, whatever was asked when, and once", async () => {
  await chase("joining"); // Dev, by Meera
  await run(TUE); await sent(TUE);
  await chase("joining", "times");
  await w.query(`UPDATE "InterviewBooking" SET "interviewerId" = 'dev' WHERE id = 'held'`); await w.query(`UPDATE "User" SET role = 'INTERVIEWER' WHERE id = 'dev'`);
  await run(WED); assert.deepEqual(await said(), ["asha by hema: times", "dev by meera: times"]); await sent(WED);
  await run(THU); assert.deepEqual((await said()).filter((x) => x.startsWith("dev")), ["dev by meera: joining joining"], "the rest keeps its own 2 days"); await sent(THU);
  await run(FRI2); assert.ok(!(await said()).some((x) => x.includes("times")));
  await w.query(`UPDATE "InterviewBooking" SET "interviewerId" = 'ina' WHERE id = 'held'`); await w.query(`UPDATE "User" SET role = 'EMPLOYEE' WHERE id = 'dev'`);
});

t("done: closed, and out of an unsent message; open again, it starts at zero", async () => {
  await run(TUE); await sent(TUE);
  await run(THU);
  const accept = `INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way) SELECT 'again', 'pv', "employeeId", id, 'x', '${THU}', 'SIGNED_IN' FROM "EmploymentPeriod" WHERE "employeeId" = '${w.e.rahul}'`;
  await w.query(`ALTER TABLE "PolicyAcceptance" DISABLE TRIGGER USER`);
  await during(accept, `DELETE FROM "PolicyAcceptance" WHERE id = 'again'`, async () => {
    assert.equal((await run(FRI))!.closed, 1);
    assert.deepEqual([await said(), await asks()], [["rahul by meera: items"], ["items rahul 1 open", "policies rahul 1 DONE"]]);
  });
  await run(SAT);
  assert.deepEqual((await asks()).filter((a) => a.startsWith("policies")).sort(), ["policies rahul 0 open", "policies rahul 1 DONE"]);
});

t("everything done: the message goes, and nobody sent it", async () => {
  await chase("documents"); await run(TUE); assert.deepEqual(await said(), ["asha by hema: documents"]);
  await during(`UPDATE "Joining" SET documents = '[]' WHERE id = 'jn'`, `UPDATE "Joining" SET documents = '[{"id":"id","name":"Photo ID","required":true}]' WHERE id = 'jn'`, async () => { await run(WED); assert.deepEqual([await said(), await said("GONE")], [[], ["asha by hema: documents"]]); });
});

t("a line that can't be read closes nothing, asks nothing, and is named", async () => {
  await run(TUE);
  await during(`ALTER TABLE "PolicyAcceptance" RENAME TO "Elsewhere"`, `ALTER TABLE "Elsewhere" RENAME TO "PolicyAcceptance"`, async () => {
    const r = await run(WED);
    assert.deepEqual([r!.failed, r!.closed, await said(), (await agentRan())!.failed], [["policies"], 0, BOTH, ["policies"]]);
  });
});

t("another manager: the old one has nothing to send any more, and the new one does", async () => {
  await w.query(`ALTER TABLE "EmploymentChange" DISABLE TRIGGER USER`);
  await run(TUE);
  await during(`UPDATE "EmploymentChange" SET "managerId" = '${w.e.boss}' WHERE "employeeId" = '${w.e.rahul}' AND field = 'MANAGER'`, `UPDATE "EmploymentChange" SET "managerId" = '${w.e.meera}' WHERE "employeeId" = '${w.e.rahul}' AND field = 'MANAGER'`, async () => {
    await run(WED); assert.deepEqual([await said(), await said("GONE")], [["rahul by boss: items policies"], BOTH]);
  });
});

t("a task given to somebody else is asked of them, and the first isn't counted as having done it", async () => {
  await chase("joining"); await run(TUE); await sent(TUE);
  await during(`UPDATE "JoiningTask" SET "ownerId" = '${w.e.ina}' WHERE id = 'j-per'`, `UPDATE "JoiningTask" SET "ownerId" = '${w.e.rahul}' WHERE id = 'j-per'`, async () => {
    await run(WED);
    assert.ok((await asks()).includes("joining rahul 1 MOVED"));
    assert.deepEqual(await said(), ["ina by meera: joining"]);
  });
});

t("what HR has to do, and what the accountable person has to do, needs no message", async () => {
  await chase("joining", "jobs", "signins");
  await run(TUE);
  assert.deepEqual((await asks()).filter((a) => a.endsWith("OWN")), ["jobs hema 0 OWN", "joining - 0 OWN", "signins - 0 OWN"]);
  assert.ok(!(await said()).some((m) => m.startsWith("hema")));
});

t("nobody can answer for it: it does nothing until somebody can (review focus 3)", async () => {
  await during(`UPDATE "User" SET active = false WHERE id IN ('hema', 'admin')`, `UPDATE "User" SET active = true WHERE id IN ('hema', 'admin')`, async () => { assert.equal(await run(TUE), null); assert.deepEqual([await said(), await agentRan()], [[], null]); });
  assert.ok(await run(TUE, "11:00"));
});

t("20 on a list, the oldest first, and the rest is counted", async () => {
  await w.query(`INSERT INTO "User"(id, name, role, "passwordHash") SELECT 'n' || i, 'Person ' || i, 'EMPLOYEE', 'x' FROM generate_series(1, 25) i`);
  await w.query(`INSERT INTO "Employee"(id, number, name, "userId", "updatedAt") SELECT 'n' || i || 'e', 'N-' || i, 'Person ' || i, 'n' || i, now() FROM generate_series(1, 25) i`);
  await w.query(`INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn") SELECT 'n' || i || 'p', 'n' || i || 'e', CASE WHEN i <= 6 THEN '2026-12-10'::date ELSE '2024-01-01' END FROM generate_series(1, 25) i`);
  await w.query(`INSERT INTO "EmploymentChange"(id, "employeeId", field, "managerId", "startsOn", reason, "createdById") SELECT 'm' || i, 'n' || i || 'e', 'MANAGER', '${w.e.dev}', '2026-12-10', 'Joined', 'admin' FROM generate_series(1, 25) i`);
  await chase("policies");
  await run(TUE);
  const mine = async () => (await messages()).filter((m) => m.senderId === "dev").map((m) => m.toId);
  const first = await mine();
  assert.deepEqual([first.length, (await agentRan())!.behind.dev], [AGENT_LIST, 25 - AGENT_LIST]);
  assert.equal(first.filter((id) => ["n1", "n2", "n3", "n4", "n5", "n6"].includes(id)).length, 1, "those who joined later are due later");
  await sent(TUE); await run(WED);
  assert.deepEqual([(await mine()).length, (await agentRan())!.behind.dev], [5, undefined]);
  await w.query(`DELETE FROM "Employee" WHERE id LIKE 'n%e'`); await w.query(`DELETE FROM "User" WHERE id ~ '^n[0-9]'`);
});

t("what nobody sent doesn't take the accountable person's own room", async () => {
  await w.query(`INSERT INTO "User"(id, name, role, "passwordHash") SELECT 'n' || i, 'Person ' || i, 'EMPLOYEE', 'x' FROM generate_series(1, 21) i`);
  await w.query(`INSERT INTO "Employee"(id, number, name, "userId", "updatedAt") SELECT 'n' || i || 'e', 'N-' || i, 'Person ' || i, 'n' || i, now() FROM generate_series(1, 21) i`);
  await w.query(`INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn") SELECT 'n' || i || 'p', 'n' || i || 'e', '2024-01-01' FROM generate_series(1, 20) i`);
  await w.query(`INSERT INTO "EmploymentChange"(id, "employeeId", field, "managerId", "startsOn", reason, "createdById") SELECT 'm' || i, 'n' || i || 'e', 'MANAGER', '${w.e.dev}', '2024-01-01', 'Joined', 'admin' FROM generate_series(1, 20) i`);
  await chase("policies"); await run(TUE);
  await w.query(`INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn") VALUES ('n21p', 'n21e', '2024-01-01')`); // nobody above them
  await run(THU);
  const list = (await messages()).filter((m) => m.senderId === "hema");
  assert.deepEqual([list.filter((m) => m.firstSenderId === "dev").length, list.filter((m) => m.firstSenderId === "hema").map((m) => m.toId), (await agentRan())!.behind], [AGENT_LIST, ["n21"], {}]);
  await w.query(`DELETE FROM "Employee" WHERE id LIKE 'n%e'`); await w.query(`DELETE FROM "User" WHERE id ~ '^n[0-9]'`);
});

t("a message isn't late because its person was on leave", async () => {
  await run(TUE);
  await onLeave(w, "rahul", THU, async () => { await run(THU); assert.deepEqual(await said(), BOTH); });
  await run(FRI); assert.deepEqual(await said(), BOTH);
  await run(TUE2); assert.deepEqual(await said(), ["rahul by hema: items policies"]);
});

t("two at once write one message, 20 times over (AC-9)", async () => {
  for (let i = 0; i < 20; i++) {
    await w.query(`DELETE FROM "AgentMessage"`); await w.query(`DELETE FROM "AgentAsk"`); await w.query(`DELETE FROM "Setting" WHERE key = 'agent.ran'`);
    const r = await Promise.all([run(TUE), run(TUE)]);
    assert.deepEqual([r.filter((x) => x).length, await said()], [1, BOTH]);
  }
});

t("stopped while it reads, it writes nothing", async () => {
  const [r] = await Promise.all([run(TUE), stopAgent(HEMA, TUE)]);
  const open = [await said(), (await asks()).filter((a) => a.endsWith("open"))];
  assert.deepEqual(open, [[], []], r ? "it wrote first, and Stop took it back" : "it wrote nothing");
  assert.equal(await run(WED), null);
  await startAgent(HEMA, WED);
});

t("a week with every kind on changes nothing but the agent's own records (AC-8)", async () => {
  const tables = (await w.query(`SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE 'Agent%' AND tablename <> '_prisma_migrations' ORDER BY 1`)) as { t: string }[];
  const all = async () => { const out: Record<string, string> = {}; for (const { t } of tables) out[t] = ((await w.query(`SELECT md5(COALESCE(string_agg(x::text, '|' ORDER BY x::text), '')) AS m FROM "${t}" x${t === "Setting" ? ` WHERE key <> 'agent.ran'` : ""}`)) as { m: string }[])[0].m; return out; };
  await chase("policies", "items", "joining", "exits", "signins", "times", "scorecards", "nobody", "jobs", "documents", "unanswered", "mandates", "stages", "verifications", "expiring");
  const before = await all();
  for (const d of [TUE, WED, THU, FRI, SAT, "2027-01-03", MON]) { await run(d); await sent(d); }
  assert.deepEqual(await all(), before);
  assert.ok((await said("SENT")).length > 10);
});

t("the clock looks at every company, and one that isn't ready doesn't stop the rest", async () => {
  await w.query(`UPDATE "Setting" SET value = '{"day": "2099-01-01", "at": "", "failed": [], "behind": {}}' WHERE key = 'agent.ran'`);
  await everyCompanysAgent();
});
