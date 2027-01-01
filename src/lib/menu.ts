/** The console menu in sections (hr-home FR-A1, FR-A4). Pure. It only shows the way: every page asks for itself who may open it (BR-1). */
import { isHiringAdmin, isTeamRole, SUPER_ONLY_PAGES } from "./access";
import type { Role } from "./session";

export type MenuItem = { href: string; label: string; icon: string; count?: number; waits?: string }; // icon: a single glyph keeps the bundle light
export type MenuSection = { name: string | null; items: MenuItem[] }; // null: the top, without a heading
export type MenuFor = {
  role: Role;
  employees: boolean; // may open employee pages
  allPeople: boolean; // looks after every employee
  linked: boolean; // has a record of their own
  mandates?: boolean; // field hiring is on
  agent?: boolean; // may open the Agent page
  counts: Partial<Record<"toSend" | "interviews" | "offers" | "exits" | "leave" | "attendance" | "letters", number>>;
};

export function menuFor(x: MenuFor): MenuSection[] {
  const hiring = isHiringAdmin(x), team = isTeamRole(x), admin = x.role === "SUPER_ADMIN";
  const item = (path: string, label: string, icon: string, may = true, waiting?: { n?: number; waits: string }): MenuItem[] =>
    may ? [{ href: `/console${path}`, label, icon, ...(waiting?.n && { count: waiting.n, waits: waiting.waits }) }] : [];
  const setup = (path: string, label: string, icon: string) => item(path, label, icon, admin && (SUPER_ONLY_PAGES as readonly string[]).includes(`/console${path}`));
  const record: MenuItem[] = x.linked ? [{ href: "/my", label: "My record", icon: "☺" }] : [], mandates = (may: boolean) => item("/mandates", "Mandates", "⚐", may);
  const toSend = item("/to-send", "To send", "↗", !!x.counts.toSend, { n: x.counts.toSend, waits: "to send" }), agent = item("/agent", "Agent", "↻", !!x.agent);
  if (x.role === "RECRUITER") return [{ name: null, items: [...mandates(true), ...toSend, ...record] }];
  const sections: MenuSection[] = [
    { name: null, items: [
      ...item("", hiring ? "Dashboard" : "Overview", "◎"), ...item("/interviews", "My interviews", "◷", hiring || x.role === "INTERVIEWER", { n: x.counts.interviews, waits: "to answer" }),
      ...toSend, ...agent, ...record,
    ] },
    { name: "Hiring", items: [
      ...item("/openings", "Openings", "⊕", hiring), ...mandates(hiring && !!x.mandates), ...item("/drives", "Drives", "⇶", !team), ...item("/candidates", "Candidates", "☰", !team),
      ...item("/offers", "Offers", "✎", x.employees, { n: x.counts.offers, waits: "to approve" }),
    ] },
    { name: "Tests", items: [
      ...item("/assessments", "Assessments", "▤"), ...item("/questions", "Question bank", "◇", hiring), ...item("/subjects", "Subjects", "◈", hiring), ...item("/colleges", "Colleges", "▦", hiring),
      ...item("/monitor", "Live monitor", "●", !team), ...item("/violations", "Proctoring review", "⚑", !team), ...item("/results", "Results", "▲", !team), ...item("/analytics", "Analytics", "◔", !team),
    ] },
    { name: "Onboarding", items: item("/joining", "Joining", "⇥", x.employees) },
    { name: "People", items: [
      ...item("/employees", "Employees", "❖", x.employees), ...item("/chart", "Organisation chart", "⑃", x.employees), ...item("/structure", "Structure", "⊞", x.employees), ...item("/groups", "Groups", "◍", x.employees), ...item("/policies", "Policies", "§", x.employees),
      ...item("/letters", "Letters", "¶", x.employees, { n: x.counts.letters, waits: "to answer" }), ...item("/assets", "Assets", "▣", x.allPeople), ...item("/desks", "Desks", "◫", x.allPeople),
    ] },
    { name: "Time and payroll", items: [
      ...item("/attendance", "Attendance", "◴", x.employees, { n: x.counts.attendance, waits: "to answer" }), ...item("/leave", "Leave", "☀", x.employees, { n: x.counts.leave, waits: "to answer" }),
    ] },
    { name: "Training and performance", items: item("/probation", "Probation", "◐", x.employees) },
    { name: "Exit", items: item("/exits", "Exits", "⇤", x.employees, { n: x.counts.exits, waits: "to answer" }) },
    { name: "Setup", items: [...setup("/admins", "Users", "◉"), ...setup("/settings", "Settings", "⚙"), ...setup("/pilots", "Pilot requests", "✉")] },
  ];
  return sections.filter((s) => s.items.length > 0);
}

/** With fewer pages than this, headings only get in the way. */
export const sectioned = (menu: MenuSection[]) => menu.reduce((n, s) => n + s.items.length, 0) >= 8;

/** By whole parts of the address, so Openings doesn't light up for a page that only starts the same. The lists behind the dashboard's numbers belong to it. */
export const isHere = (path: string, href: string) =>
  path === href || (href === "/console" ? /^\/console\/(waiting|figures)(\/|$)/.test(path) : path.startsWith(`${href}/`));
