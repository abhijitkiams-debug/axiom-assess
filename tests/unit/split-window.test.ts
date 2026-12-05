import test from "node:test";
import assert from "node:assert/strict";
import { isSplitWindow } from "../../src/lib/split-window";

// specs/bugs/split-screen-half-face: window narrower than 85% of the screen = split.
test("isSplitWindow: half-width window is split", () => {
  assert.equal(isSplitWindow(960, 1920), true);
  assert.equal(isSplitWindow(1500, 1920), true);
});
test("isSplitWindow: full or nearly full window is not", () => {
  assert.equal(isSplitWindow(1920, 1920), false);
  assert.equal(isSplitWindow(1680, 1920), false);
});
test("isSplitWindow: bad sizes are not split", () => {
  for (const [w, s] of [[0, 1920], [960, 0], [NaN, 1920]]) assert.equal(isSplitWindow(w, s), false);
});
