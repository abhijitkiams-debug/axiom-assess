/** The roles a company makes itself (roles-and-users FR-1 to FR-4, FR-9). Only the Company Admin's pages and actions call these (BR-2). */
import { prisma } from "../db";
import { levelsFrom, ticksFrom, withNeeds, type Levels, type Tick } from "../modules";
import { peopleWrite, Refused } from "../people/changes";
import { isUniqueViolation } from "../students";
import { FIXED } from "./fixed";

export type RoleInput = { id: string | null; revision: number; name: string; levels: Levels; ticks: Tick[] };
export type MadeRole = { id: string; name: string; levels: Levels; ticks: Tick[]; revision: number; people: number };
type Admin = { id: string };

const shown = (r: { id: string; name: string; levels: unknown; ticks: string[]; revision: number; _count: { people: number } }): MadeRole =>
  ({ id: r.id, name: r.name, levels: levelsFrom(r.levels), ticks: ticksFrom(r.ticks), revision: r.revision, people: r._count.people });
const COUNTED = { _count: { select: { people: true } } };
export const listRoles = async (): Promise<MadeRole[]> => (await prisma.staffRole.findMany({ orderBy: { name: "asc" }, include: COUNTED })).map(shown);
export const findRole = async (id: string): Promise<MadeRole | null> => { const r = await prisma.staffRole.findUnique({ where: { id }, include: COUNTED }); return r && shown(r); };

const START: { name: string; levels: Levels }[] = [
  { name: "Campus recruiter", levels: { CAMPUS: "MANAGE", CANDIDATES: "MANAGE", TESTS: "MANAGE", INTERVIEWS: "MANAGE" } },
  { name: "Experienced recruiter", levels: { OPENINGS: "MANAGE", CANDIDATES: "MANAGE", TESTS: "MANAGE", INTERVIEWS: "MANAGE" } },
];
/** Two to start from, when a Company Admin first opens Users. Once: one that was removed or renamed stays so. */
export async function makeStarters(actor: Admin) {
  const made = () => prisma.auditLog.count({ where: { action: "role.start" } });
  if (await made()) return;
  await peopleWrite(async (tx) => {
    if (await tx.auditLog.count({ where: { action: "role.start" } })) return;
    await tx.staffRole.createMany({ data: START, skipDuplicates: true });
    await tx.auditLog.create({ data: { actorId: actor.id, action: "role.start", entity: "role", meta: { names: START.map((r) => r.name) } } });
  });
}

/** `revision`: what the page was opened with, so that the second of two admins is told and overwrites nothing. */
export async function saveRole(actor: Admin, x: RoleInput): Promise<{ id: string; people: number }> {
  const name = x.name.trim().replace(/\s+/g, " "), { levels } = withNeeds(levelsFrom(x.levels)), ticks = ticksFrom(x.ticks);
  if (name.length < 2 || name.length > 60) throw new Refused("Give the role a name of 2 to 60 characters.");
  if (FIXED.some((r) => r.name.toLowerCase() === name.toLowerCase())) throw new Refused(`${name} is one of Axiom’s own roles. Choose another name.`);
  if (!Object.keys(levels).length) throw new Refused("Give the role at least one module to open.");
  const data = { name, levels, ticks };
  try {
    return await peopleWrite(async (tx) => {
      const was = x.id ? await tx.staffRole.findUnique({ where: { id: x.id }, include: COUNTED }) : null;
      if (x.id && !was) throw new Refused("This role no longer exists. Go back to Roles.");
      if (was && was.revision !== x.revision) throw new Refused("Someone else changed this role while you were here. Nothing of yours is saved. Open it again in another tab and compare.");
      const r = was ? await tx.staffRole.update({ where: { id: was.id }, data: { ...data, revision: { increment: 1 } } }) : await tx.staffRole.create({ data });
      const people = was?._count.people ?? 0;
      await tx.auditLog.create({ data: { actorId: actor.id, action: was ? "role.change" : "role.create", entity: "role", entityId: r.id,
        meta: was ? { before: { name: was.name, levels: levelsFrom(was.levels), ticks: was.ticks }, after: data, people } : { after: data } } });
      return { id: r.id, people };
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused("There is already a role with this name.");
    throw e;
  }
}

export async function removeRole(actor: Admin, id: string) {
  await peopleWrite(async (tx) => {
    const was = await tx.staffRole.findUnique({ where: { id }, include: COUNTED }), n = was?._count.people ?? 0;
    if (!was) throw new Refused("This role no longer exists. Go back to Roles.");
    if (n) throw new Refused(`${n === 1 ? "1 person has" : `${n} people have`} this role. Give them another one first.`);
    await tx.staffRole.delete({ where: { id } });
    await tx.auditLog.create({ data: { actorId: actor.id, action: "role.remove", entity: "role", entityId: id, meta: { before: { name: was.name, levels: levelsFrom(was.levels), ticks: was.ticks } } } });
  });
}
