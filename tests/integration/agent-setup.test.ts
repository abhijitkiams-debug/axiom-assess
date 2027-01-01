// agent-chases task 4: the two people, the switches, and the words candidates agree to (FR-E1, FR-E3, D7, D8, DESIGN rows 5 and 7, section 9).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { agentSetup, agreeWords, answeredBy, answerers, candidateWords, kindsOn, mayAgent, nameAnswerers, startAgent, stopAgent, switchKind } from "../../src/lib/agent/setup";
import { MAY_WRITE } from "../../src/lib/agent/words";
import { prisma } from "../../src/lib/db";
import { switchField } from "../../src/lib/field/lists";
import { papersOf, sayYes } from "../../src/lib/field/papers";
import { consentFor, consentGiven } from "../../src/lib/openings/apply";
import type { SessionUser } from "../../src/lib/session";
import { dbStore } from "../../src/lib/settings";
import { agentWorld, NOW, type World } from "../helpers/agent";
import { chosen, WORDS } from "../helpers/papers";
import { ACTOR, asHome, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
let w: World;
before(async () => {
  if (!hasTestDb) return;
  w = await agentWorld();
  await w.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('hari', 'Hari', 'HR', 'x')`);
});
after(async () => { await w?.close(); });

const u = (id: string, role: SessionUser["role"]) => ({ id, role }) as SessionUser;
const ADMIN = u("admin", "SUPER_ADMIN"), HEMA = u("hema", "HR"), HARI = u("hari", "HR"), MEERA = u("meera", "EMPLOYEE");
const logged = async (action: string) => (await prisma.auditLog.findMany({ where: { action }, orderBy: { createdAt: "asc" } })).map((l) => [l.actorId, l.meta]);

t("it is off to begin with, and nobody but Company Admin gets to its page", async () => {
  assert.deepEqual(await agentSetup(), { on: false, since: null, kinds: [], accountable: null, standIn: null, words: null });
  assert.deepEqual([await mayAgent(ADMIN), await mayAgent(HEMA), await mayAgent(MEERA)], ["sees", "no", "no"]);
});

t("only someone who manages everyone's records can be named, and it takes two", async () => {
  assert.deepEqual((await answerers()).map((a) => a.id).sort(), ["admin", "hema"]);
  for (const [a, b] of [["hema", "hari"], ["meera", "admin"], ["hema", "nobody"], ["hema", ""]]) await refused(nameAnswerers(ACTOR, a, b), /manages everyone’s records/);
  await refused(nameAnswerers(ACTOR, "hema", "hema"), /two different people/);
  await nameAnswerers(ACTOR, "hema", "admin");
  assert.deepEqual([await mayAgent(ADMIN), await mayAgent(HEMA), await mayAgent(HARI)], ["sends", "sends", "no"]);
  assert.deepEqual(await logged("agent.people"), [["admin", { accountable: "hema", standIn: "admin" }]]);
});

t("being named gives no access: whoever loses theirs loses the page, and the stand-in answers", async () => {
  assert.equal(await answeredBy(NOW), "hema");
  await w.query(`UPDATE "EmployeeAccess" SET everyone = false WHERE "userId" = 'hema'`);
  assert.deepEqual([await mayAgent(HEMA), await answeredBy(NOW)], ["no", "admin"]);
  await w.query(`UPDATE "User" SET active = false WHERE id = 'admin'`);
  assert.equal(await answeredBy(NOW), null, "neither can");
  await w.query(`UPDATE "User" SET active = true WHERE id = 'admin'`);
  await w.query(`UPDATE "EmployeeAccess" SET everyone = true WHERE "userId" = 'hema'`);
  // Her own record: on leave today, then gone.
  await w.query(`UPDATE "Employee" SET "userId" = NULL WHERE id = '${w.e.ina}'`);
  await w.query(`UPDATE "Employee" SET "userId" = 'hema' WHERE id = '${w.e.ina}'`);
  await w.query(`INSERT INTO "LeaveType"(id, name, paid, private) VALUES ('sick', 'Sick', true, true)`);
  await w.query(`INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "fromDay", "toDay", state, "createdById", "answeredById", "answeredAt") VALUES ('lv', '${w.e.ina}', 'sick', '${NOW}', '${NOW}', 'APPROVED', 'hema', 'admin', now())`);
  for (const p of [1, 2]) await w.query(`INSERT INTO "LeaveDay"(id, "requestId", "employeeId", "typeId", day, part) VALUES ('ld${p}', 'lv', '${w.e.ina}', 'sick', '${NOW}', ${p})`);
  assert.deepEqual([await answeredBy(NOW), await answeredBy("2026-12-30")], ["admin", "hema"]);
  await w.query(`DELETE FROM "LeaveRequest"`);
  await w.query(`UPDATE "Employee" SET "userId" = 'ina' WHERE id = '${w.e.ina}'`);
});

t("it can't be switched on without two people, a company name and a web address others can open", async () => {
  await w.query(`UPDATE "Company" SET name = 'Our company', slug = 'home' WHERE id = 'home'`);
  await refused(startAgent(HEMA, NOW), /company’s name/);
  await w.query(`UPDATE "Company" SET name = 'Acme India', slug = 'acme' WHERE id = 'home'`);
  for (const url of [null, "http://localhost:3100", "http://127.0.0.1:3100"]) {
    if (url) await dbStore.set("platform", { baseUrl: url });
    await refused(startAgent(HEMA, NOW), /platform URL/);
  }
  await dbStore.set("platform", { baseUrl: "https://axiom.example" });
  for (const x of [MEERA, HARI]) await refused(startAgent(x, NOW), /not found/);
  await prisma.setting.update({ where: { companyId_key: { companyId: "home", key: "agent" } }, data: { value: {} } });
  await refused(startAgent(ADMIN, NOW), /Name who answers/);
  await nameAnswerers(ACTOR, "hema", "admin");
  await startAgent(HEMA, NOW);
  await startAgent(ADMIN, "2026-12-30"); // pressed twice
  const s = await agentSetup();
  assert.deepEqual([s.on, s.since], [true, NOW]);
});

t("each kind by itself: candidates' wait for the lawyer's yes, field hiring's for field hiring", async () => {
  for (const x of [MEERA, HARI]) await refused(switchKind(x, "policies", true, NOW), /not found/);
  await refused(switchKind(HEMA, "pay" as never, true, NOW), /not found/);
  await switchKind(HEMA, "policies", true, NOW); await switchKind(HEMA, "policies", true, NOW); await switchKind(HEMA, "mandates", true, NOW);
  for (const k of ["documents", "unanswered", "verifications", "expiring"] as const) await refused(switchKind(HEMA, k, true, NOW), /lawyer/);
  assert.deepEqual(await kindsOn(), ["policies", "mandates"]);
  await agreeWords(ACTOR, true, NOW);
  await switchKind(HEMA, "documents", true, NOW); await switchKind(HEMA, "expiring", true, NOW);
  assert.deepEqual(await kindsOn(), ["policies", "documents", "mandates", "expiring"]);
  // Field hiring goes off, or the lawyer's yes is taken back: those kinds rest, and the others go on.
  await w.query(`UPDATE "Setting" SET value = 'false' WHERE key = 'field.on'`);
  assert.deepEqual(await kindsOn(), ["policies", "documents"]);
  await refused(switchKind(HEMA, "stages", true, NOW), /field hiring/);
  await switchField(ACTOR, true);
  await agreeWords(ACTOR, false, NOW);
  assert.deepEqual(await kindsOn(), ["policies", "mandates"]);
  await switchKind(ADMIN, "mandates", false, NOW);
  assert.deepEqual(await kindsOn(), ["policies"]);
});

t("switching a kind off ends what was asked about it, and nothing else; Stop ends everything", async () => {
  await switchKind(HEMA, "items", true, NOW);
  await prisma.agentAsk.createMany({ data: ["policies", "items"].map((kind) => ({ id: kind, kind, ref: kind, userId: "rahul", times: 1, since: new Date(NOW) })) });
  await prisma.agentMessage.create({ data: { id: "m", toId: "rahul", senderId: "meera", firstSenderId: "meera", askIds: ["policies", "items"], writtenOn: new Date(NOW), since: new Date(NOW) } });
  const ends = async () => (await prisma.agentAsk.findMany({ orderBy: { id: "asc" } })).map((a) => `${a.id} ${a.end}`);
  await switchKind(HEMA, "items", false, NOW);
  assert.deepEqual(await ends(), ["items OFF", "policies null"]);
  assert.equal((await prisma.agentMessage.findUniqueOrThrow({ where: { id: "m" } })).state, "WAITING");
  await refused(stopAgent(MEERA, NOW), /not found/);
  await stopAgent(ADMIN, NOW);
  const m = await prisma.agentMessage.findUniqueOrThrow({ where: { id: "m" } });
  assert.deepEqual([await ends(), m.state, m.byId, (await agentSetup()).on], [["items OFF", "policies OFF"], "STOPPED", "admin", false]);
  assert.deepEqual(await kindsOn(), [], "nothing is chased while it is off");
  await startAgent(HEMA, "2026-12-30");
  assert.deepEqual([await kindsOn(), (await agentSetup()).since], [["policies"], "2026-12-30"]);
  assert.deepEqual((await logged("agent.switch")).map(([who, m]) => [who, (m as { on: boolean }).on]), [["hema", true], ["admin", false], ["hema", true]]);
});

t("the words stand where people agree, from the lawyer's yes on and not before (AC-13)", async () => {
  const before = consentFor("Acme India", false);
  assert.ok(!before.includes("WhatsApp"));
  assert.equal(consentFor("Acme India", true), `${before} Acme India ${MAY_WRITE}`);
  const { me, app } = await chosen();
  assert.equal((await papersOf(me, app))!.words, WORDS);
  // A form opened before the yes still says the old words, and only those are kept.
  assert.deepEqual([await consentGiven("Acme India", "yes"), await consentGiven("Acme India", "write")], [before, before]);
  await agreeWords(ACTOR, true, NOW);
  assert.deepEqual([await consentGiven("Acme India", "yes"), await consentGiven("Acme India", "write")], [before, consentFor("Acme India", true)]);
  const asked = (await papersOf(me, app))!.words;
  assert.equal(asked, `${WORDS}\n\n${candidateWords("Acme India")}`);
  await refused(sayYes(me, app, WORDS), /words have changed/);
  await sayYes(me, app, asked);
  assert.equal((await prisma.fieldIdentity.findUniqueOrThrow({ where: { applicationId: app } })).consentText, asked);
});
