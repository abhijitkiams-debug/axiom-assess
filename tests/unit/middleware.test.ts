// openings: the public upload must not pass through the middleware, which reads a whole body before any limit; everything else under /api must.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { config } from "../../src/middleware";

// What Next itself reads a matcher with; it ships without types.
const { pathToRegexp } = createRequire(__filename)("next/dist/compiled/path-to-regexp") as { pathToRegexp: (m: string) => RegExp };

const goesThrough = (path: string) => config.matcher.some((m) => pathToRegexp(m).test(path));

test("applying skips the middleware, and nothing else does", () => {
  for (const p of ["/api/apply/acme/cm123", "/api/apply/acme"]) assert.equal(goesThrough(p), false, p);
  for (const p of ["/api/offers", "/api/offer-files/x", "/api/application-files/x", "/api/export/applicants/x", "/api/auth/login", "/api/apply", "/api/applying/x", "/console", "/console/openings/x", "/me", "/my/team", "/account/password", "/login"]) assert.equal(goesThrough(p), true, p);
});

test("field hiring: of the console a recruiter reaches the mandates and what they have to send; their own pages stay open", async () => {
  process.env.AUTH_SECRET ??= "a-secret-for-tests-of-at-least-32-characters";
  const { middleware } = await import("../../src/middleware"), { signSession } = await import("../../src/lib/session"), { NextRequest } = await import("next/server");
  const cookie = `iqp_session=${await signSession({ id: "r", role: "RECRUITER", name: "R", email: null, collegeId: null, companyId: "home" })}`;
  const to = async (path: string) => { const r = await middleware(new NextRequest(`http://localhost${path}`, { headers: { cookie } })); return r.headers.get("location")?.replace("http://localhost", "") ?? null; };
  for (const p of ["/console/mandates", "/console/mandates/x/y", "/console/to-send", "/console/inbox", "/my", "/my/inbox", "/my/leave", "/account/password"]) assert.equal(await to(p), null, p);
  for (const p of ["/console", "/console/openings", "/console/openings/x", "/console/candidates", "/console/mandatesx", "/console/to-sendx", "/console/inboxx", "/console/agent", "/console/settings", "/me", "/login"]) assert.equal(await to(p), "/console/mandates", p);
});
