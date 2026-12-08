// Regression for specs/bugs/dsa-variant-seq-race: a concurrent CREATE SEQUENCE IF NOT EXISTS can fail with
// "already exists"; that must count as success instead of failing the candidate's test start.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sequenceCreator } from "../../src/lib/engine/dsa";

// Shape of the Prisma error seen on live: P2010 wrapping Postgres 23505.
const raced = Object.assign(new Error("Raw query failed"), { code: "P2010", meta: { code: "23505", message: "Key (relname, relnamespace)=(dsa_variant_seq, 2200) already exists." } });

test("an 'already exists' race counts as created", async () => {
  let calls = 0;
  const ensure = sequenceCreator(async () => { calls++; throw raced; });
  await ensure();
  await ensure();
  assert.equal(calls, 1, "does not retry once the sequence is known to exist");
});

test("42P07 duplicate relation also counts as created", async () => {
  const ensure = sequenceCreator(async () => { throw Object.assign(new Error("x"), { code: "P2010", meta: { code: "42P07" } }); });
  await ensure();
});

test("other errors still fail, and the next call tries again", async () => {
  let calls = 0;
  const ensure = sequenceCreator(async () => { calls++; if (calls === 1) throw Object.assign(new Error("connection lost"), { code: "P1001" }); });
  await assert.rejects(ensure(), /connection lost/);
  await ensure();
  assert.equal(calls, 2);
});
