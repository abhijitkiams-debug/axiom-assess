// roles-and-users task 5 (DESIGN section 5): whose candidates, tests and drives somebody reaches.
import test from "node:test";
import assert from "node:assert/strict";
import { drivesIn, peopleIn, sightOf, testsIn, whole } from "../../src/lib/sight";
import type { Levels } from "../../src/lib/modules";

const staff = (organisations: string[] | null, openings: string[] | null, levels: Levels = { CAMPUS: "SEE", OPENINGS: "SEE", CANDIDATES: "SEE" }) =>
  sightOf({ id: "me", role: "STAFF", collegeId: null, staff: { role: "R", levels, ticks: [], organisations, openings, allMandates: false } });

test("HR and today's other roles see everything here; an Organisation Admin sees their own organisation", () => {
  for (const role of ["SUPER_ADMIN", "HR", "INTERVIEWER", "VIEWER"] as const) assert.equal(sightOf({ id: "x", role, collegeId: null }), undefined);
  for (const f of [peopleIn, testsIn, drivesIn]) assert.deepEqual(f(undefined), {});
  const own = sightOf({ id: "x", role: "COLLEGE_ADMIN", collegeId: "c1" });
  assert.deepEqual(peopleIn(own), { collegeId: { in: ["c1"] } });
  assert.deepEqual(testsIn(own), { OR: [{ collegeId: { in: ["c1"] } }, { assignments: { some: { collegeId: { in: ["c1"] } } } }] });
  assert.deepEqual(drivesIn(own), { opening: null, colleges: { some: { collegeId: { in: ["c1"] } } } });
  assert.deepEqual(peopleIn(sightOf({ id: "x", role: "COLLEGE_ADMIN", collegeId: null })), { collegeId: { in: ["__none__"] } });
});

test("a company-made role without a row of its own reaches nobody", () => {
  const none = sightOf({ id: "me", role: "STAFF", collegeId: null, staff: null });
  assert.deepEqual(peopleIn(none), { collegeId: { in: [] } });
  assert.deepEqual(drivesIn(none), { id: { in: [] } });
});

test("people: of the organisations, of the openings, of either, and everyone only with all of both", () => {
  const given = { applications: { some: { openingId: { in: ["o1"] } } } };
  assert.deepEqual(peopleIn(staff(["c1", "c2"], [])), { collegeId: { in: ["c1", "c2"] } });
  assert.deepEqual(peopleIn(staff([], ["o1"])), { OR: [{ collegeId: { in: [] } }, given] });
  assert.deepEqual(peopleIn(staff(null, ["o1"])), { OR: [{ collegeId: { not: null } }, given] });
  assert.deepEqual(peopleIn(staff(["c1"], null)), { OR: [{ collegeId: { in: ["c1"] } }, { applications: { some: { opening: { mandate: null } } } }] });
  assert.deepEqual(peopleIn(staff(null, null)), {});
});

test("drives ask for their module too: a campus drive for Campus drives, an opening's rounds for Openings", () => {
  assert.deepEqual(drivesIn(staff(null, null, { CAMPUS: "SEE" })), { opening: null });
  assert.deepEqual(drivesIn(staff(null, ["o1"], { OPENINGS: "SEE" })), { opening: { id: { in: ["o1"] } } });
  assert.deepEqual(drivesIn(staff(["c1"], null)), { OR: [{ opening: null, colleges: { some: { collegeId: { in: ["c1"] } } } }, { opening: { mandate: null } }] });
  assert.deepEqual(drivesIn(staff(null, null, { TESTS: "MANAGE" })), { id: { in: [] } });
});

test("a test is theirs to change only when all of it is within reach", () => {
  const t = (x: Partial<Parameters<typeof whole>[1]>) => ({ collegeId: null, createdById: "other", assignments: [], driveRounds: [], ...x });
  const s = staff(["c1"], ["o1"]);
  const campus = (...c: string[]) => ({ drive: { opening: null, colleges: c.map((collegeId) => ({ collegeId })) } });
  const job = (id: string, mandate = false) => ({ drive: { opening: { id, mandate: mandate ? { id: "m" } : null }, colleges: [] } });
  assert.equal(whole(s, t({ assignments: [{ collegeId: "c1" }], driveRounds: [campus("c1"), job("o1")] })), true);
  assert.equal(whole(s, t({ assignments: [{ collegeId: "c1" }, { collegeId: "c2" }] })), false);
  assert.equal(whole(s, t({ collegeId: "c1", driveRounds: [campus("c1", "c2")] })), false);
  assert.equal(whole(s, t({ collegeId: "c1", driveRounds: [job("o2")] })), false);
  assert.equal(whole(s, t({})), false, "given to nobody, by somebody else");
  assert.equal(whole(s, t({ createdById: "me" })), true);
  assert.equal(whole(s, t({ createdById: "me", assignments: [{ collegeId: "c2" }] })), false, "having made it is not enough");
  assert.equal(whole(staff(null, null), t({ driveRounds: [job("o9")] })), true);
  assert.equal(whole(staff(["c1"], null), t({ collegeId: "c1", driveRounds: [job("o9", true)] })), false, "a mandate's");
  const own = sightOf({ id: "x", role: "COLLEGE_ADMIN", collegeId: "c1" });
  assert.deepEqual([whole(own, t({ collegeId: "c1", assignments: [{ collegeId: "c2" }] })), whole(own, t({ assignments: [{ collegeId: "c1" }] })), whole(undefined, t({}))], [true, false, true], "as before");
});
