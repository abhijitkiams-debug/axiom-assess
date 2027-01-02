// easy-to-use task 2: one table of pages behind the menu, Settings, New and search (ADR-020). It may only offer what the pages themselves let in. What they let in is
// written down in tests/fixtures, which isolation.test.ts holds to the built pages; here the table is held to the same.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { findFor, litBy, makeFor, menuOf, mineOf, PAGES, sectioned, settingsFor, tabGroups, type Entry, type Opener } from "../../src/lib/pages";
import { barOf, fits, loadsAfresh, tabsAt } from "../../src/lib/lit";
import { MODULE_KEYS, TICKS, type Levels, type Tick } from "../../src/lib/modules";
import type { Role } from "../../src/lib/session";

const ON = { fieldPapers: true, staffPapers: true };
const MINE = { employed: true, team: true, attendance: true, leave: true, roster: true, teamAttendance: true, teamRoster: true, desk: true };
const who = (role: Role, x: Partial<Opener> = {}): Opener => ({ role, staff: null, employees: false, allPeople: false, agent: false, my: null, ...ON, ...x });
const everyone = { employees: true, allPeople: true };
const made = (levels: Levels, ticks = Object.keys(TICKS) as Tick[]) => who("STAFF", { ...everyone, staff: { role: "Made", levels, ticks, organisations: null, openings: null, allMandates: true } });
const path = (href: string) => href.split(/[?#]/)[0];
const offers = (x: Opener) => new Set(findFor(x).map((p) => path(p.href)));

// The people of the two-company test, as they are there.
const PEOPLE: Record<string, Opener> = {
  admin: who("SUPER_ADMIN", { ...everyone, agent: true }), hr: who("HR", { ...everyone, agent: true }), "college-admin": who("COLLEGE_ADMIN"), viewer: who("VIEWER"), recruiter: who("RECRUITER"),
  interviewer: who("INTERVIEWER", { my: MINE }), employee: who("EMPLOYEE", { my: { ...MINE, team: false, teamAttendance: false, teamRoster: false, desk: false } }),
};
const read = (file: string) => JSON.parse(readFileSync(`tests/fixtures/${file}.json`, "utf8"));
const fixed = <T>(file: string): [string, T][] => Object.entries(read(file) as Record<string, T>).flatMap(([k, v]): [string, T][] => { const m = /^page (\/(?:console|my|account)[^[ ]*) 0$/.exec(k); return m ? [[m[1], v]] : []; });

test("every role is offered the pages it can open, and no other (AC-2, BR-1)", () => {
  const wrong: string[] = [], quiet = new Set(["employee /my/team"]); // opens, and says there is nobody: not worth a place for whoever has no team
  for (const [page, opens] of fixed<Record<string, string>>("role-access")) for (const [name, x] of Object.entries(PEOPLE)) {
    const open = opens[name] === "open", offered = offers(x).has(page);
    if (open !== offered && !quiet.has(`${name} ${page}`)) wrong.push(`${name} ${page}: ${open ? "opens, not offered" : "offered, doesn't open"}`);
  }
  assert.deepEqual(wrong, []);
});

test("a company-made role is offered what its modules open, and no other (AC-2)", () => {
  const wrong: string[] = [];
  for (const [page, rule] of fixed<string>("module-access")) {
    const check = (name: string, x: Opener, open: boolean) => { if (offers(x).has(page) !== open) wrong.push(`${name} ${page}: ${open ? "opens, not offered" : "offered, doesn't open"}`); };
    for (const m of MODULE_KEYS) for (const level of ["SEE", "MANAGE"] as const) check(`${m} ${level}`, made({ [m]: level }), rule === "anyone" || rule.includes(`${m} SEE`) || (level === "MANAGE" && rule.includes(`${m} MANAGE`)));
    check("no tick", made(Object.fromEntries(MODULE_KEYS.map((m) => [m, "MANAGE"])), []), rule !== "none" && !rule.includes("with a tick"));
    check("no module", made({}), rule === "anyone");
  }
  assert.deepEqual(wrong, []);
});

test("whoever looks after some places, or after nobody, isn't offered what is for everyone's", () => {
  const some = offers(who("HR", { employees: true })), none = offers(who("HR"));
  for (const p of ["/console/assets", "/console/desks", "/console/leave/setup", "/console/attendance/setup", "/console/offers/templates", "/console/exits/setup"]) assert.ok(!some.has(p), p);
  for (const p of ["/console/structure", "/console/groups", "/console/employees", "/console/leave"]) assert.ok(some.has(p) && !none.has(p), p);
  const limited = made({ EMPLOYEES: "MANAGE", OPENINGS: "MANAGE", FIELD: "MANAGE" });
  const few = offers({ ...limited, allPeople: false, staff: { ...limited.staff!, openings: ["one"], allMandates: false } });
  for (const p of ["/console/structure", "/console/groups", "/console/openings/new", "/console/openings/form", "/console/mandates/new", "/console/mandates/setup"]) assert.ok(!few.has(p), p);
});

test("the menu itself names no page that the person isn't offered", () => {
  const known = new Set(PAGES.map((p) => path(p.href)));
  for (const [name, x] of [...Object.entries(PEOPLE), ["hr for some places", who("HR", { employees: true })], ["no grant", who("HR")]] as [string, Opener][])
    for (const e of [...menuOf(x).flatMap((s) => s.items), ...mineOf(x), ...tabGroups(x).flat()]) assert.deepEqual((e.under ?? []).filter((h) => known.has(h) && !offers(x).has(h)), [], `${name}: ${e.label}`);
});

test("every page is in the table, or is reached from one that is", () => {
  const files = ["console", "my", "account"].flatMap((d) => (readdirSync(`src/app/${d}`, { recursive: true }) as string[]).filter((f) => /(^|\/)page\.tsx$/.test(f)).map((f) => `/${d}/${f}`.replace(/\/page\.tsx$/, "")));
  const known = new Set(PAGES.map((p) => path(p.href)));
  assert.ok(files.length > 100);
  assert.deepEqual(files.filter((f) => !f.includes("[") && !known.has(f)), [], "say in src/lib/pages.ts where it is found");
  assert.deepEqual(files.filter((f) => f.includes("[") && !known.has(f.slice(0, f.indexOf("/[")).replace(/\/(waiting|figures|items|departments|people)$/, "").replace("/console/attempts", "/console/results"))), []);
  assert.deepEqual([...known].filter((p) => !files.includes(p) && !p.startsWith("/me")), [], "in the table, not built");
});

const labels = (l: Entry[]) => l.map((e) => e.label).join(", ");

test("the owner's sections stay, with Home and Inbox above and Settings at the foot; setup and the agent aren't in it (FR-3, AC-4)", () => {
  assert.deepEqual(menuOf(PEOPLE.admin).map((s) => [s.name, labels(s.items)]), [
    [null, "Home, Inbox, My interviews"], ["Hiring", "Openings, Mandates, Drives, Candidates, Offers"], ["Tests", "Assessments, Question bank, Live monitor, Proctoring review, Results, Analytics"],
    ["Onboarding", "Joining"], ["People", "Employees, Organisation chart, Policies, Letters, Assets"], ["Time and payroll", "Attendance, Leave"], ["Training and performance", "Probation"], ["Exit", "Exits"], ["", "Settings"],
  ]);
  assert.deepEqual(menuOf(PEOPLE.recruiter).map((s) => labels(s.items)), ["Inbox", "Mandates"]);
  assert.deepEqual(menuOf(PEOPLE.viewer).map((s) => labels(s.items)), ["Home, Inbox", "Assessments"], "nothing to set up, so no Settings");
  assert.ok(sectioned(menuOf(PEOPLE["college-admin"])) && !sectioned(menuOf(PEOPLE.viewer)));
  for (const x of Object.values(PEOPLE)) assert.ok(menuOf(x).every((s) => s.items.every((i) => i.icon)), "each has a drawn icon");
});

test("the employee's menu, and what stands together as tabs (FR-10)", () => {
  assert.equal(labels(mineOf(PEOPLE.interviewer)), "My profile, Inbox, Time and leave, Documents, People, Help, My team, My desk");
  assert.equal(labels(mineOf(PEOPLE.employee)), "My profile, Inbox, Time and leave, Documents, People, Help");
  assert.equal(labels(tabsAt("/my/leave", tabGroups(PEOPLE.employee))), "Attendance, Leave, Roster, Calendar");
  assert.equal(labels(tabsAt("/my/team", tabGroups(PEOPLE.interviewer))), "Team, Attendance, Roster");
  const alone = { ...PEOPLE.employee, my: { ...PEOPLE.employee.my!, attendance: false, roster: false, leave: false } };
  assert.equal(labels(mineOf(alone)), "My profile, Inbox, Documents, People, Help", "nothing of time is set up");
  const leaveOnly = { ...alone, my: { ...alone.my, leave: true, employed: false } };
  assert.equal(mineOf(leaveOnly).find((e) => e.label === "Time and leave")?.href, "/my/leave");
  assert.deepEqual([tabsAt("/my/leave", tabGroups(leaveOnly)), tabsAt("/my/help", tabGroups(PEOPLE.employee))], [[], []], "one alone needs no tabs");
});

test("Settings in its groups, and only what one may change (FR-12 to FR-14, AC-4)", () => {
  const groups = (x: Opener) => settingsFor(x).map((g) => g.name);
  assert.deepEqual(groups(PEOPLE.admin), ["Company", "People", "Hiring", "Time and leave", "Joining and exit", "Letters", "Tests", "Agent", "Users and roles", "Connections", "Log"]);
  assert.ok(!groups(PEOPLE.hr).includes("Users and roles") && !groups(PEOPLE.hr).includes("Log"));
  assert.deepEqual(groups(who("HR", { agent: true })).includes("Agent"), true);
  assert.ok(!groups(who("HR", everyone)).includes("Agent"));
  const looks = made({ ASSETS: "SEE", QUESTIONS: "SEE", TIME: "SEE", EMPLOYEES: "SEE" });
  assert.deepEqual(groups(looks), [], "who only looks has nothing to set up");
  assert.ok(!offers(looks).has("/console/settings") && offers(looks).has("/console/desks") && offers(looks).has("/console/subjects"), "and still finds what it opens");
});

test("New offers what one may make (FR-2)", () => {
  assert.equal(labels(makeFor(PEOPLE.admin)), "Employee, Candidate, Job, Drive, Offer, Letter");
  assert.equal(labels(makeFor(PEOPLE["college-admin"])), "Candidate");
  assert.deepEqual([makeFor(PEOPLE.viewer), makeFor(PEOPLE.employee), makeFor(PEOPLE.recruiter)], [[], [], []]);
});

test("what moved is found under its old name (BR-3)", () => {
  const finds = (x: Opener, old: string) => findFor(x).filter((e) => `${e.label} ${e.words ?? ""}`.toLowerCase().includes(old.toLowerCase())).map((e) => path(e.href));
  for (const [old, href] of [["Dashboard", "/console"], ["Overview", "/console"], ["Structure", "/console/structure"], ["Agent", "/console/agent"], ["Pilot requests", "/console/pilots"], ["To send", "/console/to-send"], ["Audit log", "/console/settings/log"], ["SMTP", "/console/settings/email"], ["Organisations", "/console/colleges"], ["Desks", "/console/desks"], ["Users", "/console/admins"]]) assert.ok(finds(PEOPLE.admin, old).includes(href), old);
  for (const [old, href] of [["My record", "/my"], ["Approvals", "/my/approvals"], ["My tasks", "/my/tasks"], ["Directory", "/my/directory"], ["Leaving", "/my/leaving"], ["Refer someone", "/my/refer"], ["Apply for leave", "/my/leave"], ["Team roster", "/my/roster/team"], ["My roster", "/my/roster"]]) assert.ok(finds(PEOPLE.interviewer, old).includes(href), old);
});

test("one entry is lit: the one whose page it is, by whole parts of the address", () => {
  const menu = menuOf(PEOPLE.admin).flatMap((s) => s.items), lit = (p: string) => litBy(p, menu)?.label;
  assert.deepEqual(["/console", "/console/waiting/offers", "/console/figures/left", "/console/openings/abc", "/console/openings/form", "/console/employees/papers/setup", "/console/employees/x", "/console/structure", "/console/agent", "/console/admins/new", "/console/settings/log", "/console/to-send", "/console/openingsx"].map(lit),
    ["Home", "Home", "Home", "Openings", "Settings", "Settings", "Employees", "Settings", "Settings", "Settings", "Settings", "Inbox", undefined]);
  const mine = mineOf(PEOPLE.interviewer);
  assert.deepEqual(["/my", "/my/leave", "/my/attendance/team", "/my/directory", "/my/chart/people/x", "/my/approvals", "/my/desk/questions/1", "/my/leaving"].map((p) => litBy(p, mine)?.label), ["My profile", "Time and leave", "My team", "People", "People", "Inbox", "My desk", "My profile"]);
});

test("the bar at the bottom of a phone: what one has of five, the last being the whole menu (FR-11)", () => {
  const bar = (menu: Parameters<typeof barOf>[0]) => barOf(menu).map((e) => `${e.label} ${e.href}`);
  assert.deepEqual(bar(menuOf(PEOPLE.hr)), ["Home /console", "Inbox /console/inbox", "People /console/employees", "Hiring /console/openings"]);
  assert.deepEqual(bar(menuOf(PEOPLE.recruiter)), ["Inbox /console/inbox", "Hiring /console/mandates"]);
  assert.deepEqual(bar(menuOf(PEOPLE.viewer)), ["Home /console", "Inbox /console/inbox"]);
  assert.deepEqual(bar([{ name: null, items: mineOf(PEOPLE.interviewer) }]), ["Profile /my", "Inbox /my/inbox", "Time /my/attendance", "People /my/directory"]);
  const lit = (p: string, x: Opener) => litBy(p, barOf(menuOf(x)))?.label;
  assert.deepEqual([lit("/console/candidates/c", PEOPLE.hr), lit("/console/policies", PEOPLE.hr), lit("/console/results", PEOPLE.hr)], ["Hiring", "People", undefined]);
});

test("pages are found by every word typed, in any order; a name that starts so comes first", () => {
  const find = (q: string, x = PEOPLE.interviewer) => fits(q, findFor(x)).map((e) => e.label);
  assert.equal(find("leave apply")[0], "Apply for leave");
  assert.equal(find("LEAV")[0], "Leave"); assert.ok(find("leav").includes("Leaving"));
  assert.deepEqual([find("zzz"), find("  ")], [[], []]);
  assert.equal(find("offer", PEOPLE.admin)[0], "Offers");
  assert.ok(find("new employee", PEOPLE.admin).includes("Add an employee"));
});

test("to and from the attendance page the browser loads afresh, and nowhere else: location is allowed there alone", () => {
  assert.deepEqual([loadsAfresh("/my", "/my/attendance"), loadsAfresh("/my/attendance", "/my"), loadsAfresh("/my", "/my/attendance?x=1#y"), loadsAfresh("/my/attendance/team", "/my/leave"), loadsAfresh("/my", "/my/attendance/team")], [true, true, true, false, false]);
});
