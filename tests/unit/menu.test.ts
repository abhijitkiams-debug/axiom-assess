// hr-home task 1: the console menu in sections (FR-A1, FR-A4, AC-A1). The lists marked "before" are the links of release 18, written down before the change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isHere, menuFor, sectioned, type MenuFor } from "../../src/lib/menu";
import { MODULE_KEYS, type Levels } from "../../src/lib/modules";
import type { Role } from "../../src/lib/session";

const who = (role: Role, x: Partial<MenuFor> = {}) => menuFor({ role, employees: false, allPeople: false, linked: false, counts: {}, ...x });
const links = (m: ReturnType<typeof menuFor>) => m.flatMap((s) => s.items.map((i) => i.href.replace("/console", "") || "/")).sort();
const TESTS = ["/", "/assessments", "/candidates", "/drives", "/monitor", "/violations", "/results", "/analytics"];
const HIRING = [...TESTS, "/questions", "/subjects", "/colleges", "/openings", "/mandates", "/interviews"];
const PEOPLE = ["/employees", "/leave", "/attendance", "/groups", "/policies", "/letters", "/offers", "/joining", "/exits"];
const NEW = ["/structure", "/probation", "/chart"]; // pages that existed without a link of their own

test("every role keeps the links it had, and gains only Structure, Probation and the chart", () => {
  const before: [string, ReturnType<typeof menuFor>, string[]][] = [
    ["Company Admin", who("SUPER_ADMIN", { employees: true, allPeople: true, linked: true }), [...HIRING, ...PEOPLE, "/assets", "/desks", "/admins", "/pilots", "/settings", "/my", ...NEW]],
    ["HR for everyone", who("HR", { employees: true, allPeople: true }), [...HIRING, ...PEOPLE, "/assets", "/desks", ...NEW]],
    ["HR for some places", who("HR", { employees: true }), [...HIRING, ...PEOPLE, ...NEW]],
    ["HR without employees", who("HR"), HIRING],
    ["College Admin", who("COLLEGE_ADMIN"), TESTS],
    ["Interviewer", who("INTERVIEWER", { linked: true }), ["/", "/assessments", "/interviews", "/my"]],
    ["Viewer", who("VIEWER"), ["/", "/assessments"]],
  ];
  for (const [name, menu, want] of before) assert.deepEqual(links(menu), [...want].sort(), name);
});

test("the sections stand in the order a person goes through them, and an empty one isn't there", () => {
  const names = (m: ReturnType<typeof menuFor>) => m.map((s) => s.name);
  const all = who("SUPER_ADMIN", { employees: true, allPeople: true, linked: true });
  assert.deepEqual(names(all), [null, "Hiring", "Tests", "Onboarding", "People", "Time and payroll", "Training and performance", "Exit", "Setup"]);
  assert.deepEqual(all.map((s) => s.items.map((i) => i.label).join(", ")), [
    "Dashboard, My interviews, My record", "Openings, Mandates, Drives, Candidates, Offers", "Assessments, Question bank, Subjects, Organisations, Live monitor, Proctoring review, Results, Analytics", "Joining",
    "Employees, Organisation chart, Structure, Groups, Policies, Letters, Assets, Desks", "Attendance, Leave", "Probation", "Exits", "Users, Settings, Pilot requests",
  ]);
  assert.deepEqual(names(who("HR")), [null, "Hiring", "Tests"]);
  assert.equal(who("COLLEGE_ADMIN")[0].items[0].label, "Overview", "colleges keep theirs");
});

test("fewer than eight pages is a plain list; eight have sections", () => {
  assert.equal(sectioned(who("INTERVIEWER", { linked: true })), false);
  assert.equal(sectioned(who("COLLEGE_ADMIN")), true);
});

test("what waits is a number beside the link, and none is no number", () => {
  const items = who("HR", { employees: true, counts: { offers: 3, exits: 0, leave: 2 } }).flatMap((s) => s.items);
  const count = (href: string) => items.find((i) => i.href === href)!.count;
  assert.deepEqual([count("/console/offers"), count("/console/exits"), count("/console/leave"), count("/console/drives")], [3, undefined, 2, undefined]);
});

