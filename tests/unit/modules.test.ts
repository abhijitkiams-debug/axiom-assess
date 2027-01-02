// roles-and-users task 3: what a company-made role opens, from its levels and ticks alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { levelsFrom, linkOpens, looksOnly, may, MODULES, opensOf, panelModule, staffFrom, tick, ticksFrom, withNeeds, type Module, type Tick } from "../../src/lib/modules";

const staff = (levels: unknown, ticks: unknown = []) => ({ role: "STAFF", staff: staffFrom({ name: "R", levels, ticks }, { allOrganisations: false, organisationIds: [], allOpenings: false, allMandates: false }, []) });

test("No access, See and Manage: Manage includes See, and nothing else includes anything", () => {
  const u = staff({ CAMPUS: "SEE", OFFERS: "MANAGE" });
  assert.deepEqual([may(u, "CAMPUS", "SEE"), may(u, "CAMPUS", "MANAGE"), may(u, "OFFERS", "SEE"), may(u, "OFFERS", "MANAGE"), may(u, "EXITS", "SEE")], [true, false, true, true, false]);
});

test("whatever can't be read is shut: no role, unknown modules and levels, names every object has", () => {
  for (const bad of [null, undefined, "x", [], { CAMPUS: "ALL" }, { CAMPUS: true }, { campus: "SEE" }, { USERS: "MANAGE" }]) assert.deepEqual(levelsFrom(bad), {});
  assert.equal(may({ role: "STAFF" }, "CAMPUS", "SEE"), false);
  assert.equal(may({ role: "STAFF", staff: null }, "CAMPUS", "SEE"), false);
  assert.equal(may(staff({}), "toString" as Module, "SEE"), false);
  assert.deepEqual(ticksFrom(["SALARY", "EVERYTHING", 1]), ["SALARY"]);
  assert.deepEqual(ticksFrom("SALARY"), []);
});

test("today's roles are not asked here: a module never lets them in, and a tick never holds them back", () => {
  for (const role of ["SUPER_ADMIN", "HR", "COLLEGE_ADMIN", "INTERVIEWER", "VIEWER", "EMPLOYEE", "RECRUITER", "CANDIDATE"]) {
    assert.equal(may({ role, staff: staff({ CAMPUS: "MANAGE" }).staff }, "CAMPUS", "SEE"), false, role);
    assert.equal(tick({ role }, "SALARY"), true, role);
  }
  assert.deepEqual([tick(staff({}), "SALARY"), tick(staff({}, ["SALARY"]), "SALARY"), tick(staff({}, ["SALARY"]), "PAPERS"), tick({ role: "STAFF" }, "SALARY")], [false, true, false, false]);
});

test("a module brings See of what it needs, says so, and never lowers anything", () => {
  assert.deepEqual(withNeeds({ OFFERS: "MANAGE" }), { levels: { CANDIDATES: "SEE", OFFERS: "MANAGE" }, added: ["CANDIDATES"] });
  assert.deepEqual(withNeeds({ EXITS: "SEE", EMPLOYEES: "MANAGE" }), { levels: { EMPLOYEES: "MANAGE", EXITS: "SEE" }, added: [] });
  assert.deepEqual(withNeeds({ FIELD: "MANAGE", QUESTIONS: "SEE" }).added, []);
  for (const m of Object.keys(MODULES) as Module[]) for (const n of withNeeds({ [m]: "SEE" }).added) assert.deepEqual(withNeeds({ [n]: "SEE" }).added, [], `${n} needs nothing more`);
});

test("users, roles, settings and pilot requests are not in the list, so they can't be given (BR-2)", () => {
  assert.deepEqual(Object.values(MODULES).map((m) => m.name).filter((n) => /user|role|setting|pilot|agent/i.test(n)), []);
});

test("reach comes with the account: everything is null, chosen is a list, and nothing chosen is nothing", () => {
  const s = (x: object, given: string[] = []) => staffFrom({ name: "R", levels: {}, ticks: [] }, { allOrganisations: false, organisationIds: ["a"], allOpenings: false, allMandates: false, ...x }, given);
  assert.deepEqual([s({}).organisations, s({ allOrganisations: true, organisationIds: [] }).organisations, s({ organisationIds: [] }).organisations], [["a"], null, []]);
  assert.deepEqual([s({}, ["o"]).openings, s({ allOpenings: true }, ["o"]).openings, s({}).openings], [["o"], null, []]);
  assert.deepEqual([s({}).allMandates, s({ allMandates: true }).allMandates], [false, true]);
});

