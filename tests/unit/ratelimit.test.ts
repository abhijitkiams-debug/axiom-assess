import test from "node:test";
import assert from "node:assert/strict";
import { rateLimit, rateLimitRefund, memoryStore, _useStore } from "../../src/lib/ratelimit";

const mem = memoryStore();
_useStore(mem);

test("namespaces are independent", async () => {
  for (let i = 0; i < 25; i++) await rateLimit("login-ip:203.0.113.7", 20, 60_000);
  assert.equal(await rateLimit("login-ip:203.0.113.7", 20, 60_000), false);
  assert.equal(await rateLimit("login-acct:n:203.0.113.7", 8, 60_000), true);
});
test("9th counted attempt is blocked; refund restores a slot", async () => {
  for (let i = 0; i < 8; i++) assert.equal(await rateLimit("acct", 8, 60_000), true);
  assert.equal(await rateLimit("acct", 8, 60_000), false);
  await rateLimitRefund("fresh-acct");
  await rateLimit("acct2", 8, 60_000);
  await rateLimitRefund("acct2");
  for (let i = 0; i < 8; i++) assert.equal(await rateLimit("acct2", 8, 60_000), true);
  assert.equal(await rateLimit("acct2", 8, 60_000), false);
});
test("refund on missing or expired key is a no-op", async () => {
  await rateLimitRefund("never-seen");
  await rateLimit("short", 1, 1);
  await new Promise((r) => setTimeout(r, 5));
  await rateLimitRefund("short");
  assert.equal(await rateLimit("short", 1, 60_000), true);
  assert.equal(await rateLimit("short", 1, 60_000), false);
});
test("expired buckets are evicted (memory stays bounded)", async () => {
  for (let i = 0; i < 20000; i++) {
    await rateLimit(`old${i}`, 1, 1);
    if (i % 1000 === 0) await new Promise((r) => setTimeout(r, 3));
  }
  assert.ok(mem.size() < 6000, `size ${mem.size()}`);
});