test("one link is lit, on its page and the pages under it", () => {
  assert.ok(isHere("/console/openings/abc", "/console/openings") && isHere("/console/openings", "/console/openings"));
  assert.ok(!isHere("/console/assets", "/console/asset") && !isHere("/console/openings", "/console/open"));
  assert.ok(isHere("/console", "/console") && !isHere("/console/offers", "/console"));
  assert.ok(isHere("/console/waiting/offers", "/console") && isHere("/console/figures/left", "/console"), "the lists behind the dashboard belong to it");
});

test("an interviewer sees how many times wait for their yes", () => {
  const [mine] = who("INTERVIEWER", { counts: { interviews: 2 } }).flatMap((s) => s.items).filter((i) => i.href === "/console/interviews");
  assert.deepEqual([mine.count, mine.waits], [2, "to answer"]);
});

test("field hiring: a recruiter has mandates and their own record, and nothing else; HR always has the link (field-hiring-always-on AC-1)", () => {
  assert.deepEqual(links(who("RECRUITER", { linked: true })), ["/mandates", "/my"]);
  assert.deepEqual(links(who("RECRUITER")), ["/mandates"]);
  assert.deepEqual(links(who("HR")), [...HIRING].sort());
  assert.deepEqual(who("HR")[1].items.map((i) => i.label), ["Openings", "Mandates", "Drives", "Candidates"]);
  assert.deepEqual(links(who("INTERVIEWER")), ["/", "/assessments", "/interviews"], "nobody else's menu changes");
});

test("agent-chases: To send is there while something is, for a recruiter too; the Agent for those who may open it", () => {
  const all = (role: Role, x: Partial<MenuFor> = {}) => who(role, x).flatMap((s) => s.items);
  assert.deepEqual(all("RECRUITER", { counts: { toSend: 2 } }).map((i) => [i.label, i.count, i.waits]), [["Mandates", undefined, undefined], ["To send", 2, "to send"]]);
  assert.equal(all("INTERVIEWER", { counts: { toSend: 1 } }).some((i) => i.href === "/console/to-send"), true);
  assert.equal(all("SUPER_ADMIN", { counts: { toSend: 0 } }).some((i) => /to-send|agent/.test(i.href)), false);
  assert.deepEqual(who("HR", { agent: true })[0].items.map((i) => i.label), ["Dashboard", "My interviews", "Agent"]);
});

test("roles-and-users: a company-made role sees the pages of its modules and no others, and nobody else's menu reads it", () => {
  const made = (levels: Levels, x: Partial<MenuFor> = {}) => links(who("STAFF", { staff: { role: "Made", levels, ticks: [], organisations: null, openings: null, allMandates: true }, ...x }));
  const all = (level: "SEE" | "MANAGE") => Object.fromEntries(MODULE_KEYS.map((m) => [m, level]));
  assert.deepEqual(made({}), ["/"]);
  assert.equal(who("STAFF")[0].items[0].label, "Dashboard", "as the page is called");
  assert.deepEqual(links(who("STAFF")), ["/"], "a role that couldn't be read opens nothing");
  assert.deepEqual(made({ CAMPUS: "MANAGE", CANDIDATES: "SEE" }), ["/", "/candidates", "/drives"]);
  assert.deepEqual(made({ TESTS: "SEE", QUESTIONS: "SEE", INTERVIEWS: "SEE", FIELD: "SEE", OPENINGS: "SEE" }), ["/", "/analytics", "/assessments", "/interviews", "/mandates", "/monitor", "/openings", "/questions", "/results", "/subjects", "/violations"]);
  assert.deepEqual(made(all("MANAGE")).filter((l) => PEOPLE.includes(l) || NEW.includes(l)), [], "nobody to look after yet");
  assert.deepEqual(made({ EMPLOYEES: "MANAGE", TIME: "SEE" }, { employees: true }), ["/", "/attendance", "/chart", "/employees", "/leave"]);
  assert.deepEqual(made({ EMPLOYEES: "MANAGE", ASSETS: "SEE" }, { employees: true, allPeople: true }), ["/", "/assets", "/chart", "/desks", "/employees", "/groups", "/structure"]);
  const most = made(all("MANAGE"), { employees: true, allPeople: true, linked: true });
  assert.deepEqual(most.filter((l) => ["/admins", "/settings", "/pilots", "/colleges", "/agent"].includes(l)), [], "never in a role (BR-2)");
  assert.deepEqual(links(who("VIEWER", { staff: { role: "x", levels: all("MANAGE"), ticks: [], organisations: null, openings: null, allMandates: true } })), ["/", "/assessments"]);
});
