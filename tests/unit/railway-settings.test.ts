import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

// Read as text: the `railway` package it imports is not a project dependency.
const file = readFileSync(".railway/railway.ts", "utf8");

test("AC-001: the Railway settings file keeps every deploy setting", () => {
  for (const setting of [
    'builder: "DOCKERFILE", dockerfilePath: "Dockerfile"',
    'healthcheck: "/login"',
    "healthcheckTimeout: 300",
    'replicas: { "asia-southeast1-eqsg3a": 1 }',
    'restartPolicyType: "ON_FAILURE", restartPolicyMaxRetries: 10', // `railway config migrate` drops this one
  ]) assert.ok(file.includes(setting), `missing: ${setting}`);
});

test("AC-001: Railway variables stay out of the settings file", () => {
  assert.ok(file.includes("variables: { managed: false }"));
  assert.doesNotMatch(file, /\benv\s*:/);
});

test("AC-005: railway.json is gone, so it cannot override the stored settings", () => {
  assert.ok(!existsSync("railway.json"));
});
