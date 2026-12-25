import test from "node:test";
import assert from "node:assert/strict";
import type { Role } from "../../src/lib/session";
import { isId, isSuperAdmin, canManageUser, staffChangeAllowed, isHiringAdmin, isTeamRole, CONSOLE_ROLES, SUPER_ONLY_PAGES, matchesAssignment, candidateView, type CandidateFacts } from "../../src/lib/access";

test("isId: only non-empty bounded strings", () => {
  assert.equal(isId("abc123"), true);
  assert.equal(isId("x".repeat(64)), true);
  for (const bad of ["", "x".repeat(65), 123, null, undefined, {}, { not: "" }, ["a"], true]) assert.equal(isId(bad), false);
});

test("isTeamRole: INTERVIEWER and VIEWER only", () => {
  for (const role of ["SUPER_ADMIN", "HR", "COLLEGE_ADMIN", "CANDIDATE", "INTERVIEWER", "VIEWER"] as const) {
    assert.equal(isTeamRole({ role }), role === "INTERVIEWER" || role === "VIEWER");
  }
});

test("CONSOLE_ROLES does not include CANDIDATE or EMPLOYEE", () => {
  assert.equal((CONSOLE_ROLES as readonly string[]).includes("EMPLOYEE"), false);
  assert.equal((CONSOLE_ROLES as readonly string[]).includes("CANDIDATE"), false);
});

test("SUPER_ONLY_PAGES is exactly settings, admins, pilots (HR may open colleges)", () => {
  assert.deepEqual([...SUPER_ONLY_PAGES], ["/console/settings", "/console/admins", "/console/pilots"]);
  assert.equal((SUPER_ONLY_PAGES as readonly string[]).includes("/console/colleges"), false);
});

const facts = (over: Partial<CandidateFacts> = {}): CandidateFacts => ({
  candidateId: "cand1",
  collegeId: "C",
  department: "ECE",
  batch: "2026",
  teamAssessments: [],
  ...over,
});

test("isHiringAdmin: SUPER_ADMIN and HR only", () => {
  assert.equal(isHiringAdmin({ role: "SUPER_ADMIN" }), true);
  assert.equal(isHiringAdmin({ role: "HR" }), true);
  for (const role of ["COLLEGE_ADMIN", "CANDIDATE", "INTERVIEWER", "VIEWER"] as const) {
    assert.equal(isHiringAdmin({ role }), false);
  }
});

test("matchesAssignment: empty department/batch match anything", () => {
  const c = { collegeId: "C", department: "CSE", batch: "2026" };
  assert.equal(matchesAssignment(c, { collegeId: "C", department: "", batch: "" }), true);
  assert.equal(matchesAssignment(c, { collegeId: "C", department: "CSE", batch: "2026" }), true);
});
test("matchesAssignment: branch and batch compare trimmed and without case", () => {
  const c = { collegeId: "C", department: "cse", batch: " b2026" };
  assert.equal(matchesAssignment(c, { collegeId: "C", department: "CSE", batch: "B2026" }), true);
  assert.equal(matchesAssignment({ collegeId: "C", department: null, batch: null }, { collegeId: "C", department: "CSE", batch: "" }), false);
});
test("matchesAssignment: mismatches", () => {
  const c = { collegeId: "C", department: "CSE", batch: "2026" };
  assert.equal(matchesAssignment(c, { collegeId: "C", department: "ECE", batch: "" }), false);
  assert.equal(matchesAssignment(c, { collegeId: "C", department: "", batch: "2025" }), false);
  assert.equal(matchesAssignment(c, { collegeId: "D", department: "", batch: "" }), false);
  assert.equal(matchesAssignment({ ...c, collegeId: null }, { collegeId: "C", department: "", batch: "" }), false);
});

