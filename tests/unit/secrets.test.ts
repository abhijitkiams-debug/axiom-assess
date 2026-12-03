import test from "node:test";
import assert from "node:assert/strict";
import { seal, open, redact } from "../../src/lib/secrets";

process.env.AUTH_SECRET = "test-secret-0123456789abcdef0123456789";
const P = "t";

test("round-trips data, with and without actor", () => {
  assert.deepEqual(open(seal({ a: 1 }, P), P), { a: 1 });
  assert.deepEqual(open(seal({ a: 1 }, P, { ttlSec: 60, actorId: "u1" }), P, { actorId: "u1" }), { a: 1 });
});
test("rejects expired, tampered and wrong-actor tokens", () => {
  assert.throws(() => open(seal("x", P, { ttlSec: 0 }), P));
  const t = Buffer.from(seal("x", P), "base64url");
  t[t.length - 1] ^= 1;
  assert.throws(() => open(t.toString("base64url"), P));
  assert.throws(() => open(seal("x", P, { actorId: "u1" }), P, { actorId: "u2" }));
  assert.throws(() => open(seal("x", P, { actorId: "u1" }), P));
  assert.throws(() => open(seal("x", P), P, { actorId: "u1" }));
});
test("SETTINGS_KEY changes the key", () => {
  const t = seal("x", P);
  process.env.SETTINGS_KEY = "another-key-0123456789abcdef0123456789";
  try { assert.throws(() => open(t, P)); } finally { delete process.env.SETTINGS_KEY; }
});
test("short SETTINGS_KEY is rejected", () => {
  process.env.SETTINGS_KEY = "short";
  try { assert.throws(() => seal("x", P), /at least 32/); } finally { delete process.env.SETTINGS_KEY; }
});
test("purpose is bound", () => {
  assert.throws(() => open(seal("x", "credentials"), "settings:email.smtp"), /Invalid token/);
  assert.equal(open(seal("x", "credentials"), "credentials"), "x");
});
test("redact", () => {
  assert.equal(redact("sk-abcdefgh1234567890"), "••••7890");
  assert.equal(redact("sk-abcd1234"), "••••");
  assert.equal(redact(""), "");
  assert.equal(redact(undefined), "");
  assert.equal(redact("abc"), "••••");
});
