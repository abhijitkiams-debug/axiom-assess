import test from "node:test";
import assert from "node:assert/strict";
import { exportHeader } from "../../src/lib/export-columns";

test("export header is pinned (no comment column, same order as before)", () => {
  assert.deepEqual(exportHeader([]), [
    "Rank", "Name", "Login ID", "Email", "Roll number", "Organisation", "Branch", "Batch", "Correct", "Total", "Accuracy %", "IQ", "Norm percentile", "Cohort percentile",
    "Integrity", "Violations", "Status", "Started", "Submitted", "Certificate",
    "Numerical Series %", "Quantitative Reasoning %", "Logical Deduction %", "Abstract Matrices %", "Verbal Reasoning %", "Coding & Decoding %", "Spatial Reasoning %", "Pattern Recognition %",
  ]);
});

test("export header says Branch, not Department", () => {
  const h = exportHeader([]);
  assert.ok(h.includes("Branch"));
  assert.ok(!h.includes("Department"));
});

test("export header with subjects adds per-subject columns and Overall", () => {
  const h = exportHeader([{ name: "SQL" }]);
  assert.deepEqual(h.slice(14, 18), ["SQL score", "SQL %", "SQL pass", "Overall"]);
  assert.equal(h.some((x) => /comment/i.test(x)), false);
});
