import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENT_RULES, STRIKE_TYPES, TAB_SWITCH_LIMIT, tabSwitchOutcome } from "../../src/lib/engine/config";

test("tabSwitchOutcome warns on switches 1 and 2", () => {
  assert.deepEqual(tabSwitchOutcome(1), { terminate: false, warning: 1 });
  assert.deepEqual(tabSwitchOutcome(2), { terminate: false, warning: 2 });
});

test("tabSwitchOutcome terminates at the limit and above", () => {
  assert.equal(TAB_SWITCH_LIMIT, 3);
  assert.deepEqual(tabSwitchOutcome(3), { terminate: true, warning: null });
  assert.deepEqual(tabSwitchOutcome(5), { terminate: true, warning: null });
});

test("tabSwitchOutcome gives nothing for zero", () => {
  assert.deepEqual(tabSwitchOutcome(0), { terminate: false, warning: null });
});

test("new proctoring event rules exist", () => {
  assert.deepEqual(EVENT_RULES.NOISE_SUSTAINED, { severity: "MEDIUM", penalty: 5, label: "Sustained speech or noise for 10+ seconds" });
  assert.deepEqual(EVENT_RULES.FACE_DETECTION_UNAVAILABLE, { severity: "HIGH", penalty: 10, label: "Face detection unavailable during the test" });
});

// specs/bugs/split-screen-half-face
test("a split window counts in the same strike counter as leaving the tab", () => {
  assert.deepEqual([...STRIKE_TYPES].sort(), ["TAB_HIDDEN", "WINDOW_SPLIT"]);
  assert.equal(EVENT_RULES.WINDOW_SPLIT.severity, "MEDIUM");
});
test("a face partly out of view counts toward ending the test", () => {
  assert.equal(EVENT_RULES.LOOK_AWAY.severity, "MEDIUM");
});
