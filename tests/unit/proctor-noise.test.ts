import test from "node:test";
import assert from "node:assert/strict";
import { initialNoise, stepNoise, type NoiseState } from "../../src/lib/proctor-noise";

/** Feed a pattern ("L" loud, "." quiet); returns 1-based tick numbers per flag. */
function run(pattern: string) {
  let s = initialNoise();
  const out = { NOISE: [] as number[], NOISE_SUSTAINED: [] as number[] };
  [...pattern].forEach((c, i) => {
    const r = stepNoise(s, c === "L");
    s = r.s;
    if (r.flag) out[r.flag].push(i + 1);
  });
  return out;
}
const L = (n: number) => "L".repeat(n);
const Q = (n: number) => ".".repeat(n);

test("12 loud ticks raise NOISE at tick 12", () => {
  const r = run(L(12));
  assert.deepEqual(r.NOISE, [12]);
  assert.deepEqual(r.NOISE_SUSTAINED, []);
});

test("39 loud ticks give no NOISE_SUSTAINED", () => {
  assert.deepEqual(run(L(39)).NOISE_SUSTAINED, []);
});

test("40 loud ticks give exactly one NOISE_SUSTAINED at tick 40", () => {
  assert.deepEqual(run(L(40)).NOISE_SUSTAINED, [40]);
});

test("same-tick precedence: NOISE_SUSTAINED wins and the NOISE streak still resets", () => {
  // Tick 40: run=40 (24+4 quiet+12) and streak=12 (quiet ticks leave it at 0) -> both due.
  const r = run(L(24) + Q(4) + L(12));
  assert.deepEqual(r.NOISE_SUSTAINED, [40]);
  assert.deepEqual(r.NOISE, [12, 24]); // the tick-40 NOISE is dropped
  // 12 more loud ticks: next NOISE is exactly 12 after tick 40 -> streak was reset.
  const r2 = run(L(24) + Q(4) + L(24));
  assert.deepEqual(r2.NOISE, [12, 24, 52]);
  assert.deepEqual(r2.NOISE_SUSTAINED, [40]);
});

test("80 loud ticks give two NOISE_SUSTAINED", () => {
  assert.deepEqual(run(L(80)).NOISE_SUSTAINED, [40, 80]);
});

test("20 loud, 2 quiet, 20 loud give exactly one NOISE_SUSTAINED", () => {
  assert.equal(run(L(20) + Q(2) + L(20)).NOISE_SUSTAINED.length, 1);
});

test("20 loud, 8 quiet, 20 loud give none", () => {
  assert.deepEqual(run(L(20) + Q(8) + L(20)).NOISE_SUSTAINED, []);
});

test("4 quiet ticks keep the run, the 5th resets it", () => {
  assert.equal(run(L(10) + Q(4) + L(26)).NOISE_SUSTAINED.length, 1); // 40 ticks total
  assert.equal(run(L(10) + Q(5) + L(30)).NOISE_SUSTAINED.length, 0);
});

test("alternating loud/quiet never resets the run and never fires NOISE", () => {
  // 200 ticks: run never resets (max 1 quiet in a row) -> sustained at 40,80,120,160,200.
  const r = run("L.".repeat(100));
  assert.deepEqual(r.NOISE_SUSTAINED, [40, 80, 120, 160, 200]);
  assert.deepEqual(r.NOISE, []);
});

test("stepNoise never mutates its input", () => {
  const s = Object.freeze(initialNoise()) as NoiseState;
  let cur: NoiseState = s;
  for (let i = 0; i < 100; i++) {
    cur = stepNoise(cur, i % 7 !== 0).s;
    Object.freeze(cur);
  }
  assert.deepEqual(s, initialNoise());
});
