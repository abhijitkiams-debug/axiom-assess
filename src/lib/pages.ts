/**
 * Every page once: where it stands, what else it is called, and who is offered it (ADR-020). The menu, Settings, New and search are this table, filtered. Pure.
 * It only shows the way: every page asks for itself who may open it. tests/unit/pages.test.ts holds the two to each other, so a new page isn't finished until it is here.
 */
import { interviews, isHiringAdmin, isTeamRole, manages, sees } from "./access";
import type { IconName } from "./icons";
import type { Entry, Section } from "./lit";
import { tick, type Module, type Staff } from "./modules";
import type { Role } from "./session";

export { litBy, sectioned, type Entry, type Section } from "./lit";

/** What decides which pages somebody is offered. */
export type Opener = {
  role: Role;
  staff: Staff | null; // what a company-made role opens
  employees: boolean; // looks after somebody
  allPeople: boolean; // looks after every employee
  agent: boolean; // may open the Agent
  fieldPapers: boolean; // papers are asked for in field hiring
  staffPapers: boolean; // and of employees
  my: My | null; // their own record, if they have one
};
/** What their own side has for them. */
export type My = { employed: boolean; team: boolean; attendance: boolean; leave: boolean; roster: boolean; teamAttendance: boolean; teamRoster: boolean; desk: boolean };

const SECTIONS = ["Hiring", "Tests", "Onboarding", "People", "Time and payroll", "Training and performance", "Exit"] as const; // the owner's, in the order a person goes through them
const GROUPS = ["Company", "People", "Hiring", "Time and leave", "Joining and exit", "Letters", "Tests", "Agent", "Users and roles", "Connections", "Log"] as const;
type At =
  | { menu: (typeof SECTIONS)[number] | "top" }
  | { set: (typeof GROUPS)[number]; about: string; /** Who changes it, where more may look. */ changes?: (x: Opener) => boolean }
  | { mine: string; /** Its name among the tabs, where several share an entry. */ tab?: string }
  | { make: string };
type Page = Entry & { may: (x: Opener) => boolean; at?: At };

/* Who */
type May = (x: Opener) => boolean;
const console_: May = (x) => x.role !== "EMPLOYEE" && x.role !== "CANDIDATE", home: May = (x) => console_(x) && x.role !== "RECRUITER";
const admin: May = (x) => x.role === "SUPER_ADMIN", hr: May = (x) => isHiringAdmin(x);
const see = (m: Module): May => (x) => sees(x, m), manage = (m: Module): May => (x) => manages(x, m);
const org = (may: May): May => (x) => may(x) || x.role === "COLLEGE_ADMIN"; // an Organisation Admin's pages, of their own organisation
/** Employee pages: for who looks after somebody, and what reaches every record for who looks after everyone. */
const some = (may: May): May => (x) => x.employees && may(x), every = (may: May): May => (x) => x.allPeople && may(x);
const shapes = some((x) => hr(x) || (x.allPeople && manages(x, "EMPLOYEES")));
const field: May = (x) => x.role === "RECRUITER" || sees(x, "FIELD"), runsField: May = (x) => hr(x) || (!!x.staff?.allMandates && manages(x, "FIELD"));
const starts: May = (x) => hr(x) || (manages(x, "OPENINGS") && x.staff?.openings === null);
const adds: May = (x) => x.role === "COLLEGE_ADMIN" || manages(x, "CANDIDATES") || manages(x, "OPENINGS");
const offers = some((x) => manages(x, "OFFERS") && tick(x, "SALARY"));
const readsPapers = some((x) => x.staffPapers && sees(x, "EMPLOYEES") && tick(x, "PAPERS"));
const own = (may: (my: My) => boolean = () => true): May => (x) => !!x.my && may(x.my);

