// employee-timeline task 4 (FR-C3): a promotion letter leaves out the line about what didn't move.
import { test } from "node:test";
import assert from "node:assert/strict";
import { blanks, fill, knownBlanks, STARTERS, withoutGaps } from "../../src/lib/offers/letter";

const both = { "old designation": "Field officer", "new designation": "Team lead", "old grade": "G3", "new grade": "G4", "promotion date": "1 Jan 2027", name: "Rahul", today: "2 Jan 2027", "legal entity": "Acme" };
const words = (t: Partial<typeof both>) => fill(withoutGaps(STARTERS.PROMOTION, t), t, {}, knownBlanks("PROMOTION"));

test("the starter asks for nothing and says both, when both moved", () => {
  assert.deepEqual(blanks(STARTERS.PROMOTION, knownBlanks("PROMOTION")), []);
  const { text, empty } = words(both);
  assert.deepEqual(empty, []);
  for (const s of ["from 1 Jan 2027", "Your new designation: Team lead\nUntil then: Field officer", "Your new grade: G4\nUntil then: G3"]) assert.ok(text.includes(s), s);
});

test("only the job, only the grade, or nothing before", () => {
  const { "old grade": _a, "new grade": _b, ...job } = both, { "old designation": _c, "new designation": _d, ...grade } = both, { "old designation": _e, ...first } = job;
  for (const [t, has, hasNot] of [[job, "Team lead", "grade"], [grade, "G4", "designation"], [first, "Team lead", "Until then"]] as const) {
    const { text, empty } = words(t);
    assert.deepEqual(empty, []);
    assert.ok(text.includes(has) && !text.includes(hasNot) && !text.includes("\n\n\n"), text);
  }
});

test("other gaps are still gaps: only what a promotion may leave out is left out", () => {
  assert.deepEqual(fill(withoutGaps("In {{department}}.\n{{bonus}}", both), both, {}, knownBlanks("PROMOTION")).empty, ["department", "bonus"]);
  assert.ok(!knownBlanks("PROMOTION").includes("last day"));
});
