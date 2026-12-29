// time-and-exit release 14: what attendance forms read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { placeFrom, settledAs, timesFrom } from "../../src/lib/attendance/form";

const f = (o: Record<string, string>) => { const x = new FormData(); for (const [k, v] of Object.entries(o)) x.set(k, v); return x; };

test("an Out before the In is on the next day; only real times are read", () => {
  assert.deepEqual(timesFrom(f({ inAt: "09:30", outAt: "18:00" })), { inAt: 570, outAt: 1080 });
  assert.deepEqual(timesFrom(f({ inAt: "22:00", outAt: "06:00:00" })), { inAt: 1320, outAt: 1800 });
  for (const inAt of ["", "24:00", "9:30", "09:60", "nine"]) assert.throws(() => timesFrom(f({ inAt, outAt: "18:00" })), /time in/, inAt);
});

test("a day is settled as a part of a day or by its times", () => {
  assert.deepEqual(settledAs(f({ as: "50" })), { amount: 50 });
  assert.deepEqual(settledAs(f({ as: "times", inAt: "09:00", outAt: "17:00" })), { inAt: 540, outAt: 1020 });
  for (const as of ["", "half", "-50"]) assert.throws(() => settledAs(f({ as })), /Choose how/, as);
});

test("a place is two numbers, as maps copy them", () => {
  for (const place of ["12.9716, 77.5946", "12.9716 77.5946", "12.9716,77.5946"]) assert.deepEqual(placeFrom(f({ place })), { lat: 12.9716, lng: 77.5946 });
  assert.deepEqual(placeFrom(f({ place: "-33.8, -151" })), { lat: -33.8, lng: -151 });
  for (const place of ["", "Pune", "12.9", "12.9° N, 77.5° E"]) assert.throws(() => placeFrom(f({ place })), place);
});
