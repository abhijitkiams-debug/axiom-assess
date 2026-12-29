// time-and-exit task 3 (AC-A2, FR-A6): what is given, when, and what is left on any date. Amounts are hundredths of a day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { balanceOn, leaveYears, project, take, type Entry, type Person, type Policy, type Rule } from "../../src/lib/leave/balance";

const rule = (typeId: string, x: Partial<Rule>): Rule => ({ id: `${typeId}-rule`, typeId, startsOn: "2000-01-01", offered: true, give: "YEARLY", days: 0, workedPer: null, workedAfter: null, carry: 0, rest: "LAPSE", lapseDays: null, forWorking: false, ...x });
const policy = (rules: Rule[], x: Partial<Policy> = {}): Policy => ({ id: "p", yearMonth: 1, rules, ...x });
const P = policy([rule("casual", { days: 800 }), rule("earned", { give: "MONTHLY", days: 1800, carry: 4500, rest: "ENCASH" }), rule("unpaid", { give: "NONE" }), rule("lieu", { give: "HAND" })]);
const who = (x: Partial<Person> = {}): Person => ({ joinedOn: "2023-01-01", lastDay: null, spell: 1, spans: [{ from: "2027-01-01", policy: P }], worked: () => 0, ...x });
const on = (p: Person, entries: Entry[], day: string, type: string) => balanceOn(p, entries, day).get(type) ?? 0;
const e = (x: Partial<Entry>): Entry => ({ typeId: "earned", year: "2027-01-01", amount: 0, kind: "TAKEN", on: "2027-01-01", lapsesOn: null, key: null, ...x });
/** What the hourly job would write by `day`, given what is there. */
const write = (p: Person, have: Entry[], day: string) => [...have, ...project(p, have, day).filter((x) => x.made === "write").map((x) => ({ ...x, made: undefined }))];

test("yearly comes on the first day, monthly on the first of each month", () => {
  assert.equal(on(who(), [], "2027-01-01", "casual"), 800);
  assert.equal(on(who(), [], "2027-01-31", "earned"), 150);
  assert.equal(on(who(), [], "2027-02-01", "earned"), 300);
  assert.equal(on(who(), [], "2027-12-31", "earned"), 1800);
  assert.equal(on(who(), [], "2027-12-31", "unpaid"), 0);
});

test("a year that doesn't divide by twelve still adds up exactly", () => {
  const p = who({ spans: [{ from: "2027-01-01", policy: policy([rule("earned", { give: "MONTHLY", days: 2000 })]) }] });
  assert.deepEqual([1, 2, 3, 12].map((m) => on(p, [], `2027-${String(m).padStart(2, "0")}-15`, "earned")), [167, 333, 500, 2000]);
});

test("joining on 17 March gives a fair share, to half a day", () => {
  const p = who({ joinedOn: "2027-03-17", spans: [{ from: "2027-03-17", policy: P }] });
  assert.equal(on(p, [], "2027-03-16", "casual"), 0);
  assert.equal(on(p, [], "2027-03-17", "casual"), 650, "290 of 365 days of 8");
  assert.equal(on(p, [], "2027-03-17", "earned"), 50, "15 of 31 days of 1.5");
  assert.equal(on(p, [], "2027-04-01", "earned"), 200);
});

test("leaving on 10 June takes back what was not earned, on the last day, and cancelling gives it back", () => {
  const stay = write(who(), [], "2027-06-01"), leaver = who({ lastDay: "2027-06-10" });
  assert.equal(on(leaver, stay, "2027-06-09", "casual"), 800);
  assert.equal(on(leaver, stay, "2027-06-10", "casual"), 350, "204 of 365 days go back");
  assert.equal(on(leaver, stay, "2027-06-10", "earned"), 800, "5 months and 10 of 30 days");
  const left = write(leaver, stay, "2027-06-20");
  assert.deepEqual(write(leaver, left, "2027-07-20"), left, "nothing more is given or taken after it");
  const back = write(who(), left, "2027-06-21");
  assert.equal(on(who(), back, "2027-06-21", "casual"), 800);
  assert.equal(on(who(), back, "2027-06-21", "earned"), 900);
  assert.equal(on(leaver, write(leaver, back, "2027-06-22"), "2027-06-22", "casual"), 350, "and it can be opened again");
});

test("a last day moved back takes the months given after it", () => {
  const have = write(who(), [], "2027-08-02");
  assert.equal(on(who({ lastDay: "2027-06-30" }), have, "2027-08-02", "earned"), 900);
});

