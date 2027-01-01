// agent-chases task 8: a person's own number, "no reminders", and the clean-up (AC-6, FR-D1 to D5, BR-7).
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { toSend } from "../../src/lib/agent/list";
import { dropNumber, giveNumber, MY_NUMBER, myReminders, purgeAgent, wantReminders } from "../../src/lib/agent/reminders";
import { runAgent } from "../../src/lib/agent/run";
import type { SessionUser } from "../../src/lib/session";
import { purgeEveryCompany } from "../../src/lib/retention-server";
import { afresh, agentOn, at, chase, NOW, type World } from "../helpers/agent";
import { asHome, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const MEERA = { id: "meera", role: "EMPLOYEE", name: "Meera" } as unknown as SessionUser;
let w: World;
before(async () => { if (hasTestDb) w = await agentOn(); });
after(async () => { await w?.close(); });
beforeEach(async () => { if (hasTestDb) { await afresh(w); await w.query(`DELETE FROM "WorkReminder"`); await chase(w, "policies"); } });

t("a number with its yes, as WhatsApp wants it, with the words that were read; taken back, all of it goes", async () => {
  assert.deepEqual(await myReminders("rahul"), { off: false, number: null });
  await refused(giveNumber("rahul", "+91 98765 43210", false), /tick/i);
  for (const bad of ["98765 43210", "", "+91 98765", "hello", "+".repeat(200)]) await refused(giveNumber("rahul", bad, true), /country code/);
  await giveNumber("rahul", "+91 98765 43210", true);
  assert.deepEqual(await myReminders("rahul"), { off: false, number: "+919876543210" });
  const r = await prisma.workReminder.findUniqueOrThrow({ where: { userId: "rahul" } });
  assert.deepEqual([r.number, r.consentText, !!r.consentAt], ["919876543210", MY_NUMBER, true]);
  await dropNumber("rahul");
  const after = await prisma.workReminder.findUniqueOrThrow({ where: { userId: "rahul" } });
  assert.deepEqual([after.number, after.consentText, after.consentAt], [null, null, null]);
  await dropNumber("dev"); // never gave one
  assert.doesNotMatch(JSON.stringify(await prisma.auditLog.findMany()), /98765/);
});

t("no reminders: off the list at once, back when they want them, and the number stays as it was", async () => {
  await giveNumber("rahul", "+91 98765 43210", true);
  await runAgent(at(NOW)); assert.equal((await toSend(MEERA, NOW)).cards.length, 1);
  await wantReminders("rahul", false); assert.deepEqual([(await toSend(MEERA, NOW)).cards, await myReminders("rahul")], [[], { off: true, number: "+919876543210" }]);
  await wantReminders("rahul", true); assert.equal((await myReminders("rahul")).off, false);
});

t("what the agent kept goes after 90 days, what still waits stays (BR-7)", async () => {
  await runAgent(at(NOW));
  const open = (await prisma.agentAsk.findMany()).length; assert.ok(open > 0);
  await prisma.agentAsk.createMany({ data: [90, 91].map((d) => ({ id: `d${d}`, kind: "policies", ref: `r${d}`, userId: "rahul", since: new Date("2026-01-01"), endedOn: new Date(Date.parse(NOW) - d * 86_400_000), end: "DONE" })) });
  await prisma.agentMessage.createMany({ data: [90, 91].map((d) => ({ id: `m${d}`, toId: "rahul", senderId: "meera", firstSenderId: "meera", askIds: [`d${d}`], state: "SENT", writtenOn: new Date(Date.parse(NOW) - d * 86_400_000), since: new Date("2026-01-01") })) });
  await purgeAgent(NOW); await purgeAgent(NOW);
  assert.deepEqual((await prisma.agentAsk.findMany({ where: { endedOn: { not: null } } })).map((a) => a.id), ["d90"]);
  assert.deepEqual([(await prisma.agentMessage.findMany({ where: { state: "SENT" } })).map((m) => m.id), await prisma.agentAsk.count({ where: { endedOn: null } })], [["m90"], open]);
});

t("the number of somebody who left goes, and the daily clean-up does it", async () => {
  await w.query(`INSERT INTO "WorkReminder"("userId", number, "consentText", "consentAt") SELECT x, '919876543210', 'x', now() FROM unnest(ARRAY['rahul', 'gone']) x`);
  await purgeAgent(NOW);
  const left = async () => (await prisma.workReminder.findMany({ where: { number: { not: null } } })).map((r) => r.userId);
  assert.deepEqual(await left(), ["rahul"]);
  await w.query(`UPDATE "WorkReminder" SET number = '919876543210', "consentText" = 'x', "consentAt" = now() WHERE "userId" = 'gone'`);
  await purgeEveryCompany(); assert.deepEqual(await left(), ["rahul"]);
});

t("a candidate whose application was deleted leaves nothing; one whose account was, neither", async () => {
  await chase(w, "documents"); await runAgent(at(NOW));
  const kept = async () => [await prisma.agentAsk.count({ where: { userId: "asha", kind: "documents" } }), await prisma.agentMessage.count({ where: { toId: "asha" } })];
  assert.deepEqual(await kept(), [1, 1]);
  await purgeAgent(NOW); assert.deepEqual(await kept(), [1, 1]);
  await w.query(`UPDATE "AgentAsk" SET "endedOn" = '${NOW}', "end" = 'DONE'`);
  await w.query(`UPDATE "Application" SET "userId" = NULL WHERE "userId" = 'asha'`);
  await purgeAgent(NOW); assert.deepEqual(await kept(), [0, 0]);
});
