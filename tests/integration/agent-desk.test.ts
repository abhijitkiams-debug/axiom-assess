// agent-chases task 7: the Agent page's work (AC-7, AC-10, AC-11, BR-3, BR-4, BR-6, FR-A7, FR-E2 to E5, DESIGN section 8).
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { prisma } from "../../src/lib/db";
import { agentPage, agentTrouble, askAgain, giveBack } from "../../src/lib/agent/desk";
import { countToSend, said, toSend } from "../../src/lib/agent/list";
import { runAgent } from "../../src/lib/agent/run";
import { startAgent, stopAgent } from "../../src/lib/agent/setup";
import type { SessionUser } from "../../src/lib/session";
import { afresh, agentOn, at, chase as set, during as while_, HEMA, NOW, type World } from "../helpers/agent";
import { asHome, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const u = (id: string, role: SessionUser["role"], name: string) => ({ id, role, name, email: null }) as unknown as SessionUser;
const MEERA = u("meera", "EMPLOYEE", "Meera"), ADMIN = u("admin", "SUPER_ADMIN", "Asha Admin"), OTHER = u("other", "SUPER_ADMIN", "Omar");
const WED = "2026-12-30", THU = "2026-12-31", FRI = "2027-01-01", MON = "2027-01-04", WED2 = "2027-01-06";
let w: World;
before(async () => { if (hasTestDb) { w = await agentOn(); await w.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('other', 'Omar', 'SUPER_ADMIN', 'x')`); await w.query(`ALTER TABLE "PolicyAcceptance" DISABLE TRIGGER USER`); } });
after(async () => { await w?.close(); });
beforeEach(async () => { if (hasTestDb) { await afresh(w); await set(w, "policies", "items"); } });

const during = (on: string, off: string, fn: () => Promise<void>) => while_(w, on, off, fn);
const run = (day: string) => runAgent(at(day));
const page = async (who = HEMA, day = NOW) => (await agentPage(who, 1, at(day, "12:00")))!;
const send = async (who: SessionUser, day: string) => { for (const c of (await toSend(who, day)).cards) await said(who, c.id, "SENT", day); await w.query(`UPDATE "AgentMessage" SET at = '${day} 10:00' WHERE "writtenOn" = '${day}' AND at IS NOT NULL`); };
const accepted = (fn: () => Promise<void>) => during(`INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way) SELECT 'again', 'pv', "employeeId", id, 'x', '${NOW}', 'SIGNED_IN' FROM "EmploymentPeriod" WHERE "employeeId" = '${w.e.rahul}'`, `DELETE FROM "PolicyAcceptance" WHERE id = 'again'`, fn);
const who = (x: { what: string; who: string | null }[]) => x.map((i) => `${i.what}: ${i.who}`);

t("only Company Admin and the two who answer for it have the page", async () => {
  await run(NOW);
  assert.deepEqual([await agentPage(MEERA, 1), await agentPage(u("hari", "HR", "Hari"), 1)], [null, null]);
  assert.deepEqual([(await page(OTHER)).may, (await page(ADMIN)).may, (await page()).may], ["sees", "sends", "sends"]);
  for (const x of [MEERA, OTHER]) { await refused(giveBack(x, "m", NOW), /not found/); await refused(askAgain(x, "a"), /not found/); }
});

t("the switches say what each kind still waits for", async () => {
  await w.query(`UPDATE "Setting" SET value = value || '{"words": null}'::jsonb WHERE key = 'agent'`);
  const k = async () => new Map((await page()).kinds.map((x) => [x.kind, x.on ? "on" : x.needs ?? "off"]));
  const a = await k();
  assert.deepEqual([a.size, a.get("policies"), a.get("jobs"), a.get("documents"), a.get("expiring"), a.get("mandates")], [15, "on", "off", "WORDS", "WORDS", "off"]);
  await during(`UPDATE "Setting" SET value = 'false' WHERE key = 'field.on'`, `UPDATE "Setting" SET value = 'true' WHERE key = 'field.on'`, async () => { const b = await k(); assert.deepEqual([b.has("mandates"), b.has("expiring"), b.size], [false, false, 11], "without field hiring its kinds aren't there (FR-A8)"); });
});

t("what waits: no answer after three, with its days", async () => {
  for (const d of [NOW, THU, MON]) { await run(d); await send(MEERA, d); }
  await run(WED2);
  const p = await page(HEMA, WED2);
  assert.deepEqual(p.three.items.map((x) => [x.what, x.who, x.days]), [["Policies not accepted", "Rahul", [NOW, THU, MON]], ["Items not confirmed", "Rahul", [NOW, THU, MON]]]);
  assert.match(p.three.items[0].href, /^\//);
  await accepted(async () => assert.deepEqual(who((await page(HEMA, WED2)).three.items), ["Items not confirmed: Rahul"], "it leaves when it is done"));
  // Asked afresh: from the first message, once the 2 days are over.
  const { id } = p.three.items[0];
  await askAgain(HEMA, id);
  await run("2027-01-07");
  const [c] = (await toSend(MEERA, "2027-01-07")).cards; assert.deepEqual([c.nth, c.things.length], [1, 1]);
});

t("what nobody sent: who didn't, send it or give it back", async () => {
  await run(NOW); await run(THU);
  const [x] = (await page(HEMA, THU)).notSent.cards;
  assert.deepEqual([x.to, x.by, x.things.length], ["Rahul", "Meera", 2]);
  assert.deepEqual((await page(OTHER, THU)).notSent.cards.length, 1, "Company Admin sees it, and can't send it");
  await giveBack(HEMA, x.id, THU);
  assert.deepEqual([await countToSend("meera"), (await page(HEMA, THU)).notSent.cards], [1, []]);
  await run(FRI); assert.equal(await countToSend("meera"), 1, "its 2 days begin again");
  await refused(giveBack(HEMA, x.id, THU), /not found/);
});

t("what was said to be wrong, and by whom; asking again is a choice", async () => {
  await run(NOW); const [c] = (await toSend(MEERA, NOW)).cards;
  await said(MEERA, c.id, { wrong: [c.things[0].id] }, NOW);
  const [x] = (await page()).wrong.items; assert.deepEqual([x.what, x.who, x.by], ["Policies not accepted", "Rahul", "Meera"]);
  await askAgain(ADMIN, x.id); assert.deepEqual((await page()).wrong.items, []);
  await refused(askAgain(HEMA, c.things[1].id), /not found/);
});

t("their own things, with the reason in words", async () => {
  await set(w, "signins", "jobs", "joining", "unanswered", "documents");
  await during(`INSERT INTO "WorkReminder"("userId", off) VALUES ('asha', true)`, `DELETE FROM "WorkReminder"`, async () => {
    await run(NOW);
    assert.deepEqual((await page()).yours.items.map((x) => `${x.what}: ${x.reason}`).sort(), ["Jobs past their last day to apply: Yours to do", "Joiners’ documents missing: Wants no reminders", "Joining tasks: Yours to do", "Offers without an answer: Didn’t agree to messages", "Sign-ins still open: Yours to do"]);
  });
});

t("the last 30 days count things, and only a thing done after a message counts as that (BR-3)", async () => {
  await set(w, "policies", "items", "joining");
  await run(NOW); await send(MEERA, NOW); // policy, item, and 4 joining tasks of which HR's own isn't asked
  await accepted(async () => { await run(WED); assert.deepEqual((await page(HEMA, WED)).month, { asked: 5, done: 1, not: 4 }); });
  await w.query(`UPDATE "AgentAsk" SET "askedOn" = '2026-11-20'`);
  assert.deepEqual((await page(HEMA, WED)).month, { asked: 0, done: 0, not: 0 });
});

t("the log: day, whom, about what, who was asked to send it, what became of it, and no text or number", async () => {
  await w.query(`INSERT INTO "WorkReminder"("userId", number, "consentText", "consentAt") VALUES ('rahul', '919876543210', 'x', now())`);
  await run(NOW); await send(MEERA, NOW); await run(THU);
  const { log } = await page(HEMA, THU);
  assert.deepEqual(log.rows.map(({ id: _, ...r }) => r), [
    { day: THU, to: "Rahul", kinds: ["Policies not accepted", "Items not confirmed"], sender: "Meera", became: "Waits to be sent" },
    { day: NOW, to: "Rahul", kinds: ["Policies not accepted", "Items not confirmed"], sender: "Meera", became: "Sent" },
  ]);
  assert.doesNotMatch(JSON.stringify(await w.query(`SELECT * FROM "AgentMessage"`)) + JSON.stringify(await w.query(`SELECT * FROM "AgentAsk"`)) + JSON.stringify(await prisma.auditLog.findMany({ where: { entity: "agent" } })), /98765|Rahul|Hi |policy to read/);
  await w.query(`DELETE FROM "WorkReminder"`);
});

t("Stop empties every list at once, and the next run writes nothing (AC-7)", async () => {
  await run(NOW); await stopAgent(ADMIN, NOW);
  const p = await page();
  assert.deepEqual([(await toSend(MEERA, NOW)).cards, p.on, p.three.items, p.notSent.cards, p.yours.items, await run(WED), p.log.rows[0].became], [[], false, [], [], [], null, "Stopped by Asha Admin"]);
  await startAgent(HEMA, WED); await run(WED);
  assert.equal((await toSend(MEERA, WED)).cards[0].nth, 1);
});

t("it says when it didn't run, can't read something, or nobody answers for it (FR-E5)", async () => {
  const trouble = (day: string) => agentTrouble(at(day, "12:00"));
  await w.query(`UPDATE "Setting" SET value = value || '{"since": "${NOW}"}'::jsonb WHERE key = 'agent'`);
  assert.deepEqual(await trouble(NOW), []);
  await run(NOW); assert.deepEqual([await trouble(NOW), await trouble(WED)], [[], []]);
  assert.match((await trouble(THU)).join(), /hasn’t run since 29 Dec 2026/);
  await run(FRI); assert.deepEqual(await trouble(MON), [], "a weekend between isn't a day it missed");
  await during(`ALTER TABLE "PolicyAcceptance" RENAME TO "Elsewhere"`, `ALTER TABLE "Elsewhere" RENAME TO "PolicyAcceptance"`, async () => { await run(MON); assert.match((await trouble(MON)).join(), /couldn’t be read.*Policies not accepted/i); });
  await during(`UPDATE "User" SET active = false WHERE id IN ('hema', 'admin')`, `UPDATE "User" SET active = true WHERE id IN ('hema', 'admin')`, async () => assert.match((await trouble(MON)).join(), /nobody can answer/i));
  await stopAgent(HEMA, MON); assert.deepEqual(await trouble(WED2), []); await startAgent(HEMA, NOW);
});

test("nothing but the agent reads what the agent keeps, and it reads no private question (BR-4, AC-11)", () => {
  const files = (readdirSync("src", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => ({ f, text: readFileSync(`src/${f}`, "utf8") }));
  assert.deepEqual(files.filter((x) => !x.f.startsWith("lib/agent/") && /agentAsk|agentMessage|"AgentAsk"|"AgentMessage"/.test(x.text)).map((x) => x.f), []);
  assert.deepEqual(files.filter((x) => x.f.startsWith("lib/agent/") && /desks\/questions|help-setup|prisma\.question|"Question"/.test(x.text)).map((x) => x.f), []);
});
