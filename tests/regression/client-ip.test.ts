// Regression for specs/bugs/client-ip-session-revoke: rate limits keyed on the client-controlled leftmost X-Forwarded-For.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clientIp } from "../../src/lib/client-ip";

const h = (o: Record<string, string>) => new Headers(o);

test("the platform's x-real-ip wins over anything the client sends", () => {
  assert.equal(clientIp(h({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "1.2.3.4, 203.0.113.9" })), "203.0.113.9");
});

test("without x-real-ip, the right-most forwarded entry (added by our proxy) is used", () => {
  assert.equal(clientIp(h({ "x-forwarded-for": "1.2.3.4, 198.51.100.7" })), "198.51.100.7");
});

test("no proxy headers", () => {
  assert.equal(clientIp(h({})), null);
});

test("no route takes the leftmost forwarded value any more", () => {
  for (const f of ["src/app/api/auth/login/route.ts", "src/app/api/attempts/start/route.ts", "src/app/pilot-actions.ts", "src/app/s/[token]/page.tsx"]) {
    assert.doesNotMatch(readFileSync(f, "utf8"), /x-forwarded-for/i, f);
  }
});
