// field-hiring tasks 19 and 21 (FR-B2, D9, AC-7): who owes which paper, and what counts as an Aadhaar number or a PAN. Pure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasAadhaar, PAN } from "../../src/lib/field/identity";
import { owes, TO_BEGIN_WITH } from "../../src/lib/field/paper-list";
import { cleanJpeg, PAPER_PICTURE } from "../../src/lib/people/photo-clean";
import { JPEG, withPart } from "../fixtures/photo";

const ids = (x: Parameters<typeof owes>[1]) => owes(TO_BEGIN_WITH, x).map((a) => a.id);

test("each paper is owed by whom the list says", () => {
  const everyone = ["aadhaar-front", "aadhaar-back", "pan", "resume", "education", "marksheet"];
  assert.deepEqual(ids({ kind: "CALLING", dra: false, verification: false }), everyone);
  assert.deepEqual(ids({ kind: "FIELD", dra: false, verification: false }), [...everyone, "licence"]);
  assert.deepEqual(ids({ kind: "CALLING", dra: true, verification: false }), [...everyone, "dra"]);
  assert.deepEqual(ids({ kind: "FIELD", dra: true, verification: true }), [...everyone, "licence", "dra", "police"]);
  assert.deepEqual(owes([{ id: "x", name: "X", why: "x", when: "NO" }, { id: "y", name: "Y", why: "y", when: "OFF" }], { kind: "FIELD", dra: true, verification: true }), []);
});

test("a whole Aadhaar number is found however it is written, and nothing else is taken for one", () => {
  for (const s of ["234567890124", "2345 6789 0124", "2345-6789-0124", "my number is 2345.6789.0124, thanks", "ref 7 2345 6789 0124", "2345  6789  0124", "2345 / 6789 / 0124", "2345\u00a06789\u20130124"]) assert.ok(hasAadhaar(s), s);
  for (const s of ["", "234567890123", "123456789012", "0124", "98765 43210", "+91 98765 43210", "+234567890124", "2345678901240", "Case 2345 6789", "M-00042, 2026-12-31"]) assert.ok(!hasAadhaar(s), s);
});

test("a PAN of a person", () => {
  assert.ok(PAN.test("ABCPE1234F"));
  for (const s of ["ABCDE1234F", "ABCPE12345", "abcpe1234f", "ABCPE1234", " ABCPE1234F"]) assert.ok(!PAN.test(s), s);
});

test("a paper's picture may be larger than a profile photo, and loses what isn't the picture just the same", () => {
  const clean = cleanJpeg(withPart(withPart(JPEG, 0xe1, "Exif 234567890124"), 0xfe, "2345 6789 0124"), PAPER_PICTURE)!;
  assert.ok(clean && !Buffer.from(clean).includes("2345"));
  assert.equal(cleanJpeg(new Uint8Array(PAPER_PICTURE.bytes + 1), PAPER_PICTURE), null);
});