const page = (href: string, label: string, may: May, x: Partial<Omit<Page, "href" | "label" | "may">> = {}): Page => ({ href, label, may, ...x });
const menu = (at: (typeof SECTIONS)[number] | "top", icon: IconName, href: string, label: string, may: May, words?: string): Page => page(href, label, may, { icon, words, at: { menu: at } });
const set = (group: (typeof GROUPS)[number], href: string, label: string, may: May, about: string, words?: string, changes?: May): Page => page(href, label, may, { words, at: { set: group, about, changes } });
const mine = (entry: string, icon: IconName, href: string, label: string, may: May, words?: string, tab?: string): Page => page(href, label, may, { icon, words, at: { mine: entry, tab } });
const make = (name: string, href: string, label: string, may: May): Page => page(href, label, may, { words: "new add create", at: { make: name } });

export const PAGES: Page[] = [
  menu("top", "home", "/console", "Home", home, "dashboard overview"),
  menu("top", "inbox", "/console/inbox", "Inbox", console_, "waiting approvals to do"),
  menu("top", "interview", "/console/interviews", "My interviews", interviews, "feedback scorecards times"),
  page("/console/to-send", "Messages to send", console_, { words: "to send whatsapp reminders" }),

  menu("Hiring", "opening", "/console/openings", "Openings", see("OPENINGS"), "jobs vacancies"),
  menu("Hiring", "mandate", "/console/mandates", "Mandates", field, "field hiring cities lenders"),
  menu("Hiring", "drive", "/console/drives", "Drives", org(see("CAMPUS")), "campus walk-in"),
  menu("Hiring", "candidate", "/console/candidates", "Candidates", org(see("CANDIDATES")), "students applicants experienced resumes"),
  menu("Hiring", "offer", "/console/offers", "Offers", some(see("OFFERS")), "offer letters salary approve"),
  page("/console/candidates/upload", "Upload candidates from a file", adds, { words: "import students spreadsheet" }),
  page("/console/mandates/exceptions", "Mandate exceptions", field),
  page("/console/mandates/figures", "Field hiring figures", field, { words: "numbers reports" }),
  page("/console/mandates/backed-out", "People who backed out", field),
  page("/console/mandates/papers", "Field hiring papers", (x) => field(x) && x.fieldPapers, { words: "documents verification expiring" }),
  page("/console/mandates/new", "New mandate", runsField, { words: "add create" }),
  page("/console/mandates/import", "Import mandates", runsField, { words: "upload spreadsheet" }),
  page("/console/packs", "Lender packs", some((x) => hr(x) && x.fieldPapers), { words: "papers download zip" }),

  menu("Tests", "test", "/console/assessments", "Assessments", (x) => org(see("TESTS"))(x) || isTeamRole(x), "tests exams"),
  menu("Tests", "question", "/console/questions", "Question bank", see("QUESTIONS")),
  menu("Tests", "live", "/console/monitor", "Live monitor", org(see("TESTS")), "proctoring now"),
  menu("Tests", "flag", "/console/violations", "Proctoring review", org(see("TESTS")), "flags violations integrity"),
  menu("Tests", "result", "/console/results", "Results", org(see("TESTS")), "scores ranks"),
  menu("Tests", "chart", "/console/analytics", "Analytics", org(see("TESTS")), "figures reports"),
  page("/console/assessments/new", "New assessment", org(manage("TESTS")), { words: "test exam add create" }),
  page("/console/questions/new", "New question", manage("QUESTIONS"), { words: "add create" }),
  page("/console/questions/ai", "Draft questions with AI", manage("QUESTIONS")),
  page("/console/questions/dsa", "Coding questions", see("QUESTIONS"), { words: "dsa" }),

  menu("Onboarding", "joining", "/console/joining", "Joining", some(see("JOINING")), "onboarding new joiners documents"),

  menu("People", "people", "/console/employees", "Employees", some(see("EMPLOYEES")), "staff records people"),
  menu("People", "tree", "/console/chart", "Organisation chart", some(see("EMPLOYEES")), "hierarchy managers reporting"),
  menu("People", "policy", "/console/policies", "Policies", some(see("LETTERS"))),
  menu("People", "letter", "/console/letters", "Letters", some(see("LETTERS")), "proof of employment requests"),
  menu("People", "asset", "/console/assets", "Assets", every(see("ASSETS")), "laptops items equipment"),
  page("/console/employees/import", "Import employees", every(manage("EMPLOYEES")), { words: "upload spreadsheet move in" }),
  page("/console/employees/sign-ins", "Employees’ sign-ins", some(hr), { words: "logins accounts" }),
  page("/console/employees/papers", "Employee papers", readsPapers, { words: "missing expiring pan aadhaar documents" }),
  page("/console/chart/gaps", "Gaps in the organisation chart", some(manage("EMPLOYEES")), { words: "no manager" }),
  page("/console/policies/new", "New policy", every(manage("LETTERS")), { words: "add create publish" }),
  page("/console/assets/import", "Import assets", every(manage("ASSETS")), { words: "upload spreadsheet" }),
  page("/console/desks/questions", "Questions to desks", every(see("ASSETS")), { words: "helpdesk tickets help" }),

  menu("Time and payroll", "attendance", "/console/attendance", "Attendance", some(see("TIME")), "corrections overtime hours"),
  menu("Time and payroll", "leave", "/console/leave", "Leave", some(see("TIME")), "holidays balances away"),
  page("/console/attendance/roster", "Rosters", some(see("TIME")), { words: "shifts weeks" }),
  page("/console/attendance/files", "Attendance from a device", every(manage("TIME")), { words: "biometric upload files" }),
  menu("Training and performance", "probation", "/console/probation", "Probation", some(see("PROBATION")), "confirm extend"),
  menu("Exit", "exit", "/console/exits", "Exits", some(see("EXITS")), "resignations leaving last day"),

  make("Employee", "/console/employees/new", "Add an employee", some(manage("EMPLOYEES"))),
  make("Candidate", "/console/candidates/new", "Add a candidate", adds),
  make("Job", "/console/openings/new", "New opening", starts),
  make("Drive", "/console/drives#new", "New drive", manage("CAMPUS")),
  make("Offer", "/console/offers/new", "New offer", offers),
  make("Letter", "/console/letters?tab=several", "Write a letter", some(manage("LETTERS"))),

  page("/console/settings", "Settings", (x) => settingsFor(x).length > 0, { icon: "settings", words: "setup configure" }),
  set("Company", "/console/settings/company", "Company", admin, "Its name and web address.", "slug"),
  set("Company", "/console/settings/branding", "Branding and certificates", admin, "Platform name, support email, who signs certificates.", "logo url signatory"),
  set("Company", "/console/structure", "Structure", shapes, "Legal entities, locations, departments, grades.", "branches offices designations cost centres"),
  set("Company", "/console/pilots", "Pilot requests", admin, "Organisations that asked to try Axiom."),
  set("People", "/console/groups", "Groups", shapes, "Who works together, for leave, attendance and policies."),
  set("People", "/console/desks", "Desks", every(see("ASSETS")), "Who looks after items and answers questions.", "helpdesk it admin", every(manage("ASSETS"))),
  set("People", "/console/settings/help", "Help", admin, "The harassment contact, and how long questions are kept.", "committee posh questions"),
  set("People", "/console/employees/papers/setup", "Employee papers", admin, "What employees hand in, and the words they agree to.", "consent pan aadhaar further details"),
  set("People", "/console/settings/late", "When something is late", admin, "How many working days each thing may wait.", "limits dashboard days"),
  set("Hiring", "/console/candidates/roles", "Job roles", hr, "Roles, with their interview rounds.", "plan rounds strategy"),
  set("Hiring", "/console/openings/form", "Application form", starts, "What applicants are asked.", "fields questions apply"),
  set("Hiring", "/console/mandates/setup", "Field hiring", runsField, "Cities, lenders, agencies, papers and waiting days.", "mandates lists"),
  set("Hiring", "/console/colleges", "Organisations", hr, "Who you hold drives and tests with.", "campus branches batches"),
  set("Time and leave", "/console/attendance/setup", "Attendance", every(manage("TIME")), "Shifts, places and rules.", "overtime geofence"),
  set("Time and leave", "/console/leave/setup", "Leave", every(manage("TIME")), "Types, policies, holidays and the year’s end.", "policy"),
  set("Time and leave", "/console/leave/opening", "Opening leave balances", every(manage("TIME")), "What people already have, from a file.", "import"),
  set("Joining and exit", "/console/joining/setup", "Joining", every(manage("JOINING")), "Documents and tasks for who joins.", "onboarding checklist"),
  set("Joining and exit", "/console/exits/setup", "Exits", every(manage("EXITS")), "Notice, probation and tasks for who leaves.", "checklist"),
  set("Letters", "/console/offers/templates", "Letter templates", every(manage("LETTERS")), "The wording of offers and every other letter."),
  set("Tests", "/console/subjects", "Subjects", see("QUESTIONS"), "How the question bank is sorted.", "topics", manage("QUESTIONS")),
  set("Tests", "/console/settings/proctoring", "Proctoring data", admin, "How long flags, snapshots and ID photos are kept.", "retention delete"),
  set("Tests", "/console/settings/ai", "AI provider", admin, "For profiles, summaries and drafting.", "key model integrations"),
  set("Agent", "/console/agent", "Agent", (x) => hr(x) && x.agent, "On and off, what it chases, who answers for it, and what it did.", "chases reminders messages automatic"),
  set("Users and roles", "/console/admins", "Users", admin, "Who signs in to the console, and what they reach.", "admins accounts access"),
  set("Users and roles", "/console/admins/roles", "Roles", admin, "Roles you make, by module.", "permissions access"),
  set("Connections", "/console/settings/email", "Email", admin, "The server Axiom sends from.", "smtp mail"),
  set("Log", "/console/settings/log", "Log", admin, "The latest 40 things done, and by whom.", "audit log history"),

  mine("My profile", "profile", "/my", "My profile", own(), "my record details items"),
  mine("Inbox", "inbox", "/my/inbox", "Inbox", own(), "waiting to do"),
  mine("Time and leave", "leave", "/my/attendance", "Attendance", own((m) => m.attendance), "mark in out correction"),
  mine("Time and leave", "leave", "/my/leave", "Leave", own((m) => m.leave), "my leave balance holidays"),
  mine("Time and leave", "leave", "/my/roster", "Roster", own((m) => m.roster), "my roster shifts swap"),
  mine("Time and leave", "leave", "/my/calendar", "Calendar", own((m) => m.leave && m.employed), "who is away"),
  mine("Documents", "document", "/my/documents", "Documents", own(), "letters policies payslip papers"),
  mine("People", "people", "/my/directory", "Directory", own((m) => m.employed), "colleagues phone email"),
  mine("People", "people", "/my/chart", "Organisation", own((m) => m.employed), "chart managers"),
  mine("People", "people", "/my/refer", "Refer someone", own((m) => m.employed), "jobs friend referral"),
  mine("Help", "help", "/my/help", "Help", own(), "ask question desk harassment"),
  mine("My team", "team", "/my/team", "My team", own((m) => m.team), "reports", "Team"),
  mine("My team", "team", "/my/attendance/team", "Team attendance", own((m) => m.teamAttendance), undefined, "Attendance"),
  mine("My team", "team", "/my/roster/team", "Team roster", own((m) => m.teamRoster), undefined, "Roster"),
  mine("My desk", "desk", "/my/desk", "My desk", own((m) => m.desk), "items assets", "Items"),
  mine("My desk", "desk", "/my/desk/questions", "Questions to my desk", own((m) => m.desk), undefined, "Questions"),
  page("/my/leave", "Apply for leave", own((m) => m.leave), { words: "day off holiday sick" }),
  page("/my/attendance", "Mark attendance", own((m) => m.attendance), { words: "check in out punch" }),
  page("/my/approvals", "Approvals", own(), { words: "team leave corrections leaving probation" }),
  page("/my/tasks", "My tasks", own(), { words: "confirm items joining" }),
  page("/my/to-send", "My messages to send", own(), { words: "to send whatsapp" }),
  page("/my/leaving", "Leaving", own((m) => m.employed), { words: "resign resignation exit notice last day" }),
  page("/account/password", "Change password", () => true),
  page("/account/calendar", "Google Calendar", interviews, { words: "connect interviews" }),
  page("/me", "My tests", (x) => x.role === "CANDIDATE" && !!x.my),
];

