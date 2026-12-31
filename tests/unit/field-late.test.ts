// field-hiring section 5, AC-4: late in the working days of a mandate, without the days it was on hold.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lateIn } from "../../src/lib/field/stage";
import { calendar, OFFICE_WEEK } from "../../src/lib/time/calendar";

// 2026-12-25, a Friday, is a holiday.
const days = calendar(() => OFFICE_WEEK, (d) => (d === "2026-12-25" ? "Christmas" : undefined), "2026-12-01", "2027-01-31");
const late = (x: Partial<Parameters<typeof lateIn>[0]>) => lateIn({ stage: "SOURCING", since: "2026-12-21", days, holds: [], limit: 3, until: null, today: "2026-12-24", ...x });

test("three working days are allowed: the day it began doesn't count, weekends and holidays don't either", () => {
  assert.equal(late({}), 0, "Tuesday, Wednesday and Thursday");
  assert.equal(late({ today: "2026-12-27" }), 0, "a holiday and a weekend later");
  assert.equal(late({ today: "2026-12-28" }), 1);
  assert.equal(late({ today: "2026-12-29" }), 2);
  assert.equal(late({ since: "2026-12-19", today: "2026-12-23" }), 0, "added on a Saturday");
  assert.equal(late({ since: "2026-12-19", today: "2026-12-24" }), 1);
});

test("days on hold don't count, the day it is lifted does", () => {
  assert.equal(late({ holds: [{ from: "2026-12-22", to: "2026-12-24" }], today: "2026-12-29" }), 0);
  assert.equal(late({ holds: [{ from: "2026-12-22", to: "2026-12-24" }], today: "2026-12-30" }), 1);
  assert.equal(late({ holds: [{ from: "2026-12-22", to: "2026-12-23" }, { from: "2026-12-24", to: "2026-12-29" }], today: "2026-12-30" }), 0, "two holds");
  assert.equal(late({ holds: [{ from: "2026-12-26", to: "2026-12-27" }], today: "2026-12-28" }), 1, "a hold inside a weekend changes nothing");
  assert.equal(late({ holds: [{ from: "2026-12-23", to: null }], today: "2027-01-20" }), 0, "still on hold");
  assert.equal(late({ holds: [{ from: "2026-12-22", to: "2026-12-22" }], today: "2026-12-28" }), 1, "lifted the same day");
});

test("more time holds until its last day, and the day after it is as late as ever", () => {
  assert.equal(late({ until: "2026-12-30", today: "2026-12-30" }), 0);
  assert.equal(late({ until: "2026-12-30", today: "2026-12-31" }), 4);
});

test("whoever is done or out is never late", () => {
  for (const stage of ["DONE", "OUT"] as const) assert.equal(late({ stage, today: "2027-01-31" }), 0);
});
