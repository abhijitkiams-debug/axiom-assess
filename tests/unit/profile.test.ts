import test from "node:test";
import assert from "node:assert/strict";
import { ProfileInput, normalizeProfile, EMPTY_PROFILE, fieldErrors } from "../../src/lib/profile";

const ok = { ...EMPTY_PROFILE };

test("empty profile is valid", () => {
  assert.equal(ProfileInput.safeParse(EMPTY_PROFILE).success, true);
});
test("rejects non-http links", () => {
  assert.equal(ProfileInput.safeParse({ ...ok, links: ["javascript:alert(1)"] }).success, false);
  assert.equal(ProfileInput.safeParse({ ...ok, links: ["ftp://x"] }).success, false);
  assert.equal(ProfileInput.safeParse({ ...ok, links: ["https://github.com/a"] }).success, true);
});
test("rejects data: and credentialed links", () => {
  assert.equal(ProfileInput.safeParse({ ...ok, links: ["data:text/html,hi"] }).success, false);
  assert.equal(ProfileInput.safeParse({ ...ok, links: ["https://user:pass@x.com"] }).success, false);
});
test("fractional year rejected, empty phone accepted", () => {
  const ed = { institution: "IIT", degree: "", field: "", score: "", startYear: 2020.5 };
  assert.equal(ProfileInput.safeParse({ ...ok, education: [ed] }).success, false);
  assert.equal(ProfileInput.safeParse({ ...ok, phone: "" }).success, true);
});
test("extra keys are stripped", () => {
  const r = ProfileInput.safeParse({ ...ok, userId: "x", education: [{ institution: "IIT", degree: "", field: "", score: "", evil: 1 }] });
  assert.equal(r.success, true);
  if (r.success) {
    assert.equal("userId" in r.data, false);
    assert.equal("evil" in r.data.education[0], false);
  }
});
test("count and length limits", () => {
  assert.equal(ProfileInput.safeParse({ ...ok, links: Array(6).fill("https://a.com") }).success, false);
  assert.equal(ProfileInput.safeParse({ ...ok, skills: Array.from({ length: 51 }, (_, i) => "s" + i) }).success, false);
  assert.equal(ProfileInput.safeParse({ ...ok, summary: "x".repeat(1001) }).success, false);
  assert.equal(ProfileInput.safeParse({ ...ok, summary: "x".repeat(1000) }).success, true);
});
test("phone", () => {
  assert.equal(ProfileInput.safeParse({ ...ok, phone: "+91 98765 43210" }).success, true);
  assert.equal(ProfileInput.safeParse({ ...ok, phone: "abc" }).success, false);
});
test("education / experience bounds", () => {
  const ed = { institution: "IIT", degree: "", field: "", score: "" };
  assert.equal(ProfileInput.safeParse({ ...ok, education: [ed] }).success, true);
  assert.equal(ProfileInput.safeParse({ ...ok, education: [{ ...ed, institution: "" }] }).success, false);
  assert.equal(ProfileInput.safeParse({ ...ok, education: [{ ...ed, startYear: 1900 }] }).success, false);
  assert.equal(ProfileInput.safeParse({ ...ok, education: Array(6).fill(ed) }).success, false);
  const ex = { organisation: "Acme", title: "", start: "", end: "", description: "" };
  assert.equal(ProfileInput.safeParse({ ...ok, experience: [ex] }).success, true);
  assert.equal(ProfileInput.safeParse({ ...ok, experience: Array(11).fill(ex) }).success, false);
});
test("normalizeProfile dedupes skills case-insensitively and trims", () => {
  const p = normalizeProfile({ ...ok, skills: ["React", "react", " SQL "], summary: "  hi  " });
  assert.deepEqual(p.skills, ["React", "SQL"]);
  assert.equal(p.summary, "hi");
});
test("fieldErrors keys by joined path", () => {
  const r = ProfileInput.safeParse({ ...ok, links: ["https://a.com", "https://b.com", "nope"] });
  assert.equal(r.success, false);
  if (!r.success) assert.ok(fieldErrors(r.error)["links.2"]);
});
