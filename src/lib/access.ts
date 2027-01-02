/** Pure access rules (no auth/db imports, so node:test can load it). */
import { may, type Module } from "./modules";
import type { Role, SessionUser } from "./session";

export const HIRING_ROLES = ["SUPER_ADMIN", "HR"] as const;
export const TEAM_ROLES = ["INTERVIEWER", "VIEWER"] as const;
export const CONSOLE_ROLES = ["SUPER_ADMIN", "HR", "COLLEGE_ADMIN", "INTERVIEWER", "VIEWER"] as const;

/** Who may open mandate pages. Recruiter isn't a console role, so every other console page stays shut to it (ADR-013). */
export const MANDATE_ROLES = ["SUPER_ADMIN", "HR", "RECRUITER"] as const;
/** What lets an employee in is for anyone with a record of their own, so a recruiter or a company-made role may too. Whether they have one is checked there. */
export const opens = (roles: readonly string[], role: Role) => roles.includes(role) || ((role === "RECRUITER" || role === "STAFF") && roles.includes("EMPLOYEE"));

/** Platform pages only the Super Admin may open. This list drives the nav only; each page gates itself with requireRole("SUPER_ADMIN"). */
export const SUPER_ONLY_PAGES = ["/console/settings", "/console/admins", "/console/pilots"] as const;

export const isHiringAdmin = (u: { role: Role }) => (HIRING_ROLES as readonly Role[]).includes(u.role);
/** HR and Company Admin, or a company-made role that has the module. Ask it where a page or an action let only those two in. */
export const sees = (u: Pick<SessionUser, "role" | "staff">, m: Module) => isHiringAdmin(u) || may(u, m, "SEE");
export const manages = (u: Pick<SessionUser, "role" | "staff">, m: Module) => isHiringAdmin(u) || may(u, m, "MANAGE");
/** Who can have interviews of their own: an interviewer, HR, or a company-made role with Interviews. In SQL: INTERVIEWS in calendar-server.ts. */
export const interviews = (u: Pick<SessionUser, "role" | "staff">) => u.role === "INTERVIEWER" || sees(u, "INTERVIEWS");
export const isTeamRole = (u: { role: Role }) => (TEAM_ROLES as readonly Role[]).includes(u.role);
export const isSuperAdmin = (u: { role: Role }) => u.role === "SUPER_ADMIN";

/** Server actions can be called with any serialisable value; ids must be non-empty bounded strings before they reach Prisma. */
export const isId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 64;

/**
 * Super Admin manages any user; every other console role manages candidates only. Not one who signs in as an employee with that account:
 * whoever resets that password gets into the company's records, so it is done on the employee record (src/lib/people/signins.ts).
 */
export const canManageUser = (actor: { role: Role }, target: { role: Role; employee: object | null }) => isSuperAdmin(actor) || (target.role === "CANDIDATE" && !target.employee);

/** Returns a refusal message for a staff role/active change, or null when allowed. */
export function staffChangeAllowed(
  actor: { id: string },
  target: { id: string; role: Role; active: boolean },
  change: { role?: Role; active?: boolean },
  activeSuperAdmins: number,
): string | null {
  if (target.role === "CANDIDATE" || change.role === "CANDIDATE") return "Candidates are managed on the Candidates page.";
  if (actor.id === target.id && ((change.role !== undefined && change.role !== target.role) || change.active === false)) return "You cannot change your own role or deactivate yourself.";
  const losesSuper = target.role === "SUPER_ADMIN" && target.active && ((change.role !== undefined && change.role !== "SUPER_ADMIN") || change.active === false);
  if (losesSuper && activeSuperAdmins <= 1) return "There must be at least one active Company Admin.";
  return null;
}

/** "" for department or batch means all. */
export type Assignment = { collegeId: string; department: string; batch: string };

/** Branch/batch compare trimmed and without case, like the option lists. */
const sameGroup = (assigned: string, mine: string | null | undefined) => assigned === "" || assigned.trim().toLowerCase() === (mine ?? "").trim().toLowerCase();

export function matchesAssignment(
  c: { collegeId: string | null; department?: string | null; batch?: string | null },
  a: Assignment,
): boolean {
  return c.collegeId !== null && c.collegeId === a.collegeId && sameGroup(a.department, c.department) && sameGroup(a.batch, c.batch);
}

export type CandidateFacts = {
  candidateId: string;
  collegeId: string | null;
  department: string | null;
  batch: string | null;
  teamAssessments: { assignments: Assignment[]; hasAttempt: boolean }[];
};
export type CandidateView = "self" | "full" | "fields" | null;

export function candidateView(u: { id: string; role: Role; collegeId: string | null }, f: CandidateFacts): CandidateView {
  if (u.role === "CANDIDATE") return u.id === f.candidateId ? "self" : null;
  if (isHiringAdmin(u)) return "full";
  if (isTeamRole(u)) {
    return f.teamAssessments.some((t) => t.hasAttempt || t.assignments.some((a) => matchesAssignment(f, a))) ? "full" : null;
  }
  if (u.role === "COLLEGE_ADMIN" && u.collegeId !== null && u.collegeId === f.collegeId) return "fields";
  return null;
}
