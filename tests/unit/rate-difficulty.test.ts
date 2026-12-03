import test from "node:test";
import assert from "node:assert/strict";
import { rateWith, parseRatings } from "../../src/lib/ai-provider";

const q = (n: number) => Array.from({ length: n }, (_, i) => ({ stem: `Q${i}`, options: ["x", "y"], answer: "A" }));

test("parseRatings keeps integers 1-5 only; missing, out-of-range and non-integer are null", () => {
  const t = '{"ratings":[{"i":0,"d":2},{"i":1,"d":7},{"i":2,"d":3.5},{"i":3,"d":"4"}]}';
  assert.deepEqual(parseRatings(t, 5), [2, null, null, null, null]);
  assert.deepEqual(parseRatings("garbage", 2), [null, null]);
  assert.deepEqual(parseRatings("```json\n" + '{"ratings":[{"i":1,"d":5}]}' + "\n```", 2), [null, 5]);
});
test("rateWith: question text only in the user prompt; batches of 25", async () => {
  const calls: { system: string; prompt: string }[] = [];
  const out = await rateWith(async (a) => {
    calls.push(a);
    const n = (JSON.parse(a.prompt.slice(a.prompt.indexOf("["))) as unknown[]).length;
    return JSON.stringify({ ratings: Array.from({ length: n }, (_, i) => ({ i, d: 4 })) });
  }, q(30));
  assert.equal(calls.length, 2);
  assert.equal(out.length, 30);
  assert.ok(out.every((d) => d === 4));
  assert.ok(calls.every((c) => !c.system.includes("Q0") && c.prompt.includes("Q")));
});
test("rateWith: options are labelled A..E so the lettered answer is unambiguous", async () => {
  let prompt = "";
  let retries: number | undefined;
  await rateWith(async (a) => { prompt = a.prompt; retries = a.maxRetries; return null; }, q(1));
  assert.ok(prompt.includes("A) x") && prompt.includes("B) y"));
  assert.equal(retries, 0); // no SDK retries, so the total deadline is a hard cap
});
test("rateWith: past the total deadline, remaining rows stay null and no more calls are made", async () => {
  let t = 0;
  let calls = 0;
  const out = await rateWith(async (a) => {
    calls++;
    assert.ok(a.timeoutMs! > 0 && a.timeoutMs! <= 30_000);
    t += 10_000; // each call uses 10 s of the 90 s budget
    return JSON.stringify({ ratings: Array.from({ length: 25 }, (_, i) => ({ i, d: 2 })) });
  }, q(25 * 12), 90_000, () => t);
  assert.equal(calls, 9); // the 10th call would start at t=90 s, the deadline
  assert.equal(out.filter((d) => d === 2).length, 225);
  assert.equal(out.filter((d) => d === null).length, 75);
});
test("rateWith: a failed or throwing completion gives null for that batch only", async () => {
  let n = 0;
  const out = await rateWith(async () => {
    n++;
    if (n === 1) return null;
    return JSON.stringify({ ratings: [{ i: 0, d: 2 }] });
  }, q(26));
  assert.equal(out.length, 26);
  assert.ok(out.slice(0, 25).every((d) => d === null));
  assert.equal(out[25], 2);
  const thrown = await rateWith(async () => { throw new Error("boom"); }, q(3));
  assert.deepEqual(thrown, [null, null, null]);
});
