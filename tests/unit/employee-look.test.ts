// employee-profile task 10 (FR-2): how long somebody has been here, and how complete their record is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { howLong, shareOf } from "../../src/lib/people/look";

test("how long ago, in the two largest parts", () => {
  const since = (d: string) => howLong(d, "2027-03-15");
  assert.deepEqual(["2027-03-15", "2027-03-14", "2027-02-16", "2027-02-15", "2026-03-15", "2024-12-20", "2025-01-15", "2026-03-16"].map(since),
    ["today", "1 day", "27 days", "1 month", "1 year", "2 years 2 months", "2 years 2 months", "11 months"]);
  assert.equal(howLong("2027-01-31", "2027-02-28"), "28 days", "not yet a month");
});

test("the ring counts what this reader may know of, and nothing else", () => {
  const all = { photo: true, about: { skills: ["Excel"], jobs: [{ title: "Analyst" }], education: [{ level: "B.Com" }], links: ["https://www.linkedin.com/in/asha"] }, details: true, missing: 0 };
  assert.equal(shareOf(all), 100);
  assert.equal(shareOf({ ...all, missing: 1 }), 86);
  assert.equal(shareOf({ ...all, missing: null }), 100, "papers aren't asked for, or aren't theirs to see");
  assert.equal(shareOf({ ...all, photo: false, missing: null }), 83);
  assert.equal(shareOf({ photo: false, about: { links: ["https://github.com/asha"] }, details: false, missing: 2 }), 0, "another link is no LinkedIn");
});
