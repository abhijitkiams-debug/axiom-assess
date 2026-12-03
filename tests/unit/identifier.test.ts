import test from "node:test";
import assert from "node:assert/strict";
import { parseIdentifier } from "../../src/lib/identifier";

test("email is trimmed and lower-cased", () => {
  assert.deepEqual(parseIdentifier("Asha@X.edu"), { email: "asha@x.edu" });
  assert.deepEqual(parseIdentifier("  Asha@X.edu "), { email: "asha@x.edu" });
});
test("login ID is upper-cased with spaces removed", () => {
  assert.deepEqual(parseIdentifier(" nit-cse101 "), { loginId: "NIT-CSE101" });
  assert.deepEqual(parseIdentifier("nit - cse 101"), { loginId: "NIT-CSE101" });
});
test("empty identifier throws", () => {
  assert.throws(() => parseIdentifier(""));
  assert.throws(() => parseIdentifier("   "));
});
