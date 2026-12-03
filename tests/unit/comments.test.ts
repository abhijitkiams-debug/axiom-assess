import test from "node:test";
import assert from "node:assert/strict";
import { canDeleteComment, canEditComment, COMMENT_MAX, EDIT_WINDOW_MS } from "../../src/lib/comments";

const t0 = new Date("2026-01-01T10:00:00Z");
const at = (ms: number) => new Date(t0.getTime() + ms);
const c = (over: Partial<{ authorId: string | null; deletedAt: Date | null }> = {}) => ({ authorId: "a1", createdAt: t0, deletedAt: null, ...over });

test("constants", () => {
  assert.equal(COMMENT_MAX, 2000);
  assert.equal(EDIT_WINDOW_MS, 15 * 60 * 1000);
});

test("author may edit at 14:59, not at exactly 15:00", () => {
  assert.equal(canEditComment(c(), { id: "a1" }, at(EDIT_WINDOW_MS - 1000)), true);
  assert.equal(canEditComment(c(), { id: "a1" }, at(EDIT_WINDOW_MS)), false);
});

test("non-author and former-user comments cannot be edited", () => {
  assert.equal(canEditComment(c(), { id: "a2" }, at(1000)), false);
  assert.equal(canEditComment(c({ authorId: null }), { id: "a1" }, at(1000)), false);
});

test("deleted comment can be neither edited nor deleted", () => {
  const d = c({ deletedAt: at(500) });
  assert.equal(canEditComment(d, { id: "a1" }, at(1000)), false);
  assert.equal(canDeleteComment(d, { id: "a1", role: "HR" }, at(1000)), false);
  assert.equal(canDeleteComment(d, { id: "x", role: "HR" }, at(1000)), false);
});

test("HR can delete after 30 min; a VIEWER or non-author interviewer cannot", () => {
  const late = at(30 * 60 * 1000);
  assert.equal(canDeleteComment(c(), { id: "hr", role: "HR" }, late), true);
  assert.equal(canDeleteComment(c(), { id: "v", role: "VIEWER" }, late), false);
  assert.equal(canDeleteComment(c(), { id: "i", role: "INTERVIEWER" }, late), false);
});

test("author can delete inside the window, not after (unless hiring admin)", () => {
  assert.equal(canDeleteComment(c(), { id: "a1", role: "INTERVIEWER" }, at(1000)), true);
  assert.equal(canDeleteComment(c(), { id: "a1", role: "INTERVIEWER" }, at(EDIT_WINDOW_MS)), false);
});
