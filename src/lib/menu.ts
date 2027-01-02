/** The console menu in sections (hr-home FR-A1, FR-A4). Pure. It only shows the way: every page asks for itself who may open it (BR-1). */
import { isHiringAdmin, isTeamRole, manages, sees, SUPER_ONLY_PAGES } from "./access";
import type { Module, Staff } from "./modules";
import type { Role } from "./session";

export type MenuItem = { href: string; label: string; icon: string; count?: number; waits?: string }; // icon: a single glyph keeps the bundle light
export type MenuSection = { name: string | null; items: MenuItem[] }; // null: the top, without a heading
export type MenuFor = {
  role: Role;
  staff?: Staff | null; // what a company-made role opens
  employees: boolean; // looks after somebody
  allPeople: boolean; // looks after every employee
  linked: boolean; // has a record of their own
  agent?: boolean; // may open the Agent page
  counts: Partial<Record<"toSend" | "interviews" | "offers" | "exits" | "leave" | "attendance" | "letters", number>>;
};

export function menuFor(x: MenuFor): MenuSection[] {
  const hiring = isHiringAdmin(x), admin = x.role === "SUPER_ADMIN";
  const people = (m: Module) => x.employees && sees(x, m), everyone = (m: Module) => x.allPeople && sees(x, m);
  const own = (m: Module) => sees(x, m) || x.role === "COLLEGE_ADMIN"; // an Organisation Admin's pages, of their own organisation
  const setsUp = x.employees && (hiring || (x.allPeople && manages(x, "EMPLOYEES")));
  const item = (path: string, label: string, icon: string, may = true, waiting?: { n?: number; waits: string }): MenuItem[] =>
    may ? [{ href: `/console${path}`, label, icon, ...(waiting?.n && { count: waiting.n, waits: waiting.waits }) }] : [];
  const setup = (path: string, label: string, icon: string) => item(path, label, icon, admin && (SUPER_ONLY_PAGES as readonly string[]).includes(`/console${path}`));
  const record: MenuItem[] = x.linked ? [{ href: "/my", label: "My record", icon: "☺" }] : [], mandates = (may: boolean) => item("/mandates", "Mandates", "⚐", may);
  const toSend = item("/to-send", "To send", "↗", !!x.counts.toSend, { n: x.counts.toSend, waits: "to send" }), agent = item("/agent", "Agent", "↻", !!x.agent);
  if (x.role === "RECRUITER") return [{ name: null, items: [...mandates(true), ...toSend, ...record] }];
  const sections: MenuSection[] = [
    { name: null, items: [
      ...item("", hiring || x.role === "STAFF" ? "Dashboard" : "Overview", "◎"), ...item("/interviews", "My interviews", "◷", sees(x, "INTERVIEWS") || x.role === "INTERVIEWER", { n: x.counts.interviews, waits: "to answer" }),
      ...toSend, ...agent, ...record,
    ] },
    { name: "Hiring", items: [
      ...item("/openings", "Openings", "⊕", sees(x, "OPENINGS")), ...mandates(sees(x, "FIELD")), ...item("/drives", "Drives", "⇶", own("CAMPUS")), ...item("/candidates", "Candidates", "☰", own("CANDIDATES")),
      ...item("/offers", "Offers", "✎", people("OFFERS"), { n: x.counts.offers, waits: "to approve" }),
    ] },
    { name: "Tests", items: [
      ...item("/assessments", "Assessments", "▤", own("TESTS") || isTeamRole(x)), ...item("/questions", "Question bank", "◇", sees(x, "QUESTIONS")), ...item("/subjects", "Subjects", "◈", sees(x, "QUESTIONS")), ...item("/colleges", "Organisations", "▦", hiring),
      ...item("/monitor", "Live monitor", "●", own("TESTS")), ...item("/violations", "Proctoring review", "⚑", own("TESTS")), ...item("/results", "Results", "▲", own("TESTS")), ...item("/analytics", "Analytics", "◔", own("TESTS")),
    ] },
    { name: "Onboarding", items: item("/joining", "Joining", "⇥", people("JOINING")) },
    { name: "People", items: [
      ...item("/employees", "Employees", "❖", people("EMPLOYEES")), ...item("/chart", "Organisation chart", "⑃", people("EMPLOYEES")), ...item("/structure", "Structure", "⊞", setsUp), ...item("/groups", "Groups", "◍", setsUp), ...item("/policies", "Policies", "§", people("LETTERS")),
      ...item("/letters", "Letters", "¶", people("LETTERS"), { n: x.counts.letters, waits: "to answer" }), ...item("/assets", "Assets", "▣", everyone("ASSETS")), ...item("/desks", "Desks", "◫", everyone("ASSETS")),
    ] },
    { name: "Time and payroll", items: [
      ...item("/attendance", "Attendance", "◴", people("TIME"), { n: x.counts.attendance, waits: "to answer" }), ...item("/leave", "Leave", "☀", people("TIME"), { n: x.counts.leave, waits: "to answer" }),
    ] },
    { name: "Training and performance", items: item("/probation", "Probation", "◐", people("PROBATION")) },
    { name: "Exit", items: item("/exits", "Exits", "⇤", people("EXITS"), { n: x.counts.exits, waits: "to answer" }) },
    { name: "Setup", items: [...setup("/admins", "Users", "◉"), ...setup("/settings", "Settings", "⚙"), ...setup("/pilots", "Pilot requests", "✉")] },
  ];
  return sections.filter((s) => s.items.length > 0);
}

/** With fewer pages than this, headings only get in the way. */
export const sectioned = (menu: MenuSection[]) => menu.reduce((n, s) => n + s.items.length, 0) >= 8;

/** By whole parts of the address, so Openings doesn't light up for a page that only starts the same. The lists behind the dashboard's numbers belong to it. */
export const isHere = (path: string, href: string) =>
  path === href || (href === "/console" ? /^\/console\/(waiting|figures)(\/|$)/.test(path) : path.startsWith(`${href}/`));
