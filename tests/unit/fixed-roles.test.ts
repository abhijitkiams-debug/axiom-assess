// roles-and-users FR-6, D1: Axiom's own roles, what a copy of one starts with, and what a role must be asked for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withNeeds } from "../../src/lib/modules";
import { asksOf, FIXED, fixedRole, madeId } from "../../src/lib/roles/fixed";

test("a copy starts whole: what its modules need is in it already, and only Company Admin can't be copied", () => {
  for (const r of FIXED) if (r.copy) assert.deepEqual(withNeeds(r.copy.levels), { levels: r.copy.levels, added: [] }, r.name);
  assert.deepEqual(FIXED.filter((r) => !r.copy).map((r) => r.key), ["SUPER_ADMIN"]);
  assert.deepEqual(FIXED.filter((r) => r.copy?.ticks.length).map((r) => r.key), ["HR"], "a tick comes only from who has it");
});

test("a role is either one of Axiom's or one made here, never both", () => {
  assert.deepEqual(["made:abc", "HR", "STAFF", "CANDIDATE"].map((r) => [madeId(r), fixedRole(r)?.key]), [["abc", undefined], [null, "HR"], [null, undefined], [null, undefined]]);
});

test("the reach asked for is what the role opens, and nothing else", () => {
  const asked = (...x: Parameters<typeof asksOf>) => Object.entries(asksOf(...x)).filter(([, v]) => v).map(([k]) => k);
  assert.deepEqual(asked("made:x"), []);
  assert.deepEqual(asked("made:x", { QUESTIONS: "MANAGE" }), []);
  assert.deepEqual(asked("made:x", { CAMPUS: "SEE", CANDIDATES: "SEE" }), ["organisations", "openings"]);
  assert.deepEqual(asked("made:x", { FIELD: "SEE" }), ["mandates"]);
  assert.deepEqual(asked("made:x", { EMPLOYEES: "SEE", TIME: "SEE" }), ["employees"]);
  assert.deepEqual([asked("HR"), asked("COLLEGE_ADMIN"), asked("SUPER_ADMIN")], [["employees"], ["organisation"], []]);
});
