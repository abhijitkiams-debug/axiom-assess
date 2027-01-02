// apply-page task 9: HR sets what the form asks, for the company and for one job (AC-4, AC-5, FR-5 to FR-7, BR-5).
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { saveForm, type FormInput } from "../../src/lib/candidates/settings";
import { formOf, QUESTION_LABEL } from "../../src/lib/candidates/form";
import { settingsOf } from "../../src/lib/candidates/told";
import { profilePage } from "../../src/lib/candidates/site";
import { saveOpening } from "../../src/lib/openings/openings";
import { saveCompany } from "../../src/lib/company";
import { prisma } from "../../src/lib/db";
import { Refused } from "../../src/lib/people/changes";
import { ACTOR, asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, job = "", other = "";
const actor = { ...ACTOR, today: "2027-01-02" };
type Q = FormInput["questions"][number];
const q = (words: string, x: Partial<Q> = {}): Q => ({ key: null, words, hint: "", kind: "TEXT", choices: [], asks: null, rule: "OPTIONAL", ...x });
const save = (openingId: string | null, x: Partial<FormInput>) => asHome(() => saveForm(actor, openingId, { profiles: true, rules: {}, questions: [], retire: [], ...x }));
const form = (openingId: string | null = null) => asHome(async () => formOf(await settingsOf(openingId), openingId ? { id: openingId, takes: null } : null));
const asks = async (openingId: string | null = null) => (await form(openingId)).questions.map((x) => x.words);
const no = (p: Promise<unknown>, says: RegExp) => assert.rejects(p, (e: Error) => { assert.ok(e instanceof Refused, String(e)); assert.match(e.message, says); return true; });

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  const make = (title: string) => saveOpening(actor, null, { title, roleId: "acc", description: "x", entityId: null, locationId: null, departmentId: null, employmentType: null, places: 1, lastDay: null });
  await asHome(async () => { await saveCompany(ACTOR, { name: "Acme India", slug: "acme" }); job = await make("Accountant"); other = await make("Auditor"); });
});
beforeEach(async () => { if (hasTestDb) await d.query(`DELETE FROM "FormField"`); });
after(async () => { await d?.close(); });

test("fields are switched for everyone, or for one job only", opts, async () => {
  const rule = async (key: string, openingId: string | null = null) => (await form(openingId)).fields.EXPERIENCED.find((f) => f.key === key)?.rule;
  await save(null, { rules: { expectedPay: "OPTIONAL", headline: "REQUIRED", note: "OFF", city: "REQUIRED" } });
  assert.deepEqual([await rule("expectedPay"), await rule("headline"), await rule("note"), await rule("note", job)], ["OPTIONAL", "REQUIRED", undefined, undefined]);
  assert.equal((await asHome(() => settingsOf(null))).length, 3, "what is as it starts isn't kept");
  await save(job, { rules: { note: "REQUIRED", headline: null } });
  assert.deepEqual([await rule("note", job), await rule("note", other), await rule("headline", job)], ["REQUIRED", undefined, "REQUIRED"]);
  await save(job, { rules: { note: null } });
  assert.equal(await rule("note", job), undefined, "as the company again");
  await no(save(null, { rules: { shoeSize: "OPTIONAL" } }), /Reload/);
  await no(save(null, { rules: { headline: null } }), /Reload/);
  await no(save(job, { rules: { wanted: "OFF" } }), /Reload/);
});

test("a question of each kind, in order, for everyone and for one job", opts, async () => {
  const kinds = Object.keys(QUESTION_LABEL) as Q["kind"][];
  await save(null, { questions: kinds.map((kind) => q(`Ask ${kind}`, { kind, choices: kind === "ONE" || kind === "MANY" ? ["Day", "Night"] : ["left over"] })) });
  await save(job, { questions: [q("Only here", { rule: "REQUIRED", asks: "FRESHER", hint: " Say so. " })] });
  assert.deepEqual(await asks(), kinds.map((k) => `Ask ${k}`));
  assert.deepEqual([(await asks(job)).at(-1), (await asks(other)).length], ["Only here", kinds.length]);
  const { questions } = await form(job);
  assert.deepEqual([questions[0].choices, questions.find((x) => x.kind === "ONE")!.choices, questions.at(-1)!.hint, questions.at(-1)!.asks], [[], ["Day", "Night"], "Say so.", "FRESHER"]);
  const [a, b] = questions;
  await save(null, { questions: [b, a].map((x) => ({ ...x, hint: x.hint ?? "", words: `${x.words}!` })) });
  const now = await asks();
  assert.ok(now.indexOf("Ask LONG!") < now.indexOf("Ask TEXT!"), "moved and reworded");
  assert.equal(now.length, kinds.length, "what somebody else added meanwhile stays");
  await save(job, { rules: { [a.key]: "OFF" } });
  assert.ok(!(await asks(job)).includes("Ask TEXT!") && (await asks(other)).includes("Ask TEXT!"), "off for this job only");
});

test("retiring keeps the row and its words, and a job can't touch the company's", opts, async () => {
  await save(null, { questions: [q("Own a bike?", { kind: "YESNO" })] });
  const [x] = (await form()).questions, sent = { ...x, hint: "" };
  await no(save(job, { retire: [x.key] }), /Reload/);
  await no(save(job, { questions: [sent] }), /Reload/);
  await no(save(null, { questions: [{ ...sent, kind: "TEXT" }] }), /Retire it/);
  await save(null, { retire: [x.key] });
  assert.deepEqual(await asks(), []);
  assert.deepEqual((await asHome(() => settingsOf(null))).map((r) => [r.words, !!r.retiredAt]), [["Own a bike?", true]]);
  await no(save(null, { questions: [sent] }), /Reload/);
});

test("what may not be asked is refused with why, and so are mistakes", opts, async () => {
  await no(save(null, { questions: [q("What is your date of birth?")] }), /“What is your date of birth\?”.*doing the job/);
  await no(save(null, { questions: [q("About you", { hint: "Your PAN number" })] }), /Joining/);
  await no(save(null, { questions: [q("Are you", { kind: "ONE", choices: ["Married", "Single"] })] }), /doing the job/);
  await no(save(null, { questions: [q("  ")] }), /words/);
  await no(save(null, { questions: [q("Shift", { kind: "ONE", choices: ["Day", " "] })] }), /two choices/);
  await no(save(null, { questions: [q("Shift", { kind: "ONE", choices: ["Day", "day"] })] }), /twice/);
  await no(save(null, { questions: [q("Same"), q("same")] }), /twice/);
  await no(save(null, { questions: Array.from({ length: 21 }, (_, i) => q(`Q${i}`)) }), /20 questions/);
  await no(save(job, { questions: Array.from({ length: 11 }, (_, i) => q(`Q${i}`)) }), /10 questions/);
  await no(save("nothing", {}), /not found/);
  assert.deepEqual(await asks(), [], "nothing of it was kept");
});

test("profiles without a job are switched off and on, and each save is in the log", opts, async () => {
  await save(null, { profiles: false });
  assert.equal((await profilePage("acme"))!.open, false);
  await save(job, { profiles: true });
  assert.equal((await profilePage("acme"))!.open, false, "not from a job");
  await save(null, { profiles: true });
  assert.equal((await profilePage("acme"))!.open, true);
  assert.ok((await asHome(() => prisma.auditLog.count({ where: { action: "form.update" } }))) >= 3);
});
