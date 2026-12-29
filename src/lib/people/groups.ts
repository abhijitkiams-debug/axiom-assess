/**
 * Groups of people defined by rules, never by a list of names (hrms-foundation FR-B11): who is in one is worked out each time it is asked.
 * Within one rule any of its values will do; every rule must match. No rule at all means everyone who works here.
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { isUniqueViolation } from "../students";
import { peopleWhere, type Viewer } from "./access";
import { Refused, type Actor, type Tx } from "./changes";
import { COLUMN, ended, TYPE_LABEL, type Past } from "./fields";

export const RULES = ["DEPARTMENT", "LOCATION", "LEGAL_ENTITY", "GRADE", "EMPLOYMENT_TYPE"] as const;
export type Rules = Partial<Record<(typeof RULES)[number], string[]>>;

/** Rules from a form or the database; anything else in there is dropped. */
export function readRules(x: unknown): Rules {
  const from = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
  return Object.fromEntries(RULES.flatMap((k) => {
    const ids = Array.isArray(from[k]) ? [...new Set((from[k] as unknown[]).filter(isId))] : [];
    return ids.length ? [[k, ids]] : [];
  }));
}

const NAMES = 12;
/** Who is in it today, as far as this viewer manages them: how many, and the first few names. */
export async function membersOf(v: Viewer, rules: Rules): Promise<{ total: number; names: string[] }> {
  const and = [peopleWhere(v, "full"), Prisma.sql`t."status" IN ('active', 'notice')`];
  for (const k of RULES) {
    const ids = rules[k];
    if (!ids) continue;
    if (k === "DEPARTMENT") { // with every department inside it
      and.push(Prisma.sql`t."departmentId" IN (WITH RECURSIVE d AS (SELECT "id" FROM "OrgItem" WHERE "id" = ANY(${ids}) UNION SELECT o."id" FROM "OrgItem" o JOIN d ON o."parentId" = d."id") SELECT "id" FROM d)`);
    } else and.push(Prisma.sql`t.${Prisma.raw(`"${COLUMN[k]}"`)}::text = ANY(${ids})`);
  }
  const rows = await prisma.$queryRaw<{ name: string; n: number }[]>`SELECT t."name", (count(*) OVER ())::int AS n FROM employees_as_of(${v.today}::date) t WHERE ${Prisma.join(and, " AND ")} ORDER BY t."name", t."id" LIMIT ${NAMES}`;
  return { total: rows[0]?.n ?? 0, names: rows.map((r) => r.name) };
}

const log = (tx: Tx, actor: Actor, action: string, id: string, meta: Prisma.InputJsonObject) =>
  tx.auditLog.create({ data: { actorId: actor.id, action: `group.${action}`, entity: "group", entityId: id, meta } });
const gone = () => new Refused("That group was not found. Reload the page.");

export async function saveGroup(actor: Actor, id: string | null, x: { name: string; rules: Rules }): Promise<string> {
  for (const k of RULES) {
    const ids = x.rules[k] ?? [];
    const real = k === "EMPLOYMENT_TYPE" ? ids.filter((i) => Object.hasOwn(TYPE_LABEL, i)).length : await prisma.orgItem.count({ where: { kind: k, id: { in: ids } } });
    if (real !== ids.length) throw new Refused("Something you chose is no longer in the list. Reload the page.");
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const same = await tx.peopleGroup.findFirst({ where: { name: { equals: x.name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" }, ...(id && { id: { not: id } }) }, select: { id: true } });
      if (same) throw new Refused("There is already a group with this name.");
      let past: Past<{ rules: Rules }> | undefined;
      if (id) {
        // Days are worked out again each time, so another group would make people absent on days that have passed.
        const now = await tx.peopleGroup.findUnique({ where: { id }, select: { rules: true, past: true, attendance: { where: { startsOn: { lt: new Date(actor.today) } }, select: { id: true }, take: 1 } } });
        const plain = (r: Rules) => RULES.map((k) => [...(r[k] ?? [])].sort().join()).join("|");
        if (now && plain(readRules(now.rules)) !== plain(x.rules)) {
          if (now.attendance.length) throw new Refused("This group decides who marks attendance, so who is in it stays. Add another group, and an attendance rule for it.");
          past = ended(now.past as Past<{ rules: Rules }>, { rules: readRules(now.rules) }, actor.today);
        }
      }
      if (id && !(await tx.peopleGroup.updateMany({ where: { id }, data: { ...x, past } })).count) throw gone();
      const at = id ?? (await tx.peopleGroup.create({ data: x, select: { id: true } })).id;
      await log(tx, actor, id ? "edit" : "add", at, x);
      return at;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused("There is already a group with this name.");
    throw e;
  }
}

/** The leave policies, work patterns, attendance rules and company policies that go by this group. Whoever changes it changes them for everyone in it. */
export async function groupUses(id: string, db: Tx | typeof prisma = prisma): Promise<string[]> {
  const g = await db.peopleGroup.findUnique({ where: { id }, select: { policies: { select: { name: true } }, patterns: { select: { name: true } }, attendance: { select: { id: true }, take: 1 }, texts: { select: { name: true } } } });
  return g ? [...g.policies.map((p) => `the leave policy ${p.name}`), ...g.patterns.map((p) => `the work pattern ${p.name}`), ...g.attendance.map(() => "an attendance rule"), ...g.texts.map((p) => `the policy ${p.name}`)] : [];
}

/** Does any leave policy, work pattern, attendance rule or company policy go by a department, so that moving one moves people? */
export const leaveByDepartment = async (): Promise<boolean> =>
  (await prisma.peopleGroup.findMany({ where: { OR: [{ policies: { some: {} } }, { patterns: { some: {} } }, { attendance: { some: {} } }, { texts: { some: {} } }] }, select: { rules: true } })).some((g) => (g.rules as Rules).DEPARTMENT?.length);

export const deleteGroup =(actor: Actor, id: string): Promise<void> =>
  prisma.$transaction(async (tx) => {
    const g = await tx.peopleGroup.findUnique({ where: { id }, select: { name: true, rules: true } });
    const uses = await groupUses(id, tx);
    if (uses.length) throw new Refused(`This group is used by ${uses.join(" and ")}. Give ${uses.length > 1 ? "them" : "it"} another group first.`);
    // Who was in it then still decides since when the policy is theirs.
    const before = await tx.companyPolicy.findFirst({ where: { past: { array_contains: [{ groupId: id }] } }, select: { name: true } });
    if (before) throw new Refused(`The policy ${before.name} was for this group before, and people's due dates go by that. The group has to stay.`);
    if (!g ||!(await tx.peopleGroup.deleteMany({ where: { id } })).count) throw gone();
    await log(tx, actor, "delete", id, { name: g.name, rules: g.rules });
  });
