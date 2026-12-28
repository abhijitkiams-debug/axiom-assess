// Regression for specs/bugs/ilike-wildcard-match: `_` and `%` in a login ID, email, branch or batch matched other people's.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { prisma } from "../../src/lib/db";
import { assessmentsForCandidate } from "../../src/lib/engine/attempt";
import { candidateWhere, sameText } from "../../src/lib/groups";
import { notStartedWhere } from "../../src/lib/notify-server";
import { asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('col', 'Test College', 'TST')`);
  // The lookalikes come first, so a pattern would find them first.
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "loginId", "collegeId", department, batch) VALUES
    ('dash', 'Asha Rao', 'CANDIDATE', 'x', 'ashaxrao@example.test', 'TST-1', 'col', 'CSE-AI', '2026-A'),
    ('under', 'Asha Rao', 'CANDIDATE', 'x', 'asha_rao@example.test', 'TST_1', 'col', 'CSE_AI', '2026_A')`);
  for (const [id, dept, batch] of [["tdash", "CSE-AI", ""], ["tunder", "CSE_AI", ""], ["bdash", "", "2026-A"], ["bunder", "", "2026_A"]]) {
    await d.query(`INSERT INTO "Assessment"(id, title, "createdById", "durationMinutes", "questionCount", "categoryMix", "difficultyMix", proctoring, "startsAt", "endsAt", published, "updatedAt")
      VALUES ('${id}', '${id}', 'admin', 30, 1, '{}', '{}', '{}', now(), now() + interval '1 day', true, now())`);
    await d.query(`INSERT INTO "AssessmentAssignment"(id, "assessmentId", "collegeId", department, batch) VALUES ('${id}', '${id}', 'col', '${dept}', '${batch}')`);
  }
});
after(async () => { await d?.close(); });

const people = (where: object) => asHome(async () => (await prisma.user.findMany({ where: { role: "CANDIDATE", ...where }, select: { id: true } })).map((u) => u.id).sort());

test("a login ID or email finds only its own person, whatever the capitals", opts, async () => {
  assert.deepEqual(await people({ email: sameText("Asha_Rao@example.test") }), ["under"]);
  assert.deepEqual(await people({ loginId: sameText("tst_1") }), ["under"]);
  assert.deepEqual(await people({ email: sameText("%") }), []);
  assert.deepEqual(await people({ email: sameText("asha\\") }), [], "a trailing backslash finds nobody instead of failing");
});

test("a branch or batch in the filters is only itself", opts, async () => {
  assert.deepEqual(await people(candidateWhere({ department: "cse_ai" })), ["under"]);
  assert.deepEqual(await people(candidateWhere({ batch: "2026_a" })), ["under"]);
  assert.deepEqual(await people(candidateWhere({ department: "%" })), []);
});

test("a student sees only the tests set for their own branch and batch", opts, async () => {
  const seen = (id: string) => asHome(async () => (await assessmentsForCandidate(id)).map((a) => a.id).sort());
  assert.deepEqual(await seen("under"), ["bunder", "tunder"]);
  assert.deepEqual(await seen("dash"), ["bdash", "tdash"]);
});

test("the reminder goes only to the test's own branch and batch", opts, async () => {
  const waiting = async (id: string) => people(await asHome(() => notStartedWhere(id)));
  assert.deepEqual(await waiting("tunder"), ["under"]);
  assert.deepEqual(await waiting("bunder"), ["under"]);
});

test("no lookup in src compares without case and unescaped", () => {
  const loose = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).flatMap((f) =>
    readFileSync(`src/${f}`, "utf8").split("\n").flatMap((line, i) =>
      [...line.matchAll(/equals: ((?:(?!mode:).)*), mode: "insensitive"/g)].filter((m) => !m[1].includes('.replace(/[\\\\%_]/g, "\\\\$&")')).map(() => `${f}:${i + 1}`)));
  assert.deepEqual(loose, []);
});
