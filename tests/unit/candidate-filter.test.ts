import test from "node:test";
import assert from "node:assert/strict";
import { candidateWhere } from "../../src/lib/students";

test("candidateWhere: a college admin's scope beats the college param (AC-3)", () => {
  assert.equal(candidateWhere("mine", { college: "other" }).collegeId, "mine");
});

test("candidateWhere: admins without scope filter by the chosen college, dept and batch", () => {
  const w = candidateWhere(undefined, { college: "c1", dept: "CSE", batch: "2027" });
  assert.deepEqual([w.role, w.collegeId, w.department, w.batch], ["CANDIDATE", "c1", "CSE", "2027"]);
});

test("candidateWhere: blank search adds no OR; a search matches name, email, roll and login ID", () => {
  assert.equal("OR" in candidateWhere(undefined, { q: "  " }), false);
  assert.equal(candidateWhere(undefined, { q: "nitw" }).OR?.length, 4);
});