test("moving on 1 April: the old share until then, the new one after, and the past does not change", () => {
  const B = policy([rule("casual", { days: 1200 }), rule("earned", { give: "MONTHLY", days: 2400 })], { id: "b" });
  const p = who({ spans: [{ from: "2027-01-01", policy: P }, { from: "2027-04-01", policy: B }] });
  assert.equal(on(p, [], "2027-03-31", "casual"), 800);
  assert.equal(on(p, [], "2027-04-01", "casual"), 1100, "8, less 275 days of 8, plus 275 days of 12");
  assert.equal(on(p, [], "2027-04-01", "earned"), 650);
  const known = write(who(), [], "2027-03-01");
  assert.equal(on(p, known, "2027-04-01", "casual"), 1100, "the same when it was only known later");
  const mid = who({ spans: [{ from: "2027-01-01", policy: P }, { from: "2027-04-16", policy: B }] });
  assert.equal(on(mid, write(who(), [], "2027-04-02"), "2027-04-16", "earned"), 600 - 100 + 100, "half of April's 1.5 (to half a day), then half of 2");
});

test("a new rule counts from its date; a grant already given stays", () => {
  const Q = policy([rule("casual", { days: 800 }), rule("casual", { id: "new", days: 1000, startsOn: "2027-06-01" }), rule("earned", { give: "MONTHLY", days: 1800 }), rule("earned", { id: "new2", give: "MONTHLY", days: 2400, startsOn: "2027-06-01" }),
    rule("extra", { days: 600, startsOn: "2027-07-01" })]);
  const p = who({ spans: [{ from: "2027-01-01", policy: Q }] });
  assert.equal(on(p, [], "2027-06-30", "casual"), 800);
  assert.equal(on(p, [], "2027-06-30", "earned"), 950);
  assert.equal(on(p, [], "2027-07-01", "extra"), 300, "a type added midway gives its share");
  assert.equal(on(p, [], "2028-01-01", "casual"), 1000);
  const have = write(who(), [], "2027-03-01");
  assert.deepEqual(write(who({ spans: [{ from: "2027-01-01", policy: policy([rule("casual", { days: 100 }), rule("earned", { give: "MONTHLY", days: 1200 })]) }] }), have, "2027-03-02"), have, "a changed group or policy leaves what was given");
});

test("days worked: nothing until 180, then one for every 20", () => {
  const p = who({ spans: [{ from: "2027-01-01", policy: policy([rule("earned", { give: "WORKED", workedPer: 20, workedAfter: 180, carry: null })]) }], worked: (_, to) => 2 * 21 * Number(to.slice(5, 7)) });
  assert.equal(on(p, [], "2027-08-31", "earned"), 0, "168 days worked");
  assert.equal(on(p, [], "2027-09-30", "earned"), 900, "189 days worked");
  assert.equal(on(p, [], "2027-12-31", "earned"), 1200, "252 days worked");
});

test("days given with an end date go first, and lapse if unused", () => {
  const given = e({ typeId: "lieu", kind: "GIVEN", amount: 100, on: "2027-02-01", lapsesOn: "2027-04-01" }), more = e({ typeId: "lieu", kind: "GIVEN", amount: 100, on: "2027-02-01" });
  assert.equal(on(who(), [given, more], "2027-04-01", "lieu"), 200);
  assert.equal(on(who(), [given, more], "2027-04-02", "lieu"), 100);
  const t = take(who(), [more, given], "lieu", [{ day: "2027-03-01", part: 1 }, { day: "2027-03-01", part: 2 }]);
  assert.deepEqual(t.entries.map((x) => [x.amount, x.lapsesOn]), [[-100, "2027-04-01"]]);
  assert.equal(on(who(), [given, more, ...t.entries], "2027-04-02", "lieu"), 100, "the one that was used does not lapse too");
  assert.equal(take(who(), [given], "lieu", [{ day: "2027-04-02", part: 1 }]).short.length, 1);
});

test("days that lapse can't be taken before they were given, though the day is early enough to use older ones", () => {
  const lot = (on: string) => e({ typeId: "lieu", kind: "GIVEN", amount: 100, on, lapsesOn: "2027-06-30" });
  const day = (d: string) => [1, 2].map((part) => ({ day: d, part: part as 1 | 2 }));
  assert.equal(take(who(), [lot("2027-05-01")], "lieu", day("2027-03-01")).short.length, 2);
  const have = [lot("2027-02-01"), lot("2027-05-01")], first = take(who(), have, "lieu", day("2027-03-01"));
  assert.deepEqual([first.short.length, first.entries.map((x) => [x.amount, x.lapsesOn])], [0, [[-100, "2027-06-30"]]]);
  assert.equal(take(who(), [...have, ...first.entries], "lieu", day("2027-04-01")).short.length, 2, "May's day isn't there yet");
  const second = take(who(), [...have, ...first.entries], "lieu", day("2027-05-03"));
  assert.equal(on(who(), [...have, ...first.entries, ...second.entries], "2027-07-01", "lieu"), 0);
});

