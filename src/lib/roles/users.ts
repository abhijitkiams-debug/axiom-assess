/** Who has which role, and whose records they reach (roles-and-users FR-5 to FR-9, DESIGN section 8). Only the Company Admin's pages and actions call these (BR-2). */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { isTeamRole, staffChangeAllowed } from "../access";
import { hashPassword } from "../auth";
import { prisma } from "../db";
import { levelsFrom } from "../modules";
import { companyToday, PAGE } from "../people/access";
import { lastingAdmins, peopleWrite, Refused, type Tx } from "../people/changes";
import { hasLeft } from "../people/fields";
import type { Role } from "../session";
import { generatePassword, isUniqueViolation } from "../students";
import { asksOf, fixedRole, madeId, type Asks } from "./fixed";

type Admin = { id: string };
/** `role`: see fixed.ts, or EMPLOYEE for someone who goes back to being one and nothing more. */
export type UserInput = {
  id: string | null; name: string; email: string; role: string; collegeId: string | null;
  organisations: "none" | "all" | "chosen"; organisationIds: string[]; openings: "all" | "given"; mandates: "all" | "given";
  employees: "none" | "everyone" | "chosen"; entityIds: string[]; locationIds: string[];
};

const WITH = { staffAccess: { include: { role: true } }, employeeAccess: true, employee: { select: { id: true, periods: { select: { joinedOn: true, lastDay: true } } } } } satisfies Prisma.UserInclude;
type Account = Prisma.UserGetPayload<{ include: typeof WITH }>;
const asksFor = (u: Pick<Account, "role" | "staffAccess">) => asksOf(u.role, levelsFrom(u.staffAccess?.role.levels));

/** For the log: the role and its reach, never a name or an email of the person. */
function logged(u: Account): Prisma.InputJsonObject {
  const asks = asksFor(u), s = u.staffAccess, e = u.employeeAccess;
  return {
    role: u.role, ...(s && { roleName: s.role.name }), ...(asks.organisation && { organisation: u.collegeId }),
    ...(s && asks.organisations && { organisations: s.allOrganisations ? "all" : s.organisationIds }), ...(s && asks.openings && { openings: s.allOpenings ? "all" : "given" }),
    ...(s && asks.mandates && { mandates: s.allMandates ? "all" : "given" }), ...(e && asks.employees && { employees: e.everyone ? "everyone" : { entityIds: e.entityIds, locationIds: e.locationIds } }),
  };
}

/** What was chosen, against what there is. What the role doesn't ask is kept as nothing. */
async function reachFrom(tx: Tx, x: UserInput, asks: Asks) {
  const ids = (l: string[]) => [...new Set(l)];
  const organisationIds = asks.organisations && x.organisations === "chosen" ? ids(x.organisationIds) : [];
  if (asks.organisations && x.organisations === "chosen") {
    if (!organisationIds.length) throw new Refused("Choose at least one organisation, or none.");
    if ((await tx.college.count({ where: { id: { in: organisationIds } } })) !== organisationIds.length) throw new Refused("Choose organisations from the list.");
  }
  const chosen = asks.employees && x.employees === "chosen", entityIds = chosen ? ids(x.entityIds) : [], locationIds = chosen ? ids(x.locationIds) : [];
  if (chosen) {
    if (!entityIds.length && !locationIds.length) throw new Refused("Choose at least one legal entity or location.");
    for (const [kind, of] of [["LEGAL_ENTITY", entityIds], ["LOCATION", locationIds]] as const) if ((await tx.orgItem.count({ where: { kind, id: { in: of } } })) !== of.length) throw new Refused("Choose legal entities and locations from the list.");
  }
  return {
    staff: { allOrganisations: asks.organisations && x.organisations === "all", organisationIds, allOpenings: asks.openings && x.openings === "all", allMandates: asks.mandates && x.mandates === "all" },
    employees: asks.employees && x.employees !== "none" ? { everyone: x.employees === "everyone", entityIds, locationIds } : null,
  };
}

