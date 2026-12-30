// hr-home task 11: what is open on the chart, kept in its address; finding someone (FR-C1, FR-C2, 300 under one manager).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Chart, ChartPerson } from "../../src/lib/people/chart";
import { findOn, LEVEL, openedFrom, openText } from "../../src/lib/people/chart-view";

const who = (id: string, managerId: string | null = null, more: Partial<ChartPerson> = {}): ChartPerson => ({ id, name: id, job: null, departmentId: null, department: null, location: null, workEmail: null, managerId, direct: 0, all: 0, photo: false, open: true, ...more });
const wide = Array.from({ length: 300 }, (_, i) => `w${String(i).padStart(3, "0")}`);
const all = [who("ada", null, { name: "Ada Rao", job: "Founder", workEmail: "ada@example.test" }), who("bo", null, { name: "Bo Das" }), who("meera", "ada", { name: "Meera Nair", department: "Credit", location: "Pune" }), ...wide.map((w) => who(w, "meera")), who("tia"), who("ila")];
const c: Chart = { day: "2026-12-25", people: new Map(all.map((p) => [p.id, p])), teams: new Map([["ada", ["meera"]], ["meera", wide]]), top: ["ada", "bo"], managerLeft: [{ name: "Lou", team: ["tia"] }], unknown: ["ila"] };
const pages = (s: object, chart = c) => Object.fromEntries(openedFrom(chart, s).pages);

test("to begin with, whoever at the top has the most people is open, unless they were closed; a stray record beside them changes nothing", () => {
  const sized = { ...c, people: new Map(c.people).set("ada", { ...c.people.get("ada")!, all: 301 }) };
  assert.deepEqual(pages({}, sized), { top: 1, ada: 1 });
  assert.deepEqual(pages({ open: "" }, sized), {});
  assert.deepEqual(pages({}, { ...sized, top: ["bo"] }), {}, "nobody under them, nothing to open");
  assert.deepEqual(pages({}, { ...sized, top: [...wide.slice(0, 60), "ada"] }), { top: 2, ada: 1 }, "at the page they are on");
});

test("what is open is read from the address, whatever was typed there", () => {
  assert.deepEqual(pages({ open: "ada,meera.3" }), { ada: 1, meera: 3 });
  assert.deepEqual(pages({ open: "ada.0,meera.x,<script>,,bo.99999, ada" }), { ada: 1 }, "nonsense is left out");
  assert.deepEqual(pages({ open: ["ada"] }), {});
  assert.equal(openedFrom(c, { open: "all" }).all, true);
  assert.equal(openedFrom(c, { open: Array(5000).fill("ada").join(",") }).pages.size, 1);
});

test("finding someone opens the line up to the top, at the page they are on, and their own team", () => {
  assert.equal(LEVEL, 50);
  assert.deepEqual(pages({ who: "w120" }), { ada: 1, meera: 3, top: 1 });
  assert.deepEqual(pages({ who: "meera" }), { top: 1, ada: 1, meera: 1 });
  assert.deepEqual(pages({ who: "tia" }), { left0: 1 });
  assert.deepEqual(pages({ who: "ila" }), { unknown: 1 });
  assert.equal(openedFrom(c, { who: "w120" }).who, "w120");
  assert.equal(openedFrom(c, { who: "nobody" }).who, null);
  assert.deepEqual(pages({ who: "w120", open: "ada" }), { ada: 1 }, "opening and closing goes on from there");
});

test("a press opens, closes or turns a page and leaves the rest", () => {
  const o = openedFrom(c, { open: "ada,meera.3" });
  assert.equal(openText(o, "bo", 1), "ada,meera.3,bo");
  assert.equal(openText(o, "meera", null), "ada");
  assert.equal(openText(o, "meera", 4), "ada,meera.4");
});

test("finding: every word, in the name, job, department, place or email", () => {
  const found = (q: string) => findOn(c, q).map((p) => p.id);
  assert.deepEqual(found("rao"), ["ada"]);
  assert.deepEqual(found("  PUNE credit "), ["meera"]);
  assert.deepEqual(found("ada@"), ["ada"]);
  assert.deepEqual(found("ada pune"), []);
  assert.deepEqual(found("  "), []);
});
