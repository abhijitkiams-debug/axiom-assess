// agent-chases task 6: a sender's list, opening WhatsApp, and what they say became of it (AC-4 to AC-6, FR-B2 to B8, BR-2, BR-5, D5, DESIGN section 7, review focus 1, 2 and 5).
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { openFor, said, toSend, waitingToSend } from "../../src/lib/agent/list";
import { runAgent } from "../../src/lib/agent/run";
import { stopAgent, startAgent } from "../../src/lib/agent/setup";
import type { Kind } from "../../src/lib/agent/words";
import type { SessionUser } from "../../src/lib/session";
import { dbStore } from "../../src/lib/settings";
import { afresh, agentOn, at, chase as set, during as while_, HEMA, NOW, type World, onLeave } from "../helpers/agent";
import { asHome, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const u = (id: string, role: SessionUser["role"], name: string) => ({ id, role, name, email: null }) as unknown as SessionUser;
const MEERA = u("meera", "EMPLOYEE", "Meera Rao"), BOSS = u("boss", "EMPLOYEE", "Boss"), ADMIN = u("admin", "SUPER_ADMIN", "Asha Admin"), DEV = u("dev", "EMPLOYEE", "Dev"), RAVI = u("ravi", "RECRUITER", "Ravi");
const THU = "2026-12-31";
let w: World;
before(async () => { if (hasTestDb) { w = await agentOn(); await w.query(`UPDATE "User" SET name = 'Meera Rao' WHERE id = 'meera'`); await w.query(`ALTER TABLE "PolicyAcceptance" DISABLE TRIGGER USER`); await w.query(`ALTER TABLE "EmploymentChange" DISABLE TRIGGER USER`); } });
after(async () => { await w?.close(); });
beforeEach(async () => { if (hasTestDb) { await afresh(w); await w.query(`DELETE FROM "WorkReminder"`); await start("policies", "items"); } });

const during = (on: string, off: string, fn: () => Promise<void>) => while_(w, on, off, fn);
const start = async (...kinds: Kind[]) => { await set(w, ...kinds); await asHome(() => runAgent(at(NOW))); };
const see = (who: SessionUser) => toSend(who, NOW);
const only = async (who: SessionUser) => { const { cards } = await see(who); assert.equal(cards.length, 1); return cards[0]; };
const state = async (id: string) => (await prisma.agentMessage.findUniqueOrThrow({ where: { id } })).state;
const asks = async () => (await prisma.agentAsk.findMany({ orderBy: { kind: "asc" } })).map((a) => `${a.kind} ${a.times} ${a.why ?? "-"}`);
const accepted = (fn: () => Promise<void>) => during(`INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way) SELECT 'again', 'pv', "employeeId", id, 'x', '${NOW}', 'SIGNED_IN' FROM "EmploymentPeriod" WHERE "employeeId" = '${w.e.rahul}'`, `DELETE FROM "PolicyAcceptance" WHERE id = 'again'`, fn);
const number = (n: string) => w.query(`INSERT INTO "WorkReminder"("userId", number, "consentText", "consentAt") VALUES ('rahul', '${n}', 'x', now())`);

t("one card for each person, with the words as agreed", async () => {
  const c = await only(MEERA);
  assert.deepEqual({ ...c, id: "", things: c.things.map((x) => x.words) }, {
    id: "", to: "Rahul", nth: 1, before: null, direct: false, things: ["a policy to read and accept", "an item to confirm"],
    text: "Hi Rahul, 2 things wait for you in Axiom: a policy to read and accept, and an item to confirm.\nPlease open https://axiom.example/my\nMeera, for Acme India",
  });
  assert.deepEqual([(await waitingToSend("meera")).length, (await waitingToSend("boss")).length, (await see(BOSS)).cards], [1, 0, []]);
});

t("what was done meanwhile is in no message, and the sender hears why a card went (AC-4)", async () => {
  const { id } = await only(MEERA);
  await accepted(async () => {
    const c = await only(MEERA);
    assert.match(c.text, /1 thing waits for you in Axiom: an item to confirm\.\nPlease open https:\/\/axiom\.example\/my\/tasks/);
    assert.match(decodeURIComponent(((await openFor(MEERA, id, NOW)) as { url: string }).url), /1 thing waits/);
    await during(`UPDATE "AssetEntry" SET "holderId" = '${w.e.dev}', step = 'CONFIRMED' WHERE "assetId" = '${w.item.rahul}' AND step = 'GIVEN'`, `UPDATE "AssetEntry" SET "holderId" = '${w.e.rahul}', step = 'GIVEN' WHERE "assetId" = '${w.item.rahul}' AND step = 'CONFIRMED'`, async () => {
      assert.equal(await openFor(MEERA, id, NOW), "gone");
      assert.deepEqual([await state(id), (await waitingToSend("meera")).length, (await see(MEERA)).cards], ["GONE", 0, []]);
    });
  });
});

t("all of it done before the list is opened: the list says so once", async () => {
  await start("policies"); await afresh(w); await start("policies");
  await accepted(async () => { const r = await see(MEERA); assert.deepEqual([r.cards, r.gone, (await see(MEERA)).gone], [[], 1, 0]); });
});

t("WhatsApp opens at the person only with the number they gave; otherwise the sender picks them (AC-6)", async () => {
  const { id } = await only(MEERA), open = async () => ((await openFor(MEERA, id, NOW)) as { url: string }).url;
  await w.query(`INSERT INTO "EmployeePrivate"("employeeId", phone, "updatedAt") VALUES ('${w.e.rahul}', '+91 91111 22222', now())`);
  assert.match(await open(), /^https:\/\/wa\.me\/\?text=Hi%20Rahul/, "the one in their private part is never used");
  await number("919876543210");
  const r = await see(MEERA);
  assert.deepEqual([r.cards[0].direct, /98765|91111/.test(JSON.stringify(r))], [true, false], "the page never has it");
  assert.match(await open(), /^https:\/\/wa\.me\/919876543210\?text=Hi%20Rahul/);
  await w.query(`DELETE FROM "WorkReminder"`);
  assert.match(await open(), /^https:\/\/wa\.me\/\?text=/, "taken back a moment before");
  await w.query(`DELETE FROM "EmployeePrivate"`);
});

t("the number they gave their manager opens for nobody else who has to send it (FR-D1)", async () => {
  await number("919876543210");
  const { id } = await only(MEERA), to = async (who: SessionUser) => ((await openFor(who, id, NOW)) as { url: string }).url;
  await w.query(`UPDATE "AgentMessage" SET "senderId" = 'hema' WHERE id = '${id}'`);
  assert.match(await to(HEMA), /^https:\/\/wa\.me\/\?text=Hi%20Rahul/, "nobody sent it, and it went to who answers for the agent");
  await w.query(`UPDATE "AgentMessage" SET "senderId" = 'boss', "firstSenderId" = 'boss' WHERE id = '${id}'`);
  await during(`UPDATE "User" SET active = false WHERE id = 'meera'`, `UPDATE "User" SET active = true WHERE id = 'meera'`, async () => assert.match(await to(BOSS), /^https:\/\/wa\.me\/\?text=Hi%20Rahul/, "the next one up, while their manager can't"));
});

t("the lawyer's yes taken back: a candidate is on no list, also not about an interview time (D8)", async () => {
  await afresh(w); await start("times");
  const c = (await see(HEMA)).cards.find((x) => x.text.includes("at Acme India"))!;
  await during(`UPDATE "Setting" SET value = value || '{"words": null}' WHERE key = 'agent'`, `UPDATE "Setting" SET value = value || '{"words": "${NOW}"}' WHERE key = 'agent'`, async () => {
    assert.equal(await openFor(HEMA, c.id, NOW), "gone");
    await afresh(w); await runAgent(at(NOW));
    assert.deepEqual((await see(HEMA)).cards, []);
    assert.equal((await prisma.agentAsk.findFirstOrThrow({ where: { userId: "asha" } })).why, "NO_CONSENT");
    assert.ok((await see(MEERA)).cards.length, "the interviewer is still asked");
  });
});

t("“no reminders” takes them off the list at once (FR-D1, FR-D5)", async () => {
  await w.query(`INSERT INTO "WorkReminder"("userId", off) VALUES ('rahul', true)`);
  assert.deepEqual((await see(MEERA)).cards, []);
});

t("a candidate's own number, for whoever owns the job, if it has its country code", async () => {
  await afresh(w); await start("documents");
  const c = await only(HEMA);
  assert.equal(c.text, "Hi asha, 1 thing waits for you at Acme India: documents for your joining.\nPlease open https://axiom.example/me/offer\nHema, for Acme India".replace("asha", c.to));
  assert.match(((await openFor(HEMA, c.id, NOW)) as { url: string }).url, /^https:\/\/wa\.me\/919876543210\?/);
  await during(`UPDATE "Application" SET phone = '98765 43210' WHERE id = 'ashaa'`, `UPDATE "Application" SET phone = '+91 98765 43210' WHERE id = 'ashaa'`, async () => assert.match(((await openFor(HEMA, c.id, NOW)) as { url: string }).url, /^https:\/\/wa\.me\/\?/));
});

t("a recruiter has a list for their mandates' people", async () => {
  await afresh(w); await start("verifications", "expiring");
  assert.match((await only(RAVI)).text, /2 things wait for you at Acme India: a paper for your joining, and a paper to renew\./);
});

t("Sent counts once, pressed twice or by two at once; the next is the second message", async () => {
  const { id } = await only(MEERA);
  await Promise.all([said(MEERA, id, "SENT", NOW), said(MEERA, id, "SENT", NOW)]); await said(MEERA, id, "SENT", NOW); await said(MEERA, id, "AWAY", NOW);
  assert.deepEqual([await state(id), await asks(), (await see(MEERA)).cards], ["SENT", ["items 1 -", "policies 1 -"], []]);
  const m = await prisma.agentMessage.findUniqueOrThrow({ where: { id } }); assert.deepEqual([m.byId, !!m.at], ["meera", true]);
  await runAgent(at(THU));
  const c = (await toSend(MEERA, THU)).cards[0]; assert.deepEqual([c.nth, c.before], [2, NOW]);
});

t("only what was in the message counts as asked", async () => {
  const { id } = await only(MEERA);
  await accepted(async () => { await openFor(MEERA, id, NOW); await said(MEERA, id, "SENT", NOW); });
  assert.deepEqual(await asks(), ["items 1 -", "policies 0 -"]);
});

t("told them myself counts as sent; away doesn't", async () => {
  await said(MEERA, (await only(MEERA)).id, "TOLD", NOW); assert.deepEqual(await asks(), ["items 1 -", "policies 1 -"]);
  await afresh(w); await start("policies", "items");
  const { id } = await only(MEERA); await said(MEERA, id, "AWAY", NOW); assert.deepEqual([await state(id), await asks()], ["AWAY", ["items 0 -", "policies 0 -"]]);
});

t("this is wrong: that one thing stops, the accountable person hears by whom, the rest stays", async () => {
  const { id, things } = await only(MEERA), item = things.find((x) => x.words.includes("item"))!.id;
  await refused(said(MEERA, id, { wrong: [] }, NOW), /Choose/); await refused(said(MEERA, id, { wrong: ["nonsense"] }, NOW), /Choose/);
  await said(MEERA, id, { wrong: [item] }, NOW);
  assert.deepEqual([await asks(), (await only(MEERA)).things.map((x) => x.words)], [["items 0 WRONG", "policies 0 -"], ["a policy to read and accept"]]);
  const log = await prisma.agentMessage.findFirstOrThrow({ where: { state: "WRONG" } }); assert.deepEqual([log.byId, log.askIds], ["meera", [item]]);
  const rest = await only(MEERA); await said(MEERA, rest.id, { wrong: [rest.things[0].id] }, NOW);
  assert.deepEqual([await state(id), (await waitingToSend("meera")).length, await asks()], ["WRONG", 0, ["items 0 WRONG", "policies 0 WRONG"]]);
  await runAgent(at(THU)); assert.deepEqual((await toSend(MEERA, THU)).cards, []);
});

t("somebody else's message isn't there, by page or by direct request (AC-10)", async () => {
  const { id } = await only(MEERA);
  for (const who of [BOSS, DEV, HEMA, ADMIN, RAVI]) { assert.equal(await openFor(who, id, NOW), null); await refused(said(who, id, "SENT", NOW), /not found/); }
  assert.equal(await openFor(MEERA, "nonsense", NOW), null);
});

t("not sent: it leaves the sender's list, and either of the two can send it, in their own name", async () => {
  const { id } = await only(MEERA);
  await runAgent(at(THU));
  assert.deepEqual([(await toSend(MEERA, THU)).cards, (await waitingToSend("meera")).length, (await waitingToSend("hema")).length, await openFor(MEERA, id, THU)], [[], 0, 0, null]);
  await refused(said(MEERA, id, "SENT", THU), /not found/);
  assert.match(decodeURIComponent(((await openFor(ADMIN, id, THU)) as { url: string }).url), /Asha, for Acme India$/);
  await said(HEMA, id, "SENT", THU);
  assert.deepEqual([(await prisma.agentMessage.findUniqueOrThrow({ where: { id } })).byId, await asks()], ["hema", ["items 1 -", "policies 1 -"]]);
});

t("stopped while WhatsApp is open: nothing opens, and Sent says it was stopped", async () => {
  const { id } = await only(MEERA);
  await stopAgent(HEMA, NOW);
  assert.deepEqual([(await see(MEERA)).cards, (await waitingToSend("meera")).length, await openFor(MEERA, id, NOW)], [[], 0, "gone"]);
  await refused(said(MEERA, id, "SENT", NOW), /stopped/);
  await startAgent(HEMA, NOW);
});

t("only what the sender was shown counts as asked", async () => {
  const { id, things } = await only(MEERA), item = things.find((x) => x.words.includes("item"))!.id;
  await refused(said(MEERA, id, "SENT", NOW, []), /reload/i);
  await said(MEERA, id, "SENT", NOW, [item]);
  assert.deepEqual([await asks(), (await prisma.agentMessage.findUniqueOrThrow({ where: { id } })).askIds], [["items 1 -", "policies 0 -"], [item]]);
});

t("on a day of leave their message rests, and nobody is told why (DESIGN row 3)", async () => {
  const { id } = await only(MEERA);
  await onLeave(w, "rahul", NOW, async () => { const r = await see(MEERA); assert.deepEqual([r.cards, r.gone, r.unread, await openFor(MEERA, id, NOW)], [[], 0, false, "gone"]); });
  assert.equal((await only(MEERA)).id, id);
});

t("stopped, nothing more waits for room", async () => {
  await w.query(`UPDATE "Setting" SET value = value || '{"behind": {"meera": 3}}' WHERE key = 'agent.ran'`);
  assert.equal((await see(MEERA)).behind, 3);
  await stopAgent(HEMA, NOW);
  assert.equal((await see(MEERA)).behind, 0);
  await startAgent(HEMA, NOW);
  assert.equal((await see(MEERA)).behind, 0);
});

t("another manager: the old one's card goes at once (review focus 1)", async () => {
  await during(`UPDATE "EmploymentChange" SET "managerId" = '${w.e.boss}' WHERE "employeeId" = '${w.e.rahul}' AND field = 'MANAGER'`, `UPDATE "EmploymentChange" SET "managerId" = '${w.e.meera}' WHERE "employeeId" = '${w.e.rahul}' AND field = 'MANAGER'`, async () => assert.deepEqual((await see(MEERA)).cards, []));
});

t("a candidate who has joined is no longer the job owner's to write to (review focus 2)", async () => {
  await afresh(w); await start("expiring"); assert.equal((await see(RAVI)).cards.length, 1);
  await during(`UPDATE "Employee" SET "userId" = '${w.vera.who}' WHERE id = '${w.e.ina}'`, `UPDATE "Employee" SET "userId" = 'ina' WHERE id = '${w.e.ina}'`, async () => assert.deepEqual((await see(RAVI)).cards, []));
});

t("a line that can't be read: nothing of it is shown or opened, and nothing is lost", async () => {
  const { id } = await only(MEERA);
  await during(`ALTER TABLE "PolicyAcceptance" RENAME TO "Elsewhere"`, `ALTER TABLE "Elsewhere" RENAME TO "PolicyAcceptance"`, async () => {
    const r = await see(MEERA); assert.deepEqual([r.cards[0].things.map((x) => x.words), r.unread], [["an item to confirm"], true]);
  });
  assert.equal((await only(MEERA)).things.length, 2);
  await afresh(w); await start("policies");
  const p = await only(MEERA);
  await during(`ALTER TABLE "PolicyAcceptance" RENAME TO "Elsewhere"`, `ALTER TABLE "Elsewhere" RENAME TO "PolicyAcceptance"`, async () => assert.deepEqual([(await see(MEERA)).cards, await openFor(MEERA, p.id, NOW), await state(p.id)], [[], "unread", "WAITING"]));
  assert.ok(id);
});

t("another web address stands in every open card (review focus 5)", async () => {
  await dbStore.set("platform", { baseUrl: "https://hr.example" }); assert.match((await only(MEERA)).text, /https:\/\/hr\.example\/my/); await dbStore.set("platform", { baseUrl: "https://axiom.example" });
});