/** What lights an entry besides its own address. */
const UNDER: Record<string, string[]> = {
  "/console": ["/console/waiting", "/console/figures"], "/console/inbox": ["/console/to-send"], "/console/offers": [], "/console/mandates": ["/console/packs"],
  "/my": ["/my/leaving"], "/my/inbox": ["/my/approvals", "/my/tasks", "/my/to-send"],
};
/** Of those, never a page they aren't offered: the menu goes to the browser. */
const under = ({ href }: Page, x: Opener) => UNDER[href]?.filter((h) => !PAGES.some((p) => p.href === h && !p.may(x)));
const entry = ({ href, label, icon, words }: Page, under?: string[]): Entry => ({ href, label, ...(icon && { icon }), ...(words && { words }), ...(under?.length && { under }) });

/** The menu of the HR side. */
export function menuOf(x: Opener): Section[] {
  const at = (name: string) => PAGES.filter((p) => p.at && "menu" in p.at && p.at.menu === name && p.may(x)).map((p) => entry(p, under(p, x)));
  const settings = PAGES.find((p) => p.href === "/console/settings")!, inSettings = PAGES.filter((p) => p.at && "set" in p.at && p.may(x)).map((p) => p.href);
  return [{ name: null, items: at("top") }, ...SECTIONS.map((name) => ({ name, items: at(name) })), { name: "", items: settings.may(x) ? [entry(settings, inSettings)] : [] }].filter((s) => s.items.length > 0);
}

