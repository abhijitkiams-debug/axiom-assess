import test from "node:test";
import assert from "node:assert/strict";
import { faceCutOff } from "../../src/lib/face-circle";

// 640x480 frame
test("faceCutOff: a face touching any frame edge is partly out of view", () => {
  assert.equal(faceCutOff({ x: 0, y: 140, w: 150, h: 180 }, 640, 480), true);
  assert.equal(faceCutOff({ x: 500, y: 140, w: 140, h: 180 }, 640, 480), true);
  assert.equal(faceCutOff({ x: 250, y: 0, w: 150, h: 180 }, 640, 480), true);
  assert.equal(faceCutOff({ x: 250, y: 320, w: 150, h: 160 }, 640, 480), true);
});
test("faceCutOff: a face inside the frame is not", () => {
  assert.equal(faceCutOff({ x: 245, y: 150, w: 150, h: 180 }, 640, 480), false);
});
test("faceCutOff: bad frame sizes are not", () => {
  assert.equal(faceCutOff({ x: 0, y: 0, w: 10, h: 10 }, 0, 480), false);
});
