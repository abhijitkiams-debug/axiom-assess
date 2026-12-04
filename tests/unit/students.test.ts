import test from "node:test";
import assert from "node:assert/strict";
import { makeLoginId } from "../../src/lib/students";

test("makeLoginId normalises", () => {
  assert.equal(makeLoginId("nit", " cse 101 "), "NIT-CSE101");
  assert.equal(makeLoginId("WCAS", "101"), "WCAS-101");
});
test("makeLoginId rejects @", () => {
  assert.throws(() => makeLoginId("NIT", "a@b"));
});
test("makeLoginId rejects empty parts", () => {
  assert.throws(() => makeLoginId("NIT", "  "));
});

import { validateStudentRows, generatePassword, COLLEGE_CODE_RE, isUniqueViolation, tokenCounterKey, collegeRollKey, collegeCodeOk, matchStudent, backfillLoginId, ID_IN_USE, type ExistingStudent } from "../../src/lib/students";
import { parseIdentifier } from "../../src/lib/identifier";

const NIT = { id: "c-nit", code: "NIT", departments: ["CSE", "ECE"], batches: ["2026"] };
const ctx = (over: Partial<Parameters<typeof validateStudentRows>[1]> = {}) => ({
  revealEmailOwner: true, college: NIT, byCollegeRoll: new Map<string, ExistingStudent>(), byLoginId: new Map<string, ExistingStudent>(), emailsInUse: new Map<string, string>(), ...over,
});
const stu = (id: string, collegeId: string | null, rollNumber: string | null, loginId: string | null, role = "CANDIDATE"): ExistingStudent => ({ id, role, collegeId, rollNumber, loginId });
/** Builds the two lookup maps the way runImport does. */
const known = (...users: ExistingStudent[]) => ({
  byCollegeRoll: new Map(users.filter((x) => x.role === "CANDIDATE" && x.collegeId).map((x) => [collegeRollKey(x.collegeId!, x.rollNumber), x])),
  byLoginId: new Map(users.filter((x) => x.loginId).map((x) => [x.loginId!, x])),
});
const r = (row: number, cells: Record<string, string>) => ({ row, cells: { name: "Asha Rao", "roll number": "101", ...cells } });

test("rows go to the chosen college; a college code column is ignored", () => {
  const o = validateStudentRows([r(2, { "college code": "OTHER" })], ctx());
  assert.equal(o.valid[0].collegeId, "c-nit");
  assert.equal(o.valid[0].loginId, "NIT-101");
});
test("unknown branch and batch are accepted and reported once", () => {
  const o = validateStudentRows([r(2, { department: "MECH", batch: "2027" }), r(3, { "roll number": "102", department: "mech", batch: "2027" })], ctx({ college: { ...NIT, departments: ["CSE"] } }));
  assert.deepEqual(o.newBranches, ["MECH"]);
  assert.deepEqual(o.newBatches, ["2027"]);
  assert.equal(o.valid[1].department, "MECH");
  assert.deepEqual(o.rejected, []);
});
test("branch spelling follows the college", () => {
  const o = validateStudentRows([r(2, { department: " cse " })], ctx({ college: { ...NIT, departments: ["CSE"] } }));
  assert.equal(o.valid[0].department, "CSE");
  assert.deepEqual(o.newBranches, []);
});
test("a branch or batch over 60 characters is rejected and adds nothing", () => {
  const o = validateStudentRows([r(2, { department: "x".repeat(61) }), r(3, { "roll number": "102", batch: "y".repeat(61) })], ctx());
  assert.equal(o.rejected[0].reason, "Branch is too long (max 60).");
  assert.equal(o.rejected[1].reason, "Batch is too long (max 60).");
  assert.deepEqual([o.newBranches, o.newBatches], [[], []]);
});
test("duplicate roll in file rejects the second", () => {
  const o = validateStudentRows([r(2, {}), r(3, { name: "Other One", "roll number": " 101 " })], ctx());
  assert.equal(o.valid.length, 1);
  assert.equal(o.rejected[0].row, 3);
});
test("email used by another user is rejected, by the same student is not", () => {
  const inUse = new Map([["a@x.edu", "u-999"], ["b@x.edu", "u-101"]]);
  const k = known(stu("u-101", "c-nit", "101", "NIT-101"));
  assert.equal(validateStudentRows([r(2, { email: "A@x.edu" })], ctx({ emailsInUse: inUse, ...k })).rejected.length, 1);
  assert.equal(validateStudentRows([r(2, { email: "b@x.edu" })], ctx({ emailsInUse: inUse, ...k })).valid.length, 1);
});
test("duplicate email within the file rejects the second", () => {
  const o = validateStudentRows([r(2, { email: "a@x.edu" }), r(3, { "roll number": "102", email: "A@x.edu" })], ctx());
  assert.deepEqual(o.rejected.map((x) => x.row), [3]);
});
test("missing name or roll is rejected", () => {
  const o = validateStudentRows([r(2, { name: "" }), r(3, { "roll number": "" })], ctx());
  assert.equal(o.rejected.length, 2);
});
test("roll number containing @ is rejected", () => {
  assert.equal(validateStudentRows([r(2, { "roll number": "a@b" })], ctx()).rejected.length, 1);
});
test("invalid email is rejected", () => {
  const o = validateStudentRows([r(2, { email: "nope" })], ctx());
  assert.equal(o.rejected.length, 1);
});
test("20 rows without email are accepted; existing students are flagged", () => {
  const rows = Array.from({ length: 20 }, (_, i) => r(i + 2, { name: `Student ${i}`, "roll number": String(i + 1) }));
  const o = validateStudentRows(rows, ctx(known(stu("u-1", "c-nit", "1", "NIT-1"))));
  assert.equal(o.valid.length, 20);
  assert.equal(o.valid[0].userId, "u-1");
  assert.equal(o.valid[1].userId, undefined);
});