/** One function for a new user and a change, in the turn that guards the last Company Admin: a role change and someone's last day can't remove the last two together. */
export async function saveUser(actor: Admin, x: UserInput): Promise<{ id: string; password: string | null; joined: boolean; teams: number }> {
  const name = x.name.trim().replace(/\s+/g, " "), email = x.email.trim().toLowerCase(), made = madeId(x.role);
  if (!made && !fixedRole(x.role) && !(x.role === "EMPLOYEE" && x.id)) throw new Refused("Choose a role.");
  if (name.length < 2 || name.length > 120 || !z.string().email().max(200).safeParse(email).success) throw new Refused("Enter a name of at least 2 characters and a valid email.");
  const password = generatePassword(), passwordHash = await hashPassword(password), role: Role = made ? "STAFF" : (x.role as Role);
  try {
    return await peopleWrite(async (tx) => {
      // Someone who already signs in as an employee has one account, and it takes the role.
      const was = await tx.user.findUnique({ where: x.id ? { id: x.id } : { email }, include: WITH });
      if (x.id && !was) throw new Refused("This user no longer exists. Go back to Users.");
      if (!x.id && was && was.role !== "EMPLOYEE") throw new Refused(was.role === "CANDIDATE" ? "A candidate already signs in with that email. Use another one, such as their work email." : "There is already a user with that email. Find them under Users to change their role.");
      if (!x.id && was?.employee && hasLeft(was.employee.periods, await companyToday())) throw new Refused("That email belongs to an employee whose last day has passed, so they can’t sign in.");
      if (!x.id && was && !was.active) throw new Refused("They are an employee whose sign-in is stopped. Switch it on again from their record first.");
      if (was?.id === actor.id) throw new Refused("You can’t change your own role or reach. Ask another Company Admin.");
      const refusal = was && staffChangeAllowed(actor, was, { role }, was.role === "SUPER_ADMIN" ? 1 + (await lastingAdmins(tx, was.id)) : 2);
      if (refusal) throw new Refused(refusal);
      if (role === "EMPLOYEE" && !was?.employee) throw new Refused("Only someone linked to an employee record can be an employee and nothing more.");
      const own = made ? await tx.staffRole.findUnique({ where: { id: made } }) : null;
      if (made && !own) throw new Refused("That role no longer exists. Choose another one.");
      const asks = asksOf(role, levelsFrom(own?.levels)), reach = await reachFrom(tx, x, asks), collegeId = asks.organisation ? x.collegeId : null;
      if (asks.organisation && !(collegeId && (await tx.college.count({ where: { id: collegeId, ...(collegeId !== was?.collegeId && { active: true }) } })))) throw new Refused("Choose the organisation they look after.");

      // HR hands out employees' passwords, so one of those must not open an account that can now do more.
      const promoted = was?.role === "EMPLOYEE" && role !== "EMPLOYEE", fresh = { passwordHash, mustChangePassword: true };
      const { id } = was
        ? await tx.user.update({ where: { id: was.id }, data: { ...(x.id && { name, email }), role, collegeId, ...(promoted && { ...fresh, passwordChangedAt: new Date() }) } })
        : await tx.user.create({ data: { name, email, role, collegeId, ...fresh } });
      if (own) await tx.staffAccess.upsert({ where: { userId: id }, create: { userId: id, roleId: own.id, ...reach.staff }, update: { roleId: own.id, ...reach.staff } });
      else await tx.staffAccess.deleteMany({ where: { userId: id } });
      if (reach.employees) await tx.employeeAccess.upsert({ where: { userId: id }, create: { userId: id, grantedById: actor.id, ...reach.employees }, update: { grantedById: actor.id, ...reach.employees } });
      else await tx.employeeAccess.deleteMany({ where: { userId: id } });
      if (!asks.openings) await tx.openingPerson.deleteMany({ where: { userId: id } });
      // A team member is an Interviewer or a Viewer (DATA_MODEL: AssessmentMember.userId).
      const teams = was && isTeamRole(was) && !isTeamRole({ role }) ? (await tx.assessmentMember.deleteMany({ where: { userId: id } })).count : 0;

      const now = await tx.user.findUniqueOrThrow({ where: { id }, include: WITH });
      const changed = was ? (["name", "email"] as const).filter((k) => was[k] !== now[k]) : [];
      await tx.auditLog.create({ data: { actorId: actor.id, action: was ? "staff.change" : "staff.create", entity: "user", entityId: id,
        meta: { ...(was && { before: logged(was) }), after: logged(now), ...(changed.length && { changed }), ...(teams && { teamMembershipsRemoved: teams }) } } });
      return { id, password: !was || promoted ? password : null, joined: !x.id && !!was, teams };
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused("There is already an account with that email.");
    throw e;
  }
}

/* ---------------------------------- Showing them ---------------------------------- */

type Names = { organisations: Map<string, string>; places: Map<string, string> };
const list = (ids: string[], names: Map<string, string>) => { const all = ids.map((i) => names.get(i) ?? "one that is gone"); return all.length > 3 ? `${all.slice(0, 2).join(", ")} and ${all.length - 2} more` : all.join(", "); };
/** Whose records, in words. "" for those who only have what they are put on. */
function reachOf(u: Account & { _count: { openingsGiven: number } }, n: Names): string {
  const asks = asksFor(u), s = u.staffAccess, e = u.employeeAccess, given = u._count.openingsGiven;
  if (u.role === "SUPER_ADMIN") return "Everything";
  return [
    asks.organisation && (u.collegeId ? list([u.collegeId], n.organisations) : "No organisation"),
    s && asks.organisations && (s.allOrganisations ? "All organisations" : s.organisationIds.length ? list(s.organisationIds, n.organisations) : ""),
    s && asks.openings && (s.allOpenings ? "All openings" : given ? `${given} ${given === 1 ? "opening" : "openings"} given` : ""),
    s && asks.mandates && (s.allMandates ? "All mandates" : "Mandates given to them"),
    asks.employees && (!e ? "No employees" : e.everyone ? "Every employee" : `Employees of ${list([...e.entityIds, ...e.locationIds], n.places)}`),
  ].filter(Boolean).join(". ") || (s ? "Nobody yet" : u.role === "RECRUITER" ? "Mandates given to them" : "What they are put on");
}

export type UserRow = { id: string; name: string; email: string | null; role: Role; roleName: string; reach: string; lastLoginAt: Date | null; active: boolean };
export async function listUsers(x: { q: string; role: string; page: number }): Promise<{ rows: UserRow[]; total: number }> {
  const made = madeId(x.role), q = x.q.trim().replace(/[\\%_]/g, "\\$&");
  const where: Prisma.UserWhereInput = {
    role: fixedRole(x.role) ? (x.role as Role) : { notIn: ["CANDIDATE", "EMPLOYEE"] }, ...(made && { staffAccess: { roleId: made } }),
    ...(q && { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] }),
  };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({ where, orderBy: [{ name: "asc" }, { id: "asc" }], skip: (x.page - 1) * PAGE, take: PAGE, include: { ...WITH, _count: { select: { openingsGiven: true } } } }),
    prisma.user.count({ where }),
  ]);
  const [organisations, places] = await Promise.all([
    prisma.college.findMany({ where: { id: { in: rows.flatMap((u) => [...(u.collegeId ? [u.collegeId] : []), ...(u.staffAccess?.organisationIds ?? [])]) } }, select: { id: true, name: true } }),
    prisma.orgItem.findMany({ where: { id: { in: rows.flatMap((u) => [...(u.employeeAccess?.entityIds ?? []), ...(u.employeeAccess?.locationIds ?? [])]) } }, select: { id: true, name: true } }),
  ]).then((all) => all.map((l) => new Map(l.map((i) => [i.id, i.name]))));
  return { total, rows: rows.map((u) => ({
    id: u.id, name: u.name, email: u.email, role: u.role as Role, roleName: u.staffAccess?.role.name ?? fixedRole(u.role)?.name ?? "No role", reach: reachOf(u, { organisations, places }), lastLoginAt: u.lastLoginAt, active: u.active })) };
}

