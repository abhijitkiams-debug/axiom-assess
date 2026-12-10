import test from "node:test";
import assert from "node:assert/strict";
import { validateStudentRows } from "../../src/lib/students";

const jobRoles = [{ id: "a", name: "SDE", active: true }, { id: "b", name: "Data Analyst", active: true }, { id: "c", name: "Old", active: false }];
const ctx = (hrFields: boolean) => ({ revealEmailOwner: true, college: { id: "c", code: "NIT", departments: [] as string[], batches: [] as string[] }, byCollegeRoll: new Map(), byLoginId: new Map(), emailsInUse: new Map<string, string>(), jobRoles, hrFields });
const row = (n: number, extra: Record<string, string>) => ({ row: n, cells: { name: `Student ${n}`, "roll number": `R${n}`, ...extra } });

test("upload roles and resume link (hiring-drives AC-1.1)", () => {
  const r = validateStudentRows([
    row(2, { roles: "SDE;Data Analyst", "resume link": "https://x.io/cv" }),
    row(3, { roles: "" }),
    row(4, { roles: "SDE2" }),
    row(5, { roles: "Old" }),
    row(6, { "resume link": "javascript:alert(1)" }),
  ], ctx(true));
  assert.deepEqual(r.valid.map((v) => [v.row, v.jobRoleIds, v.resumeUrl]), [[2, ["a", "b"], "https://x.io/cv"], [3, undefined, undefined]]);
  assert.deepEqual(r.rejected.map((x) => x.row), [4, 5, 6]);
  assert.equal(r.rejected[0].reason, "Unknown role 'SDE2'. Roles: Data Analyst, SDE.");
});

test("College Admin upload ignores roles and resume link", () => {
  const r = validateStudentRows([row(2, { roles: "SDE2", "resume link": "javascript:x" })], ctx(false));
  assert.equal(r.rejected.length, 0);
  assert.equal(r.valid[0].jobRoleIds, undefined);
  assert.equal(r.valid[0].resumeUrl, undefined);
});
