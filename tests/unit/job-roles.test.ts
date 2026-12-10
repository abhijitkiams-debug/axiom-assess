import test from "node:test";
import assert from "node:assert/strict";
import { parseRoleCell, parseResumeUrl, roleNameError } from "../../src/lib/job-roles";

const known = [{ id: "a", name: "SDE", active: true }, { id: "b", name: "Data Analyst", active: true }, { id: "c", name: "Old", active: false }];

test("parseRoleCell: split, case-insensitive, de-duplicated, active only (hiring-drives AC-1.1)", () => {
  assert.deepEqual(parseRoleCell("sde; Data analyst", known), { ids: ["a", "b"] });
  assert.deepEqual(parseRoleCell("SDE, SDE,", known), { ids: ["a"] });
  assert.deepEqual(parseRoleCell("  ", known), { ids: [] });
  assert.deepEqual(parseRoleCell("SDE2", known), { error: "Unknown role 'SDE2'. Roles: Data Analyst, SDE." });
  assert.ok("error" in parseRoleCell("Old", known));
});

test("parseResumeUrl: http(s) only, max 500", () => {
  assert.deepEqual(parseResumeUrl(""), { url: null });
  assert.deepEqual(parseResumeUrl(" https://x.io/cv.pdf "), { url: "https://x.io/cv.pdf" });
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "ftp://x", "not a url", "https://" + "a".repeat(500)]) assert.ok("error" in parseResumeUrl(bad), bad);
});

test("roleNameError: 2-60 chars, no ; or ,", () => {
  assert.equal(roleNameError("SDE"), null);
  for (const bad of ["S", "A;B", "A,B", "x".repeat(61)]) assert.ok(roleNameError(bad), bad);
});
