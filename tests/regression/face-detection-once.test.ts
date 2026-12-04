// Regression for proctoring-gates REVIEW F-1: a reload must not record FACE_DETECTION_UNAVAILABLE again (FR-004 "recorded once").
import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldRecordEvent } from "../../src/lib/engine/config";

test("FACE_DETECTION_UNAVAILABLE is recorded only once per attempt", () => {
  assert.equal(shouldRecordEvent("FACE_DETECTION_UNAVAILABLE", 0), true);
  assert.equal(shouldRecordEvent("FACE_DETECTION_UNAVAILABLE", 1), false);
  assert.equal(shouldRecordEvent("FACE_DETECTION_UNAVAILABLE", 4), false);
});

test("other events still record every time", () => {
  assert.equal(shouldRecordEvent("MULTIPLE_FACES", 3), true);
  assert.equal(shouldRecordEvent("TAB_HIDDEN", 2), true);
  assert.equal(shouldRecordEvent("NOISE_SUSTAINED", 11), true);
});
