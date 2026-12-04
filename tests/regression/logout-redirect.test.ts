// Regression for specs/bugs/logout-redirect-localhost: behind Railway's proxy req.url is localhost:3100.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../src/app/api/auth/logout/route.ts", import.meta.url), "utf8");

test("logout redirects to a relative /login, never one built from req.url", () => {
  assert.doesNotMatch(src, /req(uest)?\.url/);
  assert.match(src, /Location:\s*"\/login"/);
  assert.match(src, /status:\s*303/);
});
