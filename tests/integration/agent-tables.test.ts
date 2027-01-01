// agent-chases task 1 (AC-9, BR-7): what the database itself refuses about the agent's records, and the way back to release 26.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { appUrl, EMPTY_AGENT, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9o_agent/undo.sql", "--url", d.url], d.url);
const ask = (id: string, x: { ref?: string; user?: string | null; why?: string; ended?: boolean } = {}) =>
  `INSERT INTO "AgentAsk"(id, kind, ref, "userId", why, since, "endedOn", "end") VALUES ('${id}', 'items', '${x.ref ?? "r"}', ${x.user === null ? "NULL" : `'${x.user ?? "home-viewer"}'`}, ${x.why ? `'${x.why}'` : "NULL"}, '2027-01-04', ${x.ended ? "'2027-01-05', 'DONE'" : "NULL, NULL"})`;
const message = (id: string, x: { to?: string; from?: string; state?: string } = {}) =>
  `INSERT INTO "AgentMessage"(id, "toId", "senderId", "firstSenderId", "askIds", "writtenOn", since, state) VALUES ('${id}', '${x.to ?? "home-viewer"}', '${x.from ?? "home-admin"}', '${x.from ?? "home-admin"}', '{a}', '2027-01-04', '2027-01-04', '${x.state ?? "WAITING"}')`;

test("one open ask for a thing and a person, also where nobody can be asked", opts, async () => {
  await d.query(ask("a"));
  await no(ask("b"), /already exists/);
  await d.query(ask("b", { user: "home-hr" }));
  await d.query(ask("c", { ended: true }));
  await d.query(ask("n", { user: null, why: "NO_SIGNIN" }));
  await no(ask("n2", { user: null, why: "NO_SIGNIN" }), /already exists/);
  await no(ask("x", { ref: "r2", user: null }), /AgentAsk_userId_check/);
  await no(ask("x", { ref: "r2", why: "BORED" }), /AgentAsk_why_check/);
  await no(`UPDATE "AgentAsk" SET "endedOn" = '2027-01-05' WHERE id = 'a'`, /AgentAsk_end_check/);
});

test("one open message from a sender to a person; what was handled is out of the way", opts, async () => {
  await d.query(message("m1"));
  await no(message("m2"), /already exists/);
  await d.query(message("m2", { from: "home-employee" }));
  await d.query(message("m3", { state: "SENT" }));
  await no(message("m4", { state: "LOST" }), /AgentMessage_state_check/);
});

test("a number is digits, and only with the words the person agreed to", opts, async () => {
  const reminder = (number: string, text: string) => `INSERT INTO "WorkReminder"("userId", number, "consentText", "consentAt") VALUES ('home-admin', ${number}, ${text}, now())`;
  await no(reminder("'+91 98'", "'yes'"), /WorkReminder_number_check/);
  await no(reminder("'919876543210'", "NULL"), /WorkReminder_number_check/);
  await d.query(reminder("'919876543210'", "'yes'"));
});

test("each stays inside its company", opts, async () => {
  const app = new PrismaClient({ datasourceUrl: await appUrl(d, "home") });
  try {
    await assert.rejects(app.$executeRawUnsafe(ask("z", { user: "other-viewer" })), /not found in this company/);
    await assert.rejects(app.$executeRawUnsafe(message("z", { to: "other-viewer" })), /not found in this company/);
    await assert.rejects(app.$executeRawUnsafe(message("z", { from: "other-hr" })), /not found in this company/);
    await assert.rejects(app.$executeRawUnsafe(`INSERT INTO "WorkReminder"("userId", off) VALUES ('other-admin', true)`), /not found in this company/);
    const theirs = { where: { companyId: "other" } };
    assert.deepEqual(await Promise.all([app.agentAsk.count(theirs), app.agentMessage.count(theirs), app.workReminder.count(theirs)]), [0, 0, 0]);
  } finally { await app.$disconnect(); }
});

test("everything about a person goes with their account", opts, async () => {
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('gone', 'Gone', 'EMPLOYEE', 'x')`);
  for (const sql of [ask("g", { user: "gone" }), message("g", { to: "gone" }), `INSERT INTO "WorkReminder"("userId", off) VALUES ('gone', true)`, `DELETE FROM "User" WHERE id = 'gone'`]) await d.query(sql);
  assert.deepEqual(await d.query(`SELECT id FROM "AgentAsk" WHERE id = 'g' UNION ALL SELECT id FROM "AgentMessage" WHERE id = 'g' UNION ALL SELECT "userId" FROM "WorkReminder" WHERE "userId" = 'gone'`), []);
});

test("the undo is refused while there is something to lose, and can be run again", opts, async () => {
  assert.match(undo().out, /the agent's records or work numbers exist/);
  await d.query(EMPTY_AGENT);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
