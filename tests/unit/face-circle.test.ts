import test from "node:test";
import assert from "node:assert/strict";
import { faceInCircle } from "../../src/lib/face-circle";

// 640x480 frame: the guide circle is centred, diameter 60% of the height (288 px).
test("faceInCircle: a centred face that fills the circle is in", () => {
  assert.equal(faceInCircle({ x: 220, y: 140, w: 200, h: 200 }, 640, 480), true);
});
test("faceInCircle: a face at the edge is out", () => {
  assert.equal(faceInCircle({ x: 20, y: 140, w: 200, h: 200 }, 640, 480), false);
});
test("faceInCircle: a face too far away (small) is out", () => {
  assert.equal(faceInCircle({ x: 300, y: 220, w: 40, h: 40 }, 640, 480), false);
});
test("faceInCircle: a face far too close (bigger than the circle) is out", () => {
  assert.equal(faceInCircle({ x: 20, y: 0, w: 600, h: 480 }, 640, 480), false);
});
test("faceInCircle: widescreen frame uses the visible 4:3 centre", () => {
  // 1280x720: preview shows the centre 960x720, circle diameter 432 px.
  assert.equal(faceInCircle({ x: 500, y: 220, w: 280, h: 280 }, 1280, 720), true);
  assert.equal(faceInCircle({ x: 180, y: 220, w: 280, h: 280 }, 1280, 720), false);
});
test("faceInCircle: bad frame sizes are out", () => {
  for (const [w, h] of [[0, 480], [640, 0], [NaN, 480]]) assert.equal(faceInCircle({ x: 0, y: 0, w: 10, h: 10 }, w, h), false);
});
