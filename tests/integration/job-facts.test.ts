// apply-page task 6: what HR says about a job (AC-9, FR-14).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { jobFor } from "../../src/lib/openings/apply";
import { saveOpening, setOpeningState, type JobFacts } from "../../src/lib/openings/openings";
import { saveCompany } from "../../src/lib/company";
import { prisma } from "../../src/lib/db";
import { ACTOR, asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, id = "";
const NONE: JobFacts = { takes: null, yearsFrom: null, yearsTo: null, workMode: null, skills: [], education: null, payShown: null };
const save = (facts?: JobFacts) => asHome(() => saveOpening(ACTOR, id || null, { title: "Accountant", roleId: "acc", description: "Books.", entityId: "acme", locationId: "pune", departmentId: "sales", employmentType: "PERMANENT", places: 2, lastDay: null, facts }));
const shown = async () => { const { takes, yearsFrom, yearsTo, workMode, skills, education, pay } = (await jobFor("acme", id))!.job; return { takes, yearsFrom, yearsTo, workMode, skills, education, pay }; };

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  await asHome(() => saveCompany(ACTOR, { name: "Acme India", slug: "acme" }));
  id = await save();
  await asHome(() => setOpeningState(ACTOR, id, "OPEN"));
});
after(async () => { await d?.close(); });

test("a job without facts says none, and with them says all", opts, async () => {
  assert.deepEqual(await shown(), { takes: null, yearsFrom: null, yearsTo: null, workMode: null, skills: [], education: null, pay: null });
  await save({ takes: "EXPERIENCED", yearsFrom: 3, yearsTo: 6, workMode: "HYBRID", skills: [" GST ", "gst", "", "Tally"], education: " Any graduate ", payShown: "₹4 to 6 lakh a year" });
  const full = { takes: "Experienced", yearsFrom: 3, yearsTo: 6, workMode: "Hybrid", skills: ["GST", "Tally"], education: "Any graduate", pay: "₹4 to 6 lakh a year" };
  assert.deepEqual(await shown(), full);
  await save();
  assert.deepEqual(await shown(), full, "a save that says nothing of them leaves them");
  await save(NONE);
  assert.equal((await shown()).pay, null);
});

test("what can't be is refused, and nothing is saved", opts, async () => {
  const before = await asHome(() => prisma.opening.findUniqueOrThrow({ where: { id } }));
  const wrong: Partial<JobFacts>[] = [{ takes: "ANY" }, { workMode: "MOON" }, { yearsFrom: -1 }, { yearsFrom: 1.5 }, { yearsTo: 61 }, { yearsFrom: NaN }, { yearsFrom: 6, yearsTo: 3 }, { takes: "FRESHER", yearsFrom: 2 }, { skills: Array.from({ length: 21 }, (_, i) => `s${i}`) }, { skills: ["x".repeat(61)] }, { education: "x".repeat(121) }, { payShown: "x".repeat(121) }];
  for (const x of wrong) await assert.rejects(save({ ...NONE, ...x }), { name: "Refused" }, JSON.stringify(x).slice(0, 60));
  assert.deepEqual(await asHome(() => prisma.opening.findUniqueOrThrow({ where: { id } })), before);
});
