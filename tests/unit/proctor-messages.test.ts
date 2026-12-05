import test from "node:test";
import assert from "node:assert/strict";
import { BANNER, tabWarning, FACE_DETECTION_MISSING_PRECHECK } from "../../src/lib/proctor-messages";
import type { ProctorEventType } from "../../src/lib/proctor-client";

// Record forces a compile-time entry for every ProctorEventType.
const CLIENT_TYPES: Record<ProctorEventType, true> = { NO_FACE: true, MULTIPLE_FACES: true, CAMERA_BLOCKED: true, CAMERA_LOST: true, MIC_LOST: true, NOISE: true, NOISE_SUSTAINED: true, LOOK_AWAY: true };

test("BANNER copy is pinned to BR-003", () => {
  assert.deepEqual(BANNER, {
    NO_FACE: "We can't see your face. Move back into the camera view.",
    MULTIPLE_FACES: "More than one person is in view. Only you should be visible.",
    CAMERA_BLOCKED: "Your camera looks covered or too dark.",
    CAMERA_LOST: "Your camera or microphone stopped. This is recorded.",
    MIC_LOST: "Your camera or microphone stopped. This is recorded.",
    NOISE: "We're picking up sound. Please keep quiet.",
    NOISE_SUSTAINED: "Sustained talking or noise is recorded and counts toward ending your test.",
    LOOK_AWAY: "Keep your whole face in the camera view.",
    FACE_DETECTION_UNAVAILABLE: "Face detection stopped working. Your session is still recorded.",
  });
});

test("BANNER covers every client-raised flag type", () => {
  for (const t of Object.keys(CLIENT_TYPES)) assert.ok(BANNER[t as keyof typeof BANNER],`missing banner for ${t}`);
});

test("tabWarning copy is pinned to FR-006", () => {
  assert.deepEqual(tabWarning(1), { title: "Warning 1 of 2", body: "Leaving the test or splitting the screen is not allowed. A third time ends your test." });
  assert.deepEqual(tabWarning(2), { title: "Warning 2 of 2", body: "One more time and your test ends." });
});

test("pre-check message is pinned to FR-003", () => {
  assert.equal(FACE_DETECTION_MISSING_PRECHECK, "Face detection isn't available in this browser. Reload the page or use the latest Chrome or Edge.");
});
