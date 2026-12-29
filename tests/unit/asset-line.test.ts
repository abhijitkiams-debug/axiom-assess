// run-the-day task 9: an item's line, without a database. AC-B1, AC-B2, FR-B3, FR-B6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { holdings, next, type AssetState, type Now, type Step } from "../../src/lib/desks/line";

const at = (state: AssetState, holderId: string | null = null, step: Step = "GIVEN", on = "2026-03-10"): Now => ({ state, holderId, step, on });
const on = "2026-03-10";
const to = (now: Now | null, step: Step, holderId?: string) => { const r = next(now, step, { holderId, on }); return "why" in r ? "no" : `${r.state} ${r.holderId ?? "-"}`; };

test("the steps an item can take, and no others", () => {
  const all: Step[] = ["ADDED", "GIVEN", "CONFIRMED", "NOT_RECEIVED", "DAMAGED", "KEPT", "RETURNED", "LOST", "FOUND", "REPAIR", "REPAIRED", "RETIRED"];
  const can = (now: Now | null) => Object.fromEntries(all.map((s) => [s, to(now, s, "m")]).filter(([, r]) => r !== "no"));
  assert.deepEqual(can(null), { ADDED: "STOCK -" });
  assert.deepEqual(can(at("STOCK")), { GIVEN: "WITH m", REPAIR: "REPAIR -", RETIRED: "RETIRED -" });
  assert.deepEqual(can(at("WITH", "a")), { CONFIRMED: "WITH a", NOT_RECEIVED: "NOT_RECEIVED a", DAMAGED: "WITH a", RETURNED: "STOCK -", LOST: "LOST a" }, "given, not confirmed");
  assert.deepEqual(can(at("WITH", "a", "CONFIRMED")), { DAMAGED: "WITH a", RETURNED: "STOCK -", LOST: "LOST a" }, "who said they have it can't say they never got it");
  assert.deepEqual(can(at("WITH", "a", "DAMAGED")), { DAMAGED: "WITH a", KEPT: "WITH a", RETURNED: "STOCK -", LOST: "LOST a" }, "the desk may leave it with them");
  assert.deepEqual(can(at("NOT_RECEIVED", "a")), { RETURNED: "STOCK -", LOST: "LOST a" }, "the desk settles it");
  assert.deepEqual(can(at("LOST", "a")), { FOUND: "STOCK -", RETIRED: "RETIRED -" });
  assert.deepEqual(can(at("REPAIR")), { REPAIRED: "STOCK -", RETIRED: "RETIRED -" });
  assert.deepEqual(can(at("RETIRED")), {});
});

test("why not is said in words, and giving needs someone", () => {
  assert.deepEqual(next(at("WITH", "a"), "GIVEN", { holderId: "b", on }), { why: "Someone has this item. It goes back to stock before it goes to someone else." });
  assert.deepEqual(next(at("STOCK"), "GIVEN", { on }), { why: "Choose who gets it." });
});

test("a day may be past, but not before the entry before it", () => {
  assert.ok("state" in next(at("STOCK"), "GIVEN", { holderId: "b", on: "2026-03-10" }));
  assert.deepEqual(next(at("STOCK"), "GIVEN", { holderId: "b", on: "2026-03-09" }), { why: "The last entry is of 10 Mar 2026. Choose that day or a later one." });
});

test("who had it, from when until when (AC-B2)", () => {
  const e = (step: Step, state: AssetState, holderId: string | null, on: string, condition: string | null = null) => ({ step, state, holderId, on, condition });
  assert.deepEqual(holdings([
    e("ADDED", "STOCK", null, "2026-01-01"), e("GIVEN", "WITH", "a", "2026-01-05"), e("CONFIRMED", "WITH", "a", "2026-01-06"), e("RETURNED", "STOCK", null, "2026-02-10", "GOOD"),
    e("REPAIR", "REPAIR", null, "2026-02-11"), e("REPAIRED", "STOCK", null, "2026-02-20"),
    e("GIVEN", "WITH", "b", "2026-03-01"), e("DAMAGED", "WITH", "b", "2026-03-03"), e("LOST", "LOST", "b", "2026-03-20"), e("FOUND", "STOCK", null, "2026-04-01"),
    e("GIVEN", "WITH", "a", "2026-04-02"), e("NOT_RECEIVED", "NOT_RECEIVED", "a", "2026-04-03"), e("RETURNED", "STOCK", null, "2026-04-04"), e("GIVEN", "WITH", "a", "2026-04-04"),
  ]), [
    { holderId: "a", from: "2026-01-05", until: "2026-02-10", end: "RETURNED", condition: "GOOD" },
    { holderId: "b", from: "2026-03-01", until: "2026-03-20", end: "LOST", condition: null },
    { holderId: "a", from: "2026-04-02", until: "2026-04-03", end: "NOT_RECEIVED", condition: null },
    { holderId: "a", from: "2026-04-04", until: null, end: null, condition: null },
  ]);
});
