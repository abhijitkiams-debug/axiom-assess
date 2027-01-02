/** Axiom's own roles (ADR-016, D1): fixed in the code, and a start for a company's own. Pure, for the pages and the server alike. */
import { MODULE_KEYS, MODULES, TICKS, type Levels, type Module, type Tick } from "../modules";
import type { Role } from "../session";

const HR_LEVELS = Object.fromEntries(MODULE_KEYS.map((m) => [m, "MANAGE"])) as Levels;
/** `copy`: what a copy of it starts with. What a company's own role can't be given isn't in it, so a copy of HR is less than HR. */
export const FIXED = [
  { key: "SUPER_ADMIN", name: "Company Admin", opens: "Everything in the company, with its users, roles and settings.", copy: null },
  { key: "HR", name: "HR", opens: "All of hiring, offers and joining, and the employees you choose. Approves offers, leave and exits.", copy: { levels: HR_LEVELS, ticks: Object.keys(TICKS) as Tick[] } },
  { key: "RECRUITER", name: "Field recruiter", opens: "The mandates given to them, and the people in those.", copy: { levels: { FIELD: "MANAGE" } as Levels, ticks: [] as Tick[] } },
  { key: "INTERVIEWER", name: "Interviewer", opens: "Their own interviews, and the results of tests whose team they are on.", copy: { levels: { INTERVIEWS: "SEE", CANDIDATES: "SEE" } as Levels, ticks: [] as Tick[] } },
  { key: "VIEWER", name: "Viewer", opens: "The results of tests whose team they are on. Nothing to change.", copy: { levels: { TESTS: "SEE", CANDIDATES: "SEE" } as Levels, ticks: [] as Tick[] } },
  { key: "COLLEGE_ADMIN", name: "Organisation Admin", opens: "One organisation: its candidates, tests and results.", copy: { levels: { CANDIDATES: "MANAGE", TESTS: "MANAGE", CAMPUS: "SEE" } as Levels, ticks: [] as Tick[] } },
] as const satisfies readonly { key: Role; name: string; opens: string; copy: { levels: Levels; ticks: Tick[] } | null }[];
export type FixedRole = (typeof FIXED)[number]["key"];
export const fixedRole = (key: string) => FIXED.find((r) => r.key === key);

/** In a form and an address: a fixed role is its name in the code, a company's own "made:" and its id. */
export const madeId = (role: string): string | null => (role.startsWith("made:") ? role.slice(5) : null);

/** The reach a role needs to be told (FR-6). Nobody is asked about what the role doesn't open. */
export type Asks = { organisation: boolean; organisations: boolean; openings: boolean; mandates: boolean; employees: boolean };
const PEOPLE: Module[] = ["OFFERS", "JOINING", "EMPLOYEES", "TIME", "LETTERS", "ASSETS", "PROBATION", "EXITS"];
export function asksOf(role: string, levels: Levels = {}): Asks {
  const any = (...m: Module[]) => m.some((x) => !!levels[x]);
  return {
    organisation: role === "COLLEGE_ADMIN", organisations: any("CAMPUS", "CANDIDATES", "TESTS", "INTERVIEWS"), openings: any("OPENINGS", "CANDIDATES", "TESTS", "INTERVIEWS"),
    mandates: any("FIELD"), employees: role === "HR" || any(...PEOPLE),
  };
}

/** What a tick adds, and where it works. */
export const TICK_ABOUT: Record<Tick, string> = {
  SALARY: "Amounts in offers, and the letters that say them.", PAPERS: "PAN, Aadhaar, police verification and what joiners send.", DOWNLOADS: "Lists as a file, and pages shared by a link.",
};