test("in plain words, in the order of the menu: what the Add user page says and what the server allows are one list", () => {
  assert.deepEqual(opensOf({ OFFERS: "MANAGE", CANDIDATES: "SEE" }), [{ module: "CANDIDATES", name: "Candidates", level: "SEE" }, { module: "OFFERS", name: "Offers", level: "MANAGE" }]);
});

test("a page is for looking only where no module of its address is at Manage; what is one's own and today's roles never are", () => {
  assert.equal(looksOnly("/console/openings/abc/close", { OPENINGS: "SEE" }), true);
  for (const p of ["/console/openings/form", "/console/openings/abc/form"]) assert.deepEqual([looksOnly(p, { OPENINGS: "SEE" }), looksOnly(p, { OPENINGS: "MANAGE" })], [true, false], p);
  assert.equal(looksOnly("/console/openings", { OPENINGS: "MANAGE" }), false);
  assert.equal(looksOnly("/console/drives/abc", { OPENINGS: "MANAGE", CAMPUS: "SEE" }), false, "a drive may be an opening's: its page asks further");
  assert.equal(looksOnly("/console/drives/abc", { TESTS: "MANAGE", CAMPUS: "SEE" }), true);
  for (const own of ["/console", "/console/to-send", "/console/inbox", "/console/interviews/abc", "/my/leave", "/account/password"]) assert.equal(looksOnly(own, {}), false, own);
  assert.equal(looksOnly("/console/openingsx", {}), false, "by whole parts of the address");
});

test("a link goes only where the role may go: changing needs Manage, a download its tick, and what no module has stays shut", () => {
  const u = { levels: { EMPLOYEES: "SEE", LETTERS: "MANAGE", JOINING: "SEE" } as const, ticks: [] as Tick[] };
  const at = (href: string, looks = true) => linkOpens(href, "/console/employees/e1", u, looks);
  for (const yes of ["/console/employees/e2", "/console/chart?on=2027-01-01", "/console/policies/p?do=draft", "/console/letters", "/console/offers/o1", "/console/offers/templates?for=GENERAL", "/my/leave", "/console", "/console/to-send", "/console/inbox", "/console/interviews/i1", "https://example.com/x", "mailto:a@b.c", "?show=work", "/api/employee-files/f", "/api/offer-files/f", "/api/photos/e"]) assert.equal(at(yes), true, yes);
  for (const no of ["/console/leave/e1", "/console/employees/new", "/console/employees/import", "/console/employees/e2?do=team", "/console/structure?kind=LOCATION&edit=x", "/console/offers", "/console/offers/new", "/console/joining/setup", "/console/exits/x", "/console/settings", "/console/admins", "/console/chart/gaps", "/api/export/policies", "/api/export/chart?on=x", "/api/leave-files/f"]) assert.equal(at(no), false, no);
  assert.equal(linkOpens("/api/export/policies", "/", { ...u, ticks: ["DOWNLOADS"] }, true), true);
  // Adding candidates is for whoever manages Candidates or Openings; someone with no job yet is Openings' alone.
  const opens = (href: string, levels: object) => linkOpens(href, "/console/candidates", { levels, ticks: [] }, false), people = ["/console/candidates/new", "/console/candidates/upload", "/console/candidates/waiting/w", "/api/prospect-files/w"];
  assert.deepEqual([{ CANDIDATES: "MANAGE" }, { CANDIDATES: "SEE", OPENINGS: "MANAGE" }, { CANDIDATES: "SEE", OPENINGS: "SEE" }].map((l) => people.map((h) => opens(h, l))), [[true, true, false, false], [true, true, true, true], [false, false, true, true]]);
  // A record is where several modules do their work, so what a link asks for decides.
  for (const looks of [true, false]) assert.deepEqual([at("/console/employees/e1?do=letter", looks), at("?do=letter", looks), at("/console/exits/x?do=release", looks), at("/console/employees/e1?do=probation", looks)], [true, true, true, false]);
  assert.deepEqual([at("/console/employees/e1?do=change", true), at("/console/employees/e1?do=change", false)], [false, true], "elsewhere the part of the page it stands in does");
  assert.deepEqual([panelModule("employees", "exit"), panelModule("employees", "details"), panelModule("exits", "letter"), panelModule("exits", "confirm")], ["EXITS", "EMPLOYEES", "LETTERS", "EXITS"]);
});