test("candidateView: hiring admin sees full", () => {
  assert.equal(candidateView({ id: "u", role: "HR", collegeId: null }, facts()), "full");
  assert.equal(candidateView({ id: "u", role: "SUPER_ADMIN", collegeId: null }, facts()), "full");
});
test("candidateView: owner sees self, another candidate sees nothing", () => {
  assert.equal(candidateView({ id: "cand1", role: "CANDIDATE", collegeId: "C" }, facts()), "self");
  assert.equal(candidateView({ id: "cand2", role: "CANDIDATE", collegeId: "C" }, facts()), null);
});
test("candidateView: college admin sees fields of own college only", () => {
  assert.equal(candidateView({ id: "u", role: "COLLEGE_ADMIN", collegeId: "C" }, facts()), "fields");
  assert.equal(candidateView({ id: "u", role: "COLLEGE_ADMIN", collegeId: "D" }, facts()), null);
});
test("candidateView denies other department", () => {
  const f = facts({ teamAssessments: [{ assignments: [{ collegeId: "C", department: "CSE", batch: "" }], hasAttempt: false }] });
  assert.equal(candidateView({ id: "u", role: "INTERVIEWER", collegeId: null }, f), null);
});
test("candidateView allows candidate in matching assignment", () => {
  const f = facts({ teamAssessments: [{ assignments: [{ collegeId: "C", department: "ECE", batch: "" }], hasAttempt: false }] });
  assert.equal(candidateView({ id: "u", role: "VIEWER", collegeId: null }, f), "full");
});
test("candidateView allows candidate with attempt", () => {
  const f = facts({ teamAssessments: [{ assignments: [], hasAttempt: true }] });
  assert.equal(candidateView({ id: "u", role: "INTERVIEWER", collegeId: null }, f), "full");
});
test("team membership ignored for non-team roles", () => {
  const f = facts({ teamAssessments: [{ assignments: [{ collegeId: "C", department: "", batch: "" }], hasAttempt: true }] });
  assert.equal(candidateView({ id: "u", role: "COLLEGE_ADMIN", collegeId: "D" }, f), null);
});

test("isSuperAdmin: SUPER_ADMIN only", () => {
  for (const role of ["SUPER_ADMIN", "HR", "COLLEGE_ADMIN", "CANDIDATE", "INTERVIEWER", "VIEWER"] as const) {
    assert.equal(isSuperAdmin({ role }), role === "SUPER_ADMIN");
  }
});

test("canManageUser: Super Admin manages anyone; others only candidates, and never one who signs in as an employee", () => {
  const account = (role: Role, employee: object | null = null) => ({ role, employee });
  assert.equal(canManageUser({ role: "SUPER_ADMIN" }, account("HR")), true);
  assert.equal(canManageUser({ role: "SUPER_ADMIN" }, account("CANDIDATE", {})), true);
  for (const role of ["SUPER_ADMIN", "HR", "INTERVIEWER", "COLLEGE_ADMIN", "EMPLOYEE"] as const) assert.equal(canManageUser({ role: "HR" }, account(role)), false);
  for (const role of ["HR", "COLLEGE_ADMIN"] as const) {
    assert.equal(canManageUser({ role }, account("CANDIDATE")), true);
    assert.equal(canManageUser({ role }, account("CANDIDATE", {})), false, "a password reset would open the company's records to them");
  }
});

const me = { id: "a" };
const tgt = (over: Partial<{ id: string; role: Role; active: boolean }> = {}) => ({ id: "b", role: "HR" as Role, active: true, ...over });

test("staffChangeAllowed: self role change and self deactivate refused", () => {
  assert.ok(staffChangeAllowed(me, tgt({ id: "a", role: "SUPER_ADMIN" }), { role: "HR" }, 2));
  assert.ok(staffChangeAllowed(me, tgt({ id: "a", role: "SUPER_ADMIN" }), { active: false }, 2));
});

test("staffChangeAllowed: last active Super Admin protected", () => {
  assert.ok(staffChangeAllowed(me, tgt({ role: "SUPER_ADMIN" }), { role: "HR" }, 1));
  assert.ok(staffChangeAllowed(me, tgt({ role: "SUPER_ADMIN" }), { active: false }, 1));
  assert.equal(staffChangeAllowed(me, tgt({ role: "SUPER_ADMIN" }), { role: "HR" }, 2), null);
  assert.equal(staffChangeAllowed(me, tgt({ role: "SUPER_ADMIN" }), { active: false }, 2), null);
});

test("staffChangeAllowed: CANDIDATE never involved; plain changes allowed", () => {
  assert.ok(staffChangeAllowed(me, tgt(), { role: "CANDIDATE" }, 2));
  assert.ok(staffChangeAllowed(me, tgt({ role: "CANDIDATE" }), { active: false }, 2));
  assert.equal(staffChangeAllowed(me, tgt(), { role: "VIEWER" }, 1), null);
  assert.equal(staffChangeAllowed(me, tgt({ active: false }), { active: true }, 1), null);
});
