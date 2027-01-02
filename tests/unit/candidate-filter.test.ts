import test from "node:test";
import assert from "node:assert/strict";
import { sightOf } from "../../src/lib/sight";
import { candidateWhere } from "../../src/lib/students";

const MINE = sightOf({ id: "x", role: "COLLEGE_ADMIN", collegeId: "mine" });
const onlyMine = (w: ReturnType<typeof candidateWhere>) => assert.deepEqual([w.AND, "collegeId" in w], [[{ collegeId: { in: ["mine"] } }], false]);

test("candidateWhere: a college admin's scope beats the college param (AC-3)", () => {
  onlyMine(candidateWhere(MINE, { college: "other" }));
});

test("candidateWhere: admins without scope filter by the chosen college, dept and batch", () => {
  const w = candidateWhere(undefined, { college: "c1", dept: "CSE", batch: "2027" });
  assert.deepEqual([w.role, w.collegeId, w.department, w.batch], ["CANDIDATE", "c1", "CSE", "2027"]);
});

test("a role without Openings finds students only, whatever its reach (experienced-candidates AC-5)", () => {
  const where = (levels: object) => candidateWhere(sightOf({ id: "x", role: "STAFF", collegeId: null, staff: { levels, organisations: null, openings: null } as never }), {});
  assert.deepEqual(where({ CANDIDATES: "SEE" }).collegeId, { not: null });
  assert.equal("collegeId" in where({ CANDIDATES: "SEE", OPENINGS: "SEE" }), false);
});

test("candidateWhere: blank search adds no OR; a search matches name, email, roll and login ID", () => {
  assert.equal("OR" in candidateWhere(undefined, { q: "  " }), false);
  assert.equal(candidateWhere(undefined, { q: "nitw" }).OR?.length, 4);
});

test("candidates role filter; college scope still wins (hiring-drives AC-1.2)", () => {
  const w = candidateWhere(MINE, { college: "other", jobRole: "r1" });
  onlyMine(w);
  assert.deepEqual((w as { jobRoles?: unknown }).jobRoles, { some: { roleId: "r1" } });
});
