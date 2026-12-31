// hr-home task 3: how many days each thing may wait, and who changes it (FR-B2).
import "../helpers/server-only.cjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { homeLimits, LIMITS, setLimits } from "../../src/lib/home/limits";
import { Refused } from "../../src/lib/people/changes";
import { asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

test("the days start as agreed, are changed together, and are logged", { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" }, async () => {
  const d = await peopleDb();
  try {
    await asHome(async () => {
      assert.deepEqual(await homeLimits(), { applicants: 5, rounds: 2, scorecards: 1, exceptions: 2, approvals: 2, documents: 3, holds: 7, leave: 2, fixes: 2, letters: 2, resignations: 1 });
      const next = { ...(await homeLimits()), applicants: 0, holds: 60 };
      await setLimits({ id: "admin" }, next);
      assert.deepEqual(await homeLimits(), next);
      const [row] = await prisma.auditLog.findMany({ where: { entityId: "home.limits" } });
      assert.equal(row.actorId, "admin");
      assert.deepEqual((row.meta as { to: object }).to, next);
      for (const bad of [-1, 61, 1.5, NaN]) await assert.rejects(setLimits({ id: "admin" }, { ...next, leave: bad }), Refused);
      assert.deepEqual(await homeLimits(), next, "a refused change changes nothing");
      assert.deepEqual(Object.keys(LIMITS).sort(), Object.keys(next).sort());
    });
  } finally { await d.close(); }
});
