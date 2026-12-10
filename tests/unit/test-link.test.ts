import { test } from "node:test";
import assert from "node:assert/strict";
import { linkMismatch, testLinkUrl } from "../../src/lib/test-link";

test("link url carries the college code, or none for named students", () => {
  assert.equal(testLinkUrl("https://x.app", "t1", "NITW"), "https://x.app/me/assessments/t1?college=NITW");
  assert.equal(testLinkUrl("https://x.app", "t1"), "https://x.app/me/assessments/t1");
  assert.equal(testLinkUrl("https://x.app", "t1", "A&B"), "https://x.app/me/assessments/t1?college=A%26B");
});

test("mismatch only for a known college the student isn't from or isn't assigned through", () => {
  const nitw = { id: "c-w" };
  assert.equal(linkMismatch(nitw, "c-w", true), false); // right college, assigned
  assert.equal(linkMismatch(nitw, "c-x", true), true); // other college
  assert.equal(linkMismatch(nitw, "c-w", false), true); // right college, not assigned
  assert.equal(linkMismatch(nitw, null, true), true); // no college
  assert.equal(linkMismatch(null, "c-x", true), false); // unknown or no code: ignored
});
