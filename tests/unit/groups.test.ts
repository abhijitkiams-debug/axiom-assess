import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeValues, canonical, expandGroups, removedGroups, parseGroupFilter, candidateWhere, groupFileName } from "../../src/lib/groups";

test("mergeValues de-duplicates ignoring case and keeps the first spelling", () => {
  assert.deepEqual(mergeValues(["CSE", " ece"], ["cse", "Mech", "", null], ["ECE"]), ["CSE", "ece", "Mech"]);
  assert.deepEqual(mergeValues(["2026", "2025", "2027"]), ["2025", "2026", "2027"]);
});
test("canonical keeps the existing spelling", () => {
  assert.equal(canonical(" cse ", ["CSE", "ECE"]), "CSE");
  assert.equal(canonical("Civil", ["CSE"]), "Civil");
});
const ABC = { id: "a", name: "ABC College", code: "ABC", branches: ["CSE", "ECE"], batches: ["2026"] };
const XYZ = { id: "x", name: "XYZ College", code: "XYZ", branches: ["CSE"], batches: ["2026", "2027"] };
test("expandGroups makes one row per real college x branch x batch (AC-002)", () => {
  const r = expandGroups([ABC, XYZ], ["CSE", "ECE"], ["2026"]);
  assert.deepEqual(r.rows, [
    { collegeId: "a", department: "CSE", batch: "2026" }, { collegeId: "a", department: "ECE", batch: "2026" },
    { collegeId: "x", department: "CSE", batch: "2026" },
  ]);
  assert.deepEqual(r.skipped, ["XYZ has no ECE"]);
  assert.deepEqual(r.unknown, []);
});
test("empty branch or batch means All", () => {
  assert.deepEqual(expandGroups([ABC], [], []).rows, [{ collegeId: "a", department: "", batch: "" }]);
});
test("a college with none of the chosen branches gets no row", () => {
  assert.deepEqual(expandGroups([XYZ], ["ECE"], []).rows, []);
});
test("values no chosen college has are unknown", () => {
  assert.deepEqual(expandGroups([ABC], ["MECH"], ["2030"]).unknown, ["MECH", "2030"]);
});
test("matching ignores case and stores the college's spelling", () => {
  assert.deepEqual(expandGroups([ABC], ["cse"], []).rows, [{ collegeId: "a", department: "CSE", batch: "" }]);
});
test("removedGroups lists old rows not in the new set", () => {
  const cse = { collegeId: "a", department: "CSE", batch: "" }, ece = { collegeId: "a", department: "ECE", batch: "" };
  assert.deepEqual(removedGroups([cse, ece], [cse]), [ece]);
});
test("parseGroupFilter: forced college wins, __none__ is Not set, empty is All", () => {
  assert.deepEqual(parseGroupFilter({ college: "other", batch: "__none__", dept: "" }, "own"), { collegeId: "own", batch: null, department: undefined });
  assert.deepEqual(parseGroupFilter({ college: "a", batch: "2026", dept: "CSE" }), { collegeId: "a", batch: "2026", department: "CSE" });
});
test("parseGroupFilter: repeated params take the first value (BR-005), values are trimmed", () => {
  assert.deepEqual(
    parseGroupFilter({ college: ["a", "b"], batch: ["2026", "2027"], dept: ["CSE", "ECE"] }),
    { collegeId: "a", batch: "2026", department: "CSE" },
  );
  assert.deepEqual(parseGroupFilter({ batch: ["__none__", "2026"], dept: [] }), { collegeId: undefined, batch: null, department: undefined });
  assert.deepEqual(parseGroupFilter({ college: ["x"] }, "own").collegeId, "own");
  assert.deepEqual(parseGroupFilter({ dept: "  cse " }).department, "cse");
});
test("candidateWhere maps All, value and Not set", () => {
  assert.deepEqual(candidateWhere({}), {});
  assert.deepEqual(candidateWhere({ collegeId: "a", batch: "2026" }), { collegeId: "a", batch: { equals: "2026", mode: "insensitive" } });
  assert.deepEqual(candidateWhere({ department: null }), { AND: [{ OR: [{ department: null }, { department: "" }] }] });
});
test("candidateWhere: branch and batch match without case, college stays exact", () => {
  assert.deepEqual(candidateWhere({ collegeId: "Abc", department: "CSE", batch: "b2026" }), {
    collegeId: "Abc",
    department: { equals: "CSE", mode: "insensitive" },
    batch: { equals: "b2026", mode: "insensitive" },
  });
});
test("groupFileName drops All parts and unsafe characters", () => {
  assert.equal(groupFileName("Drive 1/Dec", ["ABC", undefined, "CSE"]), "Drive-1-Dec-ABC-CSE.xlsx");
});
test("duplicate chosen values give one row", () => {
  assert.deepEqual(expandGroups([ABC], ["CSE", "cse", " CSE "], []).rows, [{ collegeId: "a", department: "CSE", batch: "" }]);
});
test("empty-string choices mean All", () => {
  assert.deepEqual(expandGroups([ABC], [""], [""]).rows, [{ collegeId: "a", department: "", batch: "" }]);
});
test("unknown values are not skipped; known-elsewhere values still are", () => {
  const r = expandGroups([ABC, XYZ], ["MECH"], ["2027"]);
  assert.deepEqual(r.unknown, ["MECH"]);
  assert.deepEqual(r.skipped, ["ABC has no 2027"]);
  assert.deepEqual(expandGroups([ABC], ["MECH"], []).skipped, []);
});
test("groupFileName never returns an empty base and caps at 120", () => {
  assert.equal(groupFileName("॥॥", []), "export.xlsx");
  assert.equal(groupFileName("a".repeat(200), []), `${"a".repeat(120)}.xlsx`);
});

test("role filter: parseGroupFilter reads ?role, candidateWhere matches it (hiring-drives AC-1.2)", async () => {
  const g = await import("../../src/lib/groups");
  assert.equal(g.parseGroupFilter({ role: "r1" }).jobRole, "r1");
  assert.equal(g.parseGroupFilter({ role: ["r1", "r2"] }).jobRole, "r1");
  assert.equal(g.parseGroupFilter({ role: " " }).jobRole, undefined);
  assert.deepEqual(g.candidateWhere({ jobRole: "r1" }).jobRoles, { some: { roleId: "r1" } });
  assert.equal(g.candidateWhere({}).jobRoles, undefined);
});
