// openings: the public upload must not pass through the middleware, which reads a whole body before any limit; everything else under /api must.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { config } from "../../src/middleware";

// What Next itself reads a matcher with; it ships without types.
const { pathToRegexp } = createRequire(__filename)("next/dist/compiled/path-to-regexp") as { pathToRegexp: (m: string) => RegExp };

const goesThrough = (path: string) => config.matcher.some((m) => pathToRegexp(m).test(path));

test("applying skips the middleware, and nothing else does", () => {
  assert.equal(goesThrough("/api/apply/acme/cm123"), false);
  for (const p of ["/api/offers", "/api/offer-files/x", "/api/application-files/x", "/api/export/applicants/x", "/api/auth/login", "/api/apply", "/api/applying/x", "/console", "/console/openings/x", "/me", "/my/team", "/account/password", "/login"]) assert.equal(goesThrough(p), true, p);
});
