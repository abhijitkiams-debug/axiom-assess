import { test } from "node:test";
import assert from "node:assert/strict";
import { seedPlan } from "../../src/lib/seed-mode";

const ok = { SEED_DEMO: "0", ADMIN_EMAIL: "owner@example.com", ADMIN_PASSWORD: "a-long-secret-1" };

test("demo mode unless SEED_DEMO is exactly 0 (AC-005)", () => {
  assert.deepEqual(seedPlan({}, 0), { kind: "demo" });
  assert.deepEqual(seedPlan({ SEED_DEMO: "1" }, 0), { kind: "demo" });
  assert.deepEqual(seedPlan({ SEED_DEMO: "" }, 5), { kind: "demo" });
});

test("creates the bootstrap admin on an empty database (AC-001)", () => {
  assert.deepEqual(seedPlan(ok, 0), { kind: "admin", email: "owner@example.com", password: "a-long-secret-1" });
});

test("trims and lower-cases the admin email", () => {
  const p = seedPlan({ ...ok, ADMIN_EMAIL: "  Owner@Example.com " }, 0);
  assert.equal(p.kind === "admin" && p.email, "owner@example.com");
});

test("skips once any user exists, even with new or invalid admin vars (AC-002, AC-003, BR-003)", () => {
  assert.deepEqual(seedPlan(ok, 1), { kind: "skip" });
  assert.deepEqual(seedPlan({ ...ok, ADMIN_EMAIL: "new@example.com" }, 3), { kind: "skip" });
  assert.deepEqual(seedPlan({ SEED_DEMO: "0", ADMIN_EMAIL: "bad", ADMIN_PASSWORD: "x" }, 1), { kind: "skip" });
});

test("no admin when either variable is missing", () => {
  assert.deepEqual(seedPlan({ SEED_DEMO: "0" }, 0), { kind: "no-admin" });
  assert.deepEqual(seedPlan({ SEED_DEMO: "0", ADMIN_EMAIL: "owner@example.com" }, 0), { kind: "no-admin" });
  assert.deepEqual(seedPlan({ SEED_DEMO: "0", ADMIN_PASSWORD: "a-long-secret-1" }, 0), { kind: "no-admin" });
});

test("rejects a short password without echoing it (AC-006, AC-009)", () => {
  assert.throws(() => seedPlan({ ...ok, ADMIN_PASSWORD: "short-pw1" }, 0), (e: Error) => /at least 10/.test(e.message) && !e.message.includes("short-pw1"));
});

test("rejects an invalid email (AC-006)", () => {
  assert.throws(() => seedPlan({ ...ok, ADMIN_EMAIL: "not-an-email" }, 0), /ADMIN_EMAIL/);
});
