import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePilot } from "../../src/lib/pilot";

const ok = { name: "Asha Rao", email: "asha@acme.example", organisation: "Acme Labs", orgType: "COMPANY", size: "about 200", note: "" };

test("valid request parses and trims; empty optionals become undefined", () => {
  const r = parsePilot({ ...ok, name: "  Asha Rao  " });
  assert.ok("data" in r);
  assert.equal(r.data.name, "Asha Rao");
  assert.equal(r.data.note, undefined);
  assert.equal(r.data.size, "about 200");
});

test("each bad field gets its own message", () => {
  const r = parsePilot({ name: "A", email: "nope", organisation: "", orgType: "BANK" });
  assert.ok("errors" in r);
  assert.deepEqual(Object.keys(r.errors).sort(), ["email", "name", "orgType", "organisation"]);
});

test("length caps hold", () => {
  const r = parsePilot({ ...ok, note: "x".repeat(1001), size: "y".repeat(51) });
  assert.ok("errors" in r);
  assert.ok(r.errors.note && r.errors.size);
});

test("all four types are accepted", () => {
  for (const t of ["COMPANY", "COLLEGE", "SCHOOL", "OTHER"]) assert.ok("data" in parsePilot({ ...ok, orgType: t }));
});
