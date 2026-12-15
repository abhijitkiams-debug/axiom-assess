// Regression for specs/bugs/client-ip-session-revoke: a password change did not end other sessions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tokenRevoked } from "../../src/lib/session";

const changed = new Date("2026-12-15T10:00:00.700Z");

test("a token issued before the password change is revoked", () => {
  assert.equal(tokenRevoked(Date.parse("2026-12-15T09:59:59Z") / 1000, changed), true);
});

test("a token issued in the same second as the change (the fresh session) stays valid", () => {
  assert.equal(tokenRevoked(Date.parse("2026-12-15T10:00:00Z") / 1000, changed), false);
});

test("no password change recorded, or no iat: not revoked", () => {
  assert.equal(tokenRevoked(1, null), false);
  assert.equal(tokenRevoked(undefined, changed), false);
});

test("every password write stamps passwordChangedAt", () => {
  for (const f of ["src/app/account/actions.ts", "src/app/console/actions.ts"]) {
    const src = readFileSync(f, "utf8");
    const writes = src.match(/passwordHash: (await hashPassword|p\.hash)/g)?.length ?? 0;
    const stamps = src.match(/passwordChangedAt: /g)?.length ?? 0;
    assert.ok(writes > 0 && stamps >= writes, `${f}: ${writes} password writes, ${stamps} stamps`);
  }
});
