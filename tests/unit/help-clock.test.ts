// run-the-day task 15: when an answer is due. FR-C6, AC-C2. 2026-12-25 is a Friday and a holiday here; the week is Monday to Friday.
import { test } from "node:test";
import assert from "node:assert/strict";
import { closing, dueDay, waitsOf } from "../../src/lib/desks/clock";
import { calendar, OFFICE_WEEK } from "../../src/lib/time/calendar";

const cal = (...holidays: string[]) => calendar(() => OFFICE_WEEK, (d) => (holidays.includes(d) ? "Holiday" : undefined), "2026-11-01", "2027-02-28");
const due = (asked: string, n: number, waits: { from: string; to: string | null }[] = [], days = cal()) => dueDay({ asked, n, days, waits });

test("working days are counted from the day after it was asked", () => {
  assert.equal(due("2026-12-01", 1), "2026-12-02");
  assert.equal(due("2026-12-01", 2), "2026-12-03");
});
test("a weekend doesn't count, also when it was asked on one", () => {
  assert.equal(due("2026-12-03", 2), "2026-12-07", "Thursday and two days is Monday");
  assert.equal(due("2026-12-04", 1), "2026-12-07");
  assert.equal(due("2026-12-05", 1), "2026-12-07", "asked on a Saturday");
});
test("a holiday doesn't count, and one added later moves the day", () => {
  assert.equal(due("2026-12-24", 1), "2026-12-25");
  assert.equal(due("2026-12-24", 1, [], cal("2026-12-25")), "2026-12-28");
  assert.equal(due("2026-12-24", 1, [], cal("2026-12-25", "2026-12-28")), "2026-12-29");
});
test("asked back on its last day and answered on a weekend, it is due the next working day", () => {
  assert.equal(due("2026-12-07", 1, [{ from: "2026-12-08", to: "2026-12-12" }]), "2026-12-14");
  assert.equal(due("2026-12-07", 1, [{ from: "2026-12-08", to: "2026-12-12" }, { from: "2026-12-12", to: "2026-12-16" }]), "2026-12-16", "and asked again before that day came");
  assert.deepEqual(closing({ asked: "2026-12-07", n: 1, days: cal(), waits: [{ from: "2026-12-08", to: "2026-12-12" }] }, "2026-12-14"), { took: 2, late: false });
});
test("while it waits for the person nothing is due", () => assert.equal(due("2026-12-01", 2, [{ from: "2026-12-02", to: null }]), null));
test("days spent waiting for the person don't count, twice over too", () => {
  // Asked Tuesday 1st, two days. Wednesday counts; waits from Wednesday until Monday; Tuesday is the second.
  assert.equal(due("2026-12-01", 2, [{ from: "2026-12-02", to: "2026-12-07" }]), "2026-12-08");
  assert.equal(due("2026-12-01", 3, [{ from: "2026-12-02", to: "2026-12-07" }, { from: "2026-12-08", to: "2026-12-10" }]), "2026-12-11");
});
test("an answer from the person on the same day takes nothing off", () => assert.equal(due("2026-12-01", 2, [{ from: "2026-12-02", to: "2026-12-02" }]), "2026-12-03"));
test("asked and waiting from the first day on, the whole time is left once they answer", () => assert.equal(due("2026-12-01", 2, [{ from: "2026-12-01", to: "2026-12-04" }]), "2026-12-08"));
test("asked back on the last day is in time: it is due the day they answer, not already late", () =>
  assert.equal(due("2026-12-01", 1, [{ from: "2026-12-02", to: "2026-12-07" }]), "2026-12-07"));
test("opened again it has a new clock; what it waited before is over", () => assert.equal(due("2026-12-10", 2, [{ from: "2026-12-02", to: "2026-12-07" }]), "2026-12-14"));

test("closing says how many working days it took, and whether that was in time", () => {
  const x = { asked: "2026-12-01", n: 2, days: cal(), waits: [{ from: "2026-12-02", to: "2026-12-07" }] };
  assert.deepEqual(closing(x, "2026-12-08"), { took: 2, late: false });
  assert.deepEqual(closing(x, "2026-12-09"), { took: 3, late: true });
  assert.deepEqual(closing({ ...x, waits: [] }, "2026-12-01"), { took: 0, late: false }, "the same day");
  assert.deepEqual(closing({ ...x, waits: [] }, "2026-12-05"), { took: 3, late: true }, "Saturday, due Thursday");
  assert.deepEqual(closing({ ...x, asked: "2026-12-02", waits: [] }, "2026-12-05"), { took: 2, late: true }, "Friday was the last day; the due day the page showed decides");
});
test("closed while it waited for the person, that time doesn't count", () =>
  assert.deepEqual(closing({ asked: "2026-12-01", n: 1, days: cal(), waits: [{ from: "2026-12-02", to: null }] }, "2026-12-20"), { took: 1, late: false }));

test("waiting begins with the desk's question and ends when the person says something, or it is closed", () => {
  const e = (step: string, on: string) => ({ step, on });
  assert.deepEqual(waitsOf([e("ASKED", "2026-12-01"), e("WAIT", "2026-12-02"), e("NOTE", "2026-12-03"), e("HANDED", "2026-12-04"), e("SAID", "2026-12-07"), e("WAIT", "2026-12-08")]),
    [{ from: "2026-12-02", to: "2026-12-07" }, { from: "2026-12-08", to: null }]);
  assert.deepEqual(waitsOf([e("WAIT", "2026-12-02"), e("WAIT", "2026-12-04"), e("ANSWER", "2026-12-07"), e("REOPENED", "2026-12-08")]), [{ from: "2026-12-02", to: "2026-12-07" }], "asked twice is one wait");
  assert.deepEqual(waitsOf([e("WAIT", "2026-12-02"), e("REPLY", "2026-12-04")]), [{ from: "2026-12-02", to: "2026-12-04" }], "the desk went on without them");
});
