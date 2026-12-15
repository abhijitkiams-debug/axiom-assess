// Regression for specs/bugs/stale-session-loop: a signed cookie for an inactive or deleted user looped /console <-> /login.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { signedOutPath } from "../../src/lib/session";

test("a leftover cookie is cleared through logout; no cookie goes straight to login", () => {
  assert.equal(signedOutPath(true), "/api/auth/logout");
  assert.equal(signedOutPath(false), "/login");
});

test("logout clears the cookie on GET too, so a redirect can reach it", () => {
  const src = readFileSync("src/app/api/auth/logout/route.ts", "utf8");
  assert.match(src, /export (async function|const) GET/);
});
