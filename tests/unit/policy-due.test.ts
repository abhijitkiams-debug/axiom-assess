// run-the-day task 2: whether a policy is someone's, whether they still have to accept it, and by when (FR-A5, AC-A3). Pure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { currentVersion, standing, type Standing, type VersionOn } from "../../src/lib/policies/due";

const v = (n: number, startsOn: string, more: Partial<VersionOn> = {}): VersionOn => ({ id: `v${n}`, n, startsOn, mustAccept: true, days: 14, again: true, ...more });
const at = (today: string, x: Partial<Parameters<typeof standing>[0]> = {}): Standing =>
  standing({ versions: [v(1, "2027-01-01")], since: "2020-01-01", onLeave: () => false, accepted: [], ...x }, today);
const between = (from: string, to: string) => (d: string) => d >= from && d <= to;

test("days count from the start of the version, and the last one still counts", () => {
  assert.deepEqual(at("2027-01-01"), { applies: true, version: "v1", state: "waiting", due: "2027-01-15" });
  assert.equal(at("2027-01-15").state, "waiting");
  assert.equal(at("2027-01-16").state, "late");
  assert.deepEqual(at("2026-12-31"), { applies: false, version: null, state: "none", due: null }, "nothing before it starts");
});

test("who joins, or comes into the group, has the same days from then", () => {
  assert.equal(at("2027-06-01", { since: "2027-06-01" }).due, "2027-06-15");
  assert.equal(at("2027-06-20", { since: "2027-06-01" }).state, "late");
  assert.deepEqual(at("2027-06-01", { since: null }), { applies: false, version: null, state: "none", due: null }, "not theirs any more: not chased");
});

test("days on leave don't count, so nobody comes back late", () => {
  const onLeave = between("2027-01-05", "2027-04-04");
  assert.equal(at("2027-04-05", { onLeave }).due, "2027-04-15");
  assert.equal(at("2027-04-05", { onLeave: between("2027-01-01", "2027-04-04") }).due, "2027-04-18", "away from the first day: all 14 from the first day back");
  assert.equal(at("2027-02-01", { onLeave: between("2027-01-20", "2027-04-04") }).state, "late", "late before they went stays late");
});

test("a new version asks again, unless it says an earlier yes still counts", () => {
  const yes = (n: number) => [{ versionId: `v${n}` }];
  assert.equal(at("2027-01-10", { accepted: yes(1) }).state, "accepted");
  const again = [v(1, "2027-01-01"), v(2, "2027-03-01")];
  assert.deepEqual(at("2027-03-02", { versions: again, accepted: yes(1) }), { applies: true, version: "v2", state: "waiting", due: "2027-03-15" });
  const small = [v(1, "2027-01-01"), v(2, "2027-03-01", { again: false })];
  assert.equal(at("2027-03-02", { versions: small, accepted: yes(1) }).state, "accepted");
  assert.deepEqual(at("2027-03-02", { versions: small }), { applies: true, version: "v2", state: "late", due: "2027-01-15" }, "a small change gives nobody more time");
  const three = [v(1, "2027-01-01"), v(2, "2027-03-01"), v(3, "2027-05-01", { again: false })];
  assert.equal(at("2027-05-02", { versions: three, accepted: yes(1) }).due, "2027-03-15", "the second one asked again, and that was never done");
  assert.equal(at("2027-05-02", { versions: three, accepted: yes(2) }).state, "accepted");
});

test("a version that starts later changes nothing yet", () => {
  const versions = [v(1, "2027-01-01"), v(2, "2027-03-01")];
  assert.equal(currentVersion(versions, "2027-02-28")?.id, "v1");
  assert.equal(at("2027-02-28", { versions, accepted: [{ versionId: "v1" }] }).state, "accepted");
});

test("one that needn't be accepted waits for nobody; when a later one must be, its own days count", () => {
  assert.deepEqual(at("2027-06-01", { versions: [v(1, "2027-01-01", { mustAccept: false })] }), { applies: true, version: "v1", state: "none", due: null });
  assert.equal(at("2027-06-01", { versions: [v(1, "2027-01-01", { mustAccept: false }), v(2, "2027-05-30", { again: false })] }).due, "2027-06-13");
});

test("a version that was overtaken before it started never asks anybody", () => {
  const versions = [v(1, "2027-01-01"), v(2, "2027-07-01"), v(3, "2027-03-01", { again: false })];
  for (const day of ["2027-03-02", "2027-07-02"]) assert.equal(at(day, { versions, accepted: [{ versionId: "v1" }] }).state, "accepted", day);
  const sameDay = [v(1, "2027-01-01"), v(2, "2027-03-01"), v(3, "2027-03-01", { again: false })];
  assert.equal(at("2027-03-02", { versions: sameDay, accepted: [{ versionId: "v1" }] }).state, "waiting", "the second one was out, and asked");
});

test("a yes from before a time of reading only still counts when HR says so; the others get their days from now", () => {
  const versions = [v(1, "2027-01-01"), v(2, "2027-03-01", { mustAccept: false }), v(3, "2027-05-01", { again: false })];
  assert.equal(at("2027-05-02", { versions, accepted: [{ versionId: "v1" }] }).state, "accepted");
  assert.deepEqual([at("2027-05-02", { versions }).state, at("2027-05-02", { versions }).due], ["waiting", "2027-05-15"]);
});

test("whoever comes after a small change has the days that version gives", () => {
  const versions = [v(1, "2027-01-01", { days: 30 }), v(2, "2027-03-01", { again: false, days: 7 }), v(3, "2027-06-01", { again: false, days: 60 })];
  const due = (since: string, today = "2027-06-02") => at(today, { versions, since }).due;
  assert.deepEqual([due("2026-01-01"), due("2027-04-01"), due("2027-06-02")], ["2027-01-31", "2027-04-08", "2027-08-01"]);
});
