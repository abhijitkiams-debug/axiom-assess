// The log on Settings was wider than a phone and scrolled the whole page sideways (run-the-day AC-3). It scrolls in its own box now.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the log on Settings scrolls inside its card, by keyboard too", () => {
  const page = readFileSync("src/app/console/settings/page.tsx", "utf8");
  // Without min-w-0 the card grows with its table, and the box never has anything to scroll.
  assert.match(page, /<Card title="Audit log[^>]* className="min-w-0">\s*<div className="overflow-x-auto" tabIndex=\{0\} role="region" aria-label="[^"]+">\s*<table/);
});
