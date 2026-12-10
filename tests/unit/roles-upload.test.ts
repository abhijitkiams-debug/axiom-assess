import { test } from "node:test";
import assert from "node:assert/strict";
import { collegeRollKey, isRolesOnlySheet, validateRoleRows, type ExistingStudent } from "../../src/lib/students";

const college = "c1";
const roles = [
  { id: "r-sde", name: "SDE", active: true },
  { id: "r-da", name: "Data Analyst", active: true },
];
const stu = (id: string, roll: string): ExistingStudent => ({ id, role: "CANDIDATE", collegeId: college, rollNumber: roll, loginId: `X-${roll}` });
const byCollegeRoll = new Map([stu("u1", "CSE101"), stu("u2", "CSE102")].map((s) => [collegeRollKey(college, s.rollNumber), s]));
const run = (rows: Record<string, string>[]) =>
  validateRoleRows(rows.map((cells, i) => ({ row: i + 2, cells })), { collegeId: college, byCollegeRoll, jobRoles: roles });

test("roles-only sheet: roll number + roles, no name", () => {
  assert.equal(isRolesOnlySheet(["roll number", "roles"]), true);
  assert.equal(isRolesOnlySheet(["name", "roll number", "roles"]), false);
  assert.equal(isRolesOnlySheet(["roll number"]), false);
});

test("matches existing students by roll and sets exactly the file's roles", () => {
  const r = run([{ "roll number": "cse 101", roles: "SDE; data analyst" }]);
  assert.deepEqual(r.valid, [{ row: 2, userId: "u1", roleIds: ["r-sde", "r-da"] }]);
  assert.deepEqual(r.rejected, []);
});

test("unknown roll is skipped, never created", () => {
  const r = run([{ "roll number": "CSE999", roles: "SDE" }]);
  assert.deepEqual(r.valid, []);
  assert.deepEqual(r.rejected, [{ row: 2, reason: "No student with this roll number." }]);
});

test("blank roles cell leaves the student alone", () => {
  const r = run([{ "roll number": "CSE101", roles: "  " }]);
  assert.deepEqual(r.valid, []);
  assert.deepEqual(r.rejected, []);
  assert.equal(r.unchanged, 1);
});

test("unknown role rejects the row", () => {
  const r = run([{ "roll number": "CSE101", roles: "Pilot" }]);
  assert.equal(r.valid.length, 0);
  assert.match(r.rejected[0].reason, /Unknown role 'Pilot'/);
});

test("duplicate roll: later row wins, earlier reported once", () => {
  const r = run([{ "roll number": "CSE101", roles: "SDE" }, { "roll number": "CSE101", roles: "Data Analyst" }]);
  assert.deepEqual(r.valid, [{ row: 3, userId: "u1", roleIds: ["r-da"] }]);
  assert.deepEqual(r.rejected, [{ row: 2, reason: "Roll number CSE101 appears again later in this file; the later row was used." }]);
});