test("year end: what carries, what is marked, what lapses, before anyone confirms and after", () => {
  const have = [...write(who(), [], "2027-12-31"), e({ kind: "OPENING", amount: 4000, on: "2026-12-31", year: "2027-01-01", key: "opening" })];
  assert.equal(on(who(), have, "2027-12-31", "earned"), 5800);
  const next = project(who(), have, "2028-01-01").filter((x) => x.made === "confirm");
  assert.deepEqual(next.map((x) => [x.typeId, x.kind, x.amount, x.year]).sort(), [["casual", "LAPSED", -800, "2027-01-01"], ["earned", "CARRIED", -4500, "2027-01-01"], ["earned", "CARRIED", 4500, "2028-01-01"], ["earned", "ENCASH", -1300, "2027-01-01"]]);
  assert.equal(on(who(), have, "2028-01-01", "earned"), 4650, "usable before HR confirms");
  const confirmed = [...have, ...next.map((x) => ({ ...x, made: undefined }))];
  assert.equal(on(who(), confirmed, "2028-01-01", "earned"), 4650);
  assert.deepEqual(project(who(), confirmed, "2028-01-02").filter((x) => x.made === "confirm"), [], "and it counts once");
});

test("a given day carries over the year end with its own end date", () => {
  const given = e({ typeId: "lieu", kind: "GIVEN", amount: 100, on: "2027-12-20", lapsesOn: "2028-02-18" });
  assert.equal(on(who(), [given], "2028-02-18", "lieu"), 100);
  assert.equal(on(who(), [given], "2028-02-19", "lieu"), 0);
});

test("an opening balance already holds what was given before it", () => {
  const have = [e({ kind: "OPENING", amount: 725, on: "2027-04-10", key: "opening" })];
  assert.equal(on(who(), have, "2027-04-30", "earned"), 725);
  assert.equal(on(who(), have, "2027-05-01", "earned"), 875);
  assert.equal(on(who(), have, "2027-05-01", "casual"), 800, "other types are not touched");
});

test("a request fits only if nothing already booked runs short", () => {
  const p = who(), june = [1, 2, 3, 4, 7, 8, 9, 10, 11].flatMap((d) => [1, 2].map((part) => ({ day: `2027-06-${String(d).padStart(2, "0")}`, part: part as 1 | 2 })));
  const booked = take(p, [], "earned", june);
  assert.equal(booked.short.length, 0, "9 days by June");
  assert.equal(on(p, booked.entries, "2027-06-30", "earned"), 0);
  assert.equal(take(p, booked.entries, "earned", [{ day: "2027-02-01", part: 1 }]).short.length, 1, "June needs it");
  assert.equal(take(p, booked.entries, "earned", [{ day: "2027-07-01", part: 1 }]).short.length, 0);
  const some = take(p, [], "earned", june.map((h) => ({ ...h, day: h.day.replace("-06-", "-02-") })));
  assert.equal(some.short.length, 12, "3 days are there in February, 6 are not");
});

test("leave over the new year uses each year's own days", () => {
  const halves = ["2027-12-31", "2028-01-03"].flatMap((day) => [1, 2].map((part) => ({ day, part: part as 1 | 2 })));
  assert.deepEqual(take(who(), [], "casual", halves).entries.map((x) => [x.year, x.on, x.amount]), [["2027-01-01", "2027-12-31", -100], ["2028-01-01", "2028-01-03", -100]]);
});

test("a policy whose year starts in April, and moving to it from January's", () => {
  const A = policy([rule("casual", { days: 800 })], { id: "a", yearMonth: 4 });
  assert.deepEqual(leaveYears(who({ spans: [{ from: "2027-01-01", policy: A }] }), "2027-05-01"), [{ from: "2026-04-01", to: "2027-03-31" }, { from: "2027-04-01", to: "2028-03-31" }]);
  const p = who({ spans: [{ from: "2027-01-01", policy: P }, { from: "2027-10-01", policy: A }] });
  assert.deepEqual(leaveYears(p, "2028-04-01"), [{ from: "2027-01-01", to: "2027-12-31" }, { from: "2028-01-01", to: "2028-03-31" }, { from: "2028-04-01", to: "2029-03-31" }]);
  assert.equal(on(p, [], "2028-01-01", "casual"), 200, "a short year gives its share");
});

