import test from "node:test";
import assert from "node:assert/strict";
import { rateLimit, rateLimitRefund, _bucketCount } from "../../src/lib/ratelimit";

test("namespaces are independent", () => {
  for (let i = 0; i < 25; i++) rateLimit("login-ip:203.0.113.7", 20, 60_000);
  assert.equal(rateLimit("login-ip:203.0.113.7", 20, 60_000), false);
  assert.equal(rateLimit("login-acct:n:203.0.113.7", 8, 60_000), true);
});
test("9th counted attempt is blocked; refund restores a slot", () => {
  for (let i = 0; i < 8; i++) assert.equal(rateLimit("acct", 8, 60_000), true);
  assert.equal(rateLimit("acct", 8, 60_000), false);
  rateLimitRefund("fresh-acct");
  rateLimit("acct2", 8, 60_000);
  rateLimitRefund("acct2");
  for (let i = 0; i < 8; i++) assert.equal(rateLimit("acct2", 8, 60_000), true);
  assert.equal(rateLimit("acct2", 8, 60_000), false);
});
test("refund on missing or expired key is a no-op", async () => {
  rateLimitRefund("never-seen");
  rateLimit("short", 1, 1);
  await new Promise((r) => setTimeout(r, 5));
  rateLimitRefund("short");
  assert.equal(rateLimit("short", 1, 60_000), true);
  assert.equal(rateLimit("short", 1, 60_000), false);
});
test("expired buckets are evicted (memory stays bounded)", async () => {
  for (let i = 0; i < 20000; i++) {
    rateLimit(`old${i}`, 1, 1);
    if (i % 1000 === 0) await new Promise((r) => setTimeout(r, 3));
  }
  assert.ok(_bucketCount() < 6000, `size ${_bucketCount()}`);
});
