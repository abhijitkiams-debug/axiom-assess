// experienced-candidates task 2 (FR-4): the five facts, as people type them in a form or keep them in a sheet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { factsFrom, showNotice, showYears } from "../../src/lib/candidates/facts";

const read = (x: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(x)) f.set(k, v); return factsFrom(f); };
const no = (x: Record<string, string>, why: RegExp) => assert.throws(() => read(x), (e: Error) => { assert.equal(e.name, "Refused"); assert.match(e.message, why); return true; }, JSON.stringify(x));

test("nothing typed is nothing known", () => {
  assert.deepEqual(read({}), { years: null, company: null, title: null, city: null, noticeDays: null });
  assert.deepEqual(read({ years: "  ", company: "  " }), { years: null, company: null, title: null, city: null, noticeDays: null });
});

test("years, as a number or in words", () => {
  for (const [typed, years] of [["0", 0], ["6", 6], ["6.5", 6.5], ["6.55", 6.6], ["60", 60], ["6 years", 6], ["6 yrs", 6], ["1 Year", 1], ["6+", 6], ["5 Years 6 Months", 5.5], ["5y 3m", 5.3], ["5 Year(s) 6 Month(s)", 5.5], ["8 months", 0.7], ["10 months", 0.8], ["12 months", 1], ["18 months", 1.5], ["24m", 2], ["1y 10 months", 1.8]] as const) assert.equal(read({ years: typed }).years, years, typed);
  for (const bad of ["-1", "60.1", "61", "six", "6-8", "1e1", "6 7", "2 years 14 months"]) no({ years: bad }, /years of experience/);
});

test("notice, in days or in words", () => {
  for (const [typed, days] of [["0", 0], ["30", 30], ["30 days", 30], ["1 day", 1], ["2 months", 60], ["1 Month", 30], ["2 weeks", 14], ["Immediate", 0], ["immediately", 0], ["365", 365]] as const) assert.equal(read({ noticeDays: typed }).noticeDays, days, typed);
  for (const bad of ["-1", "366", "13 months", "1.5", "soon", "30-60"]) no({ noticeDays: bad }, /notice period/);
});

test("words keep to one line and a length", () => {
  assert.deepEqual(read({ company: " Acme \n India ", title: "Accountant", city: "Pune" }), { years: null, company: "Acme India", title: "Accountant", city: "Pune", noticeDays: null });
  for (const k of ["company", "title", "city"]) no({ [k]: "x".repeat(121) }, /too long/);
});

test("as a reader sees them", () => {
  assert.deepEqual([null, 0, 1, 6.5].map(showYears), [null, "No experience", "1 year", "6.5 years"]);
  assert.deepEqual([null, 0, 1, 30].map(showNotice), [null, "Can join at once", "1 day", "30 days"]);
});