test("someone who comes back starts new", () => {
  const old = [e({ kind: "OPENING", amount: 900, on: "2027-01-01", key: "opening" })];
  const p = who({ joinedOn: "2027-09-01", spell: 2, spans: [{ from: "2027-09-01", policy: P }] });
  assert.equal(on(p, old, "2027-09-01", "earned"), 150);
  assert.ok(project(p, old, "2027-09-01").filter((x) => x.made === "write").every((x) => x.key?.startsWith("2:")));
});

test("the forecast for any date is what the job writes by then, however often it ran", () => {
  const p = who({ joinedOn: "2027-01-17", spans: [{ from: "2027-01-17", policy: P }] });
  let have: Entry[] = [];
  for (const day of ["2027-01-20", "2027-01-20", "2027-02-01", "2027-05-04", "2027-05-04", "2027-11-30"]) have = write(p, have, day);
  assert.equal(new Set(have.map((x) => `${x.typeId} ${x.key}`)).size, have.length);
  for (const type of ["casual", "earned"]) assert.equal(have.filter((x) => x.typeId === type).reduce((n, x) => n + x.amount, 0), on(p, [], "2027-11-30", type));
});

test("a year that runs short doesn't use up the next year's answer", () => {
  const halves = ["2027-12-31", "2028-01-03"].flatMap((day) => [1, 2].map((part) => ({ day, part: part as 1 | 2 })));
  const used = [e({ typeId: "casual", amount: -800, on: "2027-05-03" })], r = take(who(), used, "casual", halves);
  assert.deepEqual(r.short.map((h) => h.day), ["2027-12-31", "2027-12-31"]);
  assert.deepEqual(r.entries.map((x) => [x.year, x.on, x.amount]), [["2028-01-01", "2028-01-03", -100]]);
});

test("days given back after a year was confirmed carry only up to the limit", () => {
  const Q = policy([rule("earned", { days: 800, carry: 500 })]), p = who({ spans: [{ from: "2027-01-01", policy: Q }] });
  const have = project(p, [], "2028-01-05").map((x) => ({ ...x, made: undefined }));
  assert.equal(on(p, have, "2028-01-05", "earned"), 1300);
  const back = [...have, e({ kind: "RETURNED", amount: 200, on: "2027-12-20" })];
  assert.equal(on(p, back, "2028-01-05", "earned"), 1300);
  const fewer = have.map((x) => (x.kind === "CARRIED" ? { ...x, amount: x.amount * 0.8 } : x));
  assert.equal(on(p, [...fewer, e({ kind: "RETURNED", amount: 200, on: "2027-12-20" })], "2028-01-05", "earned"), 1300, "room for one more day");
});

test("someone leaving can't take days their last day takes back", () => {
  const p = who({ lastDay: "2027-03-31" }), have = write(p, [], "2027-01-10");
  const halves = ["01", "02", "03", "04", "05", "08", "09", "10"].flatMap((d) => [1, 2].map((part) => ({ day: `2027-02-${d}`, part: part as 1 | 2 })));
  assert.equal(take(p, have, "casual", halves).short.length, 12, "2 of the 8 are theirs until 31 March");
});

test("a policy that ended, or a move, taken back again leaves everyone as they were", () => {
  const over = who({ spans: [{ from: "2027-01-01", policy: P }, { from: "2027-06-11", policy: null }] }), before = write(who(), [], "2027-06-10");
  const ended = write(over, before, "2027-06-11");
  assert.equal(on(over, ended, "2027-06-11", "casual"), 350);
  const back = write(who(), ended, "2027-06-12");
  for (const type of ["casual", "earned"]) assert.equal(on(who(), back, "2027-06-12", type), on(who(), before, "2027-06-12", type));
  assert.deepEqual(write(who(), back, "2027-06-13"), back, "once");
  assert.equal(on(over, write(over, back, "2027-06-13"), "2027-06-13", "casual"), 350, "and it can end again");
  const B = policy([rule("casual", { days: 1200 })], { id: "b" }), moved = who({ spans: [{ from: "2027-01-01", policy: P }, { from: "2027-04-01", policy: B }] });
  assert.equal(on(who(), write(moved, [], "2027-04-02"), "2027-04-03", "casual"), 800);
});
