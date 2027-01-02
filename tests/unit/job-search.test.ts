// apply-page task 7: finding a job on the public page (AC-9, FR-11).
import { test } from "node:test";
import assert from "node:assert/strict";
import { addressOf, ago, askedFor, search } from "../../src/lib/openings/search";
import type { PublicJob } from "../../src/lib/openings/apply";

const now = new Date("2027-01-02T10:00:00Z");
const job = (id: string, x: Partial<PublicJob> = {}): PublicJob => ({
  id, title: "Accountant", location: "Pune", department: "Finance", type: "Permanent", description: "Look after the books.", lastDay: null,
  takes: null, yearsFrom: null, yearsTo: null, workMode: null, skills: [], education: null, pay: null, left: 1, since: new Date("2026-12-01T10:00:00Z"), ...x,
});
const JOBS = [
  job("a", { title: "GST Accountant", skills: ["Tally", "GST"], yearsFrom: 3, yearsTo: 6, takes: "Experienced", workMode: "Office", since: new Date("2027-01-02T08:00:00Z") }),
  job("b", { title: "Field Officer", location: "Nagpur", department: "Field", description: "Knows GST forms.", takes: "Fresher" }),
  job("c", { title: "Developer", location: "Navi Mumbai", department: "Engineering", workMode: "Remote", skills: ["React"] }),
];
const find = (q: Record<string, string | string[]>) => search(JOBS, askedFor(q), now);
const ids = (q: Record<string, string | string[]>) => find(q).jobs.map((j) => j.id).join("");
const counts = (q: Record<string, string | string[]>, key: string) => Object.fromEntries(find(q).filters.find((f) => f.key === key)?.options.map((o) => [o.label, o.count]) ?? []);

test("words are looked for in all a job says, and places in its place", () => {
  assert.equal(ids({}), "abc");
  assert.equal(ids({ q: "gst" }), "ab");
  assert.equal(ids({ q: "GST tally" }), "a");
  assert.equal(ids({ place: "pune" }), "a");
  assert.equal(ids({ q: "plumber" }), "");
});

test("best match puts the title before the rest, newest goes by the day", () => {
  const jobs = [JOBS[1], JOBS[0]];
  assert.deepEqual(search(jobs, askedFor({ q: "gst", sort: "best" }), now).jobs.map((j) => j.id), ["a", "b"]);
  assert.deepEqual(search(jobs, askedFor({ q: "gst", sort: "new" }), now).jobs.map((j) => j.id), ["a", "b"]);
  assert.deepEqual(search([JOBS[1], JOBS[2]], askedFor({ sort: "best" }), now).jobs.map((j) => j.id), ["b", "c"], "without words there is no better match");
});

test("each filter counts what it would leave, given the others", () => {
  assert.deepEqual(counts({}, "loc"), { Nagpur: 1, "Navi Mumbai": 1, Pune: 1 });
  assert.deepEqual(counts({ dept: "Finance" }, "dept"), { Engineering: 1, Field: 1, Finance: 1 }, "its own choice doesn't hide the rest");
  assert.equal(ids({ loc: ["Pune", "Nagpur"] }), "ab");
  assert.equal(ids({ loc: ["Pune", "Nagpur"], dept: "Field" }), "b");
});

test("experience: a job that says nothing of it is for everyone", () => {
  assert.equal(ids({ exp: "fresher" }), "bc");
  assert.equal(ids({ exp: "3-5" }), "ac");
  assert.equal(ids({ exp: "11-60" }), "c");
  assert.deepEqual(Object.keys(counts({}, "exp")), ["Fresher", "Up to 2 years", "3 to 5 years", "6 to 10 years", "More than 10 years"]);
});

test("posted when", () => { assert.equal(ids({ posted: "1" }), "a"); assert.equal(ids({ posted: "7" }), "a"); });

test("a filter is there only if it would narrow the list, or is chosen", () => {
  assert.deepEqual(search([JOBS[0]], askedFor({}), now).filters, []);
  assert.deepEqual(search([JOBS[0]], askedFor({ loc: "Pune" }), now).filters.map((f) => f.key), ["loc"]);
});

test("the address keeps the search, and odd addresses do no harm", () => {
  const asked = askedFor({ q: "gst", loc: ["Pune"], sort: "best", from: "linkedin", page: "3" });
  assert.equal(addressOf(asked), "?q=gst&sort=best&loc=Pune&from=linkedin");
  assert.equal(addressOf(asked, { loc: "Nagpur" }), "?q=gst&sort=best&loc=Pune&loc=Nagpur&from=linkedin");
  assert.equal(addressOf(asked, { loc: "Pune" }), "?q=gst&sort=best&from=linkedin", "pressed again, it is taken off");
  assert.equal(addressOf(askedFor({ posted: "7" }), { posted: "1" }), "?posted=1", "only one of these at a time");
  assert.equal(ids({ loc: Array(500).fill("x".repeat(5000)), sort: "'; DROP", exp: "constructor", posted: "-1" }), "", "no such place");
  assert.equal(ids({ exp: "constructor", posted: "-1" }), "abc");
});

test("how long ago", () => {
  assert.equal(ago(new Date("2027-01-02T08:00:00Z"), now), "Today");
  assert.equal(ago(new Date("2027-01-01T08:00:00Z"), now), "1 day ago");
  assert.equal(ago(new Date("2026-12-01T08:00:00Z"), now), "More than 30 days ago");
  assert.equal(ago(null, now), null);
});
