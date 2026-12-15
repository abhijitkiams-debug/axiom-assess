// Regression for specs/bugs/login-demo-static: a prerendered login page reads SHOW_DEMO_ACCOUNTS at build time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("login page renders per request", () => {
  const src = readFileSync("src/app/login/page.tsx", "utf8");
  assert.match(src, /export const dynamic = "force-dynamic"/);
});
