// Regression for specs/bugs/select-arrow-spacing: the native select arrow sat on the border.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
const rule = css.match(/select\.input\s*\{([^}]*)\}/)?.[1] ?? "";

test("select.input draws its own chevron, inset from the border", () => {
  assert.ok(rule, "a select.input rule exists");
  assert.match(rule, /appearance-none|appearance:\s*none/);
  assert.match(rule, /pr-10|padding-right:\s*2\.5rem/);
  assert.match(rule, /background-image:\s*url\(/);
  assert.match(rule, /background-position:\s*right 0\.875rem center/);
});