/** One of them, as the form takes it. */
export async function findUser(id: string) {
  const u = await prisma.user.findFirst({ where: { id, role: { notIn: ["CANDIDATE", "EMPLOYEE"] } }, include: WITH }), s = u?.staffAccess, e = u?.employeeAccess;
  return u && {
    id: u.id, name: u.name, email: u.email ?? "", role: s ? `made:${s.roleId}` : u.role, collegeId: u.collegeId, active: u.active, lastLoginAt: u.lastLoginAt, employee: !!u.employee,
    organisations: s?.allOrganisations ? "all" as const : s?.organisationIds.length ? "chosen" as const : "none" as const, organisationIds: s?.organisationIds ?? [],
    openings: s?.allOpenings ? "all" as const : "given" as const, mandates: s?.allMandates ? "all" as const : "given" as const,
    employees: !e ? "none" as const : e.everyone ? "everyone" as const : "chosen" as const, entityIds: e?.entityIds ?? [], locationIds: e?.locationIds ?? [],
  };
}

/* ---------------------------------- An opening's people ---------------------------------- */

const WORKS_OPENINGS: Prisma.UserWhereInput = { role: "STAFF", active: true, staffAccess: { allOpenings: false, OR: ["SEE", "MANAGE"].map((l) => ({ role: { levels: { path: ["OPENINGS"], equals: l } } })) } };
/** Who an opening can be given to: whoever works openings, and only those given to them. */
export const openingChoices = () => prisma.user.findMany({ where: WORKS_OPENINGS, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } });

/** The caller checks that the actor manages openings and reaches all of them. Nobody gives one to themself or takes their own away: theirs stays as it was (DESIGN section 9). */
export async function giveOpening(actor: Admin, openingId: string, userIds: string[]) {
  await peopleWrite(async (tx) => {
    const o = await tx.opening.findUnique({ where: { id: openingId }, select: { mandate: { select: { id: true } }, people: { select: { userId: true } } } });
    if (!o) throw new Refused("This job no longer exists.");
    if (o.mandate) throw new Refused("A mandate is given to someone on its own page.");
    const was = o.people.map((p) => p.userId).sort(), ids = [...new Set([...userIds.filter((i) => i !== actor.id), ...was.filter((i) => i === actor.id)])].sort(), added = ids.filter((i) => !was.includes(i));
    if ((await tx.user.count({ where: { AND: [WORKS_OPENINGS, { id: { in: added } }] } })) !== added.length) throw new Refused("Choose people from the list.");
    await tx.openingPerson.deleteMany({ where: { openingId, userId: { notIn: ids } } });
    await tx.openingPerson.createMany({ data: added.map((userId) => ({ openingId, userId })) });
    await tx.auditLog.create({ data: { actorId: actor.id, action: "opening.given", entity: "opening", entityId: openingId, meta: { before: was, after: ids } } });
  });
}