/* SPEC §14 re-upload matching: college + stored roll number, never the login ID. */
test("renamed college code: re-upload updates the same students, no duplicates", () => {
  // College c-nit was "OLDNIT" when the student was created; the code is now "NIT".
  const o = validateStudentRows([r(2, { "roll number": " 101 " })], ctx(known(stu("u-1", "c-nit", "101", "OLDNIT-101"))));
  assert.equal(o.valid[0].userId, "u-1");
  assert.equal(o.valid[0].loginId, "NIT-101"); // computed only; the stored ID is never rewritten
});
test("roll numbers match case-insensitively with whitespace collapsed", () => {
  const o = validateStudentRows([r(2, { "roll number": "cse  101" })], ctx(known(stu("u-1", "c-nit", "CSE 101", "NIT-CSE101"))));
  assert.equal(o.valid[0].userId, "u-1");
});
test("new roll 101-2 does not overwrite the backfilled NIT-101-2 of a different student", () => {
  const k = known(stu("u-a", "c-nit", "101", "NIT-101"), stu("u-b", "c-nit", "101", "NIT-101-2"));
  const o = validateStudentRows([r(2, { "roll number": "101-2" })], ctx(k));
  assert.equal(o.valid.length, 0);
  assert.equal(o.rejected[0].reason, ID_IN_USE);
});
test("hyphenated legacy code does not reach across colleges", () => {
  // Legacy college "NIT-K" (c-nitk) holds NIT-K-101; an upload for NIT with roll K-101 computes the same ID.
  const o = validateStudentRows([r(2, { "roll number": "K-101" })], ctx(known(stu("u-k", "c-nitk", "101", "NIT-K-101"))));
  assert.equal(o.valid.length, 0);
  assert.equal(o.rejected[0].reason, ID_IN_USE);
});
test("matchStudent: same college + roll updates; login ID held by anyone else rejects", () => {
  const row = { collegeId: "c-nit", rollNumber: "101", loginId: "NIT-101" };
  const mine = stu("u-1", "c-nit", "101", "NIT-101");
  assert.deepEqual(matchStudent(row, mine, mine), { userId: "u-1" });
  assert.deepEqual(matchStudent(row, undefined, undefined), {});
  assert.deepEqual(matchStudent(row, undefined, stu("u-2", "c-other", "101", "NIT-101")), { conflict: true }); // other college
  assert.deepEqual(matchStudent(row, undefined, stu("u-3", "c-nit", "999", "NIT-101")), { conflict: true }); // other roll
  assert.deepEqual(matchStudent(row, undefined, stu("u-4", null, null, "NIT-101", "SUPER_ADMIN")), { conflict: true }); // non-student
  assert.deepEqual(matchStudent(row, mine, stu("u-5", "c-nit", "7", "NIT-101")), { conflict: true }); // matched, but ID belongs to someone else
  assert.deepEqual(matchStudent(row, stu("u-6", "c-other", "101", "X-101"), undefined), {}); // a student of another college is never matched
});
test("college code rule applies to new or changed codes only", () => {
  assert.ok(collegeCodeOk("NIT-K", "NIT-K")); // unchanged legacy code: contact/name edits allowed
  assert.ok(collegeCodeOk("NIT-K", "nit-k"));
  assert.ok(!collegeCodeOk("NIT-K"));          // new college
  assert.ok(!collegeCodeOk("NIT-J", "NIT-K")); // changed to another hyphenated code
  assert.ok(collegeCodeOk("NITK", "NIT-K"));   // changed to a valid code
});
test("backfill login IDs are fully upper case, so sign-in can find them", () => {
  const f = backfillLoginId("na", null, "clx1abcdefgh");
  assert.deepEqual(f, { id: "NA-CLX1ABCD", fallback: true });
  assert.deepEqual(parseIdentifier("na-clx1abcd"), { loginId: f.id }); // what the candidate types finds the stored ID
  assert.deepEqual(backfillLoginId(null, "101", "clx1abcdefgh"), { id: "NA-CLX1ABCD", fallback: true });
  assert.deepEqual(backfillLoginId(" nit ", " cse 101 ", "x"), { id: "NIT-CSE101", fallback: false });
  assert.deepEqual(backfillLoginId("NIT", "a@b", "clx9zzzzqq"), { id: "NIT-CLX9ZZZZ", fallback: true });
});
test("college codes: no hyphen, 2-12 upper-case alphanumerics", () => {
  for (const ok of ["NIT", "WCAS", "RVU", "AB12CD34EF56"]) assert.ok(COLLEGE_CODE_RE.test(ok), ok);
  for (const bad of ["NIT-K", "N", "nit", "ABCDEFGHIJKLM", "A B", ""]) assert.ok(!COLLEGE_CODE_RE.test(bad), bad);
});
test("College Admin sees a neutral email-collision reason, HR a specific one", () => {
  const inUse = new Map([["a@x.edu", "OTHER-1"]]);
  const hr = validateStudentRows([r(2, { email: "a@x.edu" })], ctx({ emailsInUse: inUse })).rejected[0].reason;
  const ca = validateStudentRows([r(2, { email: "a@x.edu" })], ctx({ revealEmailOwner: false, emailsInUse: inUse })).rejected[0].reason;
  assert.equal(hr, "Email is already used by another account.");
  assert.equal(ca, "This email can't be used.");
});
test("email in-use check is case-insensitive via lower-cased keys", () => {
  assert.equal(validateStudentRows([r(2, { email: "A@X.EDU" })], ctx({ emailsInUse: new Map([["a@x.edu", "OTHER-1"]]) })).rejected.length, 1);
});
test("isUniqueViolation recognises Prisma P2002 only", () => {
  assert.equal(isUniqueViolation({ code: "P2002" }), true);
  assert.equal(isUniqueViolation({ code: "P2025" }), false);
  assert.equal(isUniqueViolation(new Error("x")), false);
  assert.equal(isUniqueViolation(null), false);
});
test("tokenCounterKey depends on the IV, not on token spelling", () => {
  const iv = Buffer.alloc(12, 7);
  const raw = Buffer.concat([Buffer.from([1]), iv, Buffer.alloc(40, 9)]);
  const t = raw.toString("base64url");
  assert.equal(tokenCounterKey(t), iv.toString("hex"));
  assert.equal(tokenCounterKey(t + "="), iv.toString("hex")); // lenient decoding: same key
  assert.equal(tokenCounterKey(t + "\n"), iv.toString("hex"));
  assert.equal(tokenCounterKey("abc"), null);
});
test("generatePassword is 10 chars with no characters spreadsheets or logins mangle", () => {
  for (let i = 0; i < 200; i++) assert.match(generatePassword(), /^[A-Za-z0-9]{10}$/);
});
test("re-upload of a roll differing only by spaces matches the same student", () => {
  assert.equal(collegeRollKey("c1", "CSE 101"), collegeRollKey("c1", "cse101"));
});
