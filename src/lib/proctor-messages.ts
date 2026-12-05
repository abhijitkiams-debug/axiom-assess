// Candidate-facing proctoring copy (spec BR-003, FR-003, FR-006). Pure, no browser APIs.
import type { ProctorEventType } from "./proctor-client";

const CAMERA_OR_MIC = "Your camera or microphone stopped. This is recorded.";

export const BANNER: Record<ProctorEventType | "FACE_DETECTION_UNAVAILABLE", string> = {
  NO_FACE: "We can't see your face. Move back into the camera view.",
  MULTIPLE_FACES: "More than one person is in view. Only you should be visible.",
  CAMERA_BLOCKED: "Your camera looks covered or too dark.",
  CAMERA_LOST: CAMERA_OR_MIC,
  MIC_LOST: CAMERA_OR_MIC,
  NOISE: "We're picking up sound. Please keep quiet.",
  NOISE_SUSTAINED: "Sustained talking or noise is recorded and counts toward ending your test.",
  LOOK_AWAY: "Keep your whole face in the camera view.",
  FACE_DETECTION_UNAVAILABLE: "Face detection stopped working. Your session is still recorded.",
};

export const FACE_DETECTION_MISSING_PRECHECK = "Face detection isn't available in this browser. Reload the page or use the latest Chrome or Edge.";

export function tabWarning(n: 1 | 2): { title: string; body: string } {
  return n === 1
    ? { title: "Warning 1 of 2", body: "Leaving the test or splitting the screen is not allowed. A third time ends your test." }
    : { title: "Warning 2 of 2", body: "One more time and your test ends." };
}