const MINE = [...new Set(PAGES.flatMap((p) => (p.at && "mine" in p.at ? [p.at.mine] : [])))];
const shared = (name: string, x: Opener) => PAGES.flatMap((p) => (p.at && "mine" in p.at && p.at.mine === name && p.may(x) ? [{ ...entry(p, under(p, x)), label: p.at.tab ?? p.label }] : []));
/** The menu of one's own side. What belongs together is one entry, which opens the first page they have of it. */
export const mineOf = (x: Opener): Entry[] => MINE.flatMap((name): Entry[] => { const all = shared(name, x); return all.length ? [{ ...all[0], label: name, under: all.flatMap((e) => [e.href, ...(e.under ?? [])]).slice(1) }] : []; });
/** Those entries that hold several pages. */
export const tabGroups = (x: Opener): Entry[][] => MINE.map((name) => shared(name, x)).filter((g) => g.length > 1);

export type SettingsGroup = { name: string; items: (Entry & { about: string })[] };
/** What this person may change, in groups. */
export const settingsFor = (x: Opener): SettingsGroup[] =>
  GROUPS.map((name) => ({ name, items: PAGES.flatMap((p) => (p.at && "set" in p.at && p.at.set === name && p.may(x) && (p.at.changes ?? p.may)(x) ? [{ ...entry(p), about: p.at.about }] : [])) })).filter((g) => g.items.length > 0);

/** What this person may make, for New. */
export const makeFor = (x: Opener): Entry[] => PAGES.flatMap((p) => (p.at && "make" in p.at && p.may(x) ? [{ href: p.href, label: p.at.make }] : []));

/** Everything this person is offered, for search. Two pages of one name say whose they are. */
export function findFor(x: Opener): (Entry & { where: string })[] {
  const both = console_(x) && !!x.my;
  return PAGES.filter((p) => p.may(x)).map((p) => {
    const at = p.at, where = !at ? (both && p.href.startsWith("/my") ? "My work" : "") : "menu" in at ? (at.menu === "top" ? "" : at.menu) : "set" in at ? `Settings, ${at.set}` : "mine" in at ? (both ? "My work" : at.mine === p.label ? "" : at.mine) : "New";
    return { ...entry(p), where };
  });
}
