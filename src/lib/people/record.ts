/** Reads for the employee record. Access is decided before, by findPerson in access.ts. */
import { prisma } from "../db";
import { toDay, TYPE_LABEL, type Day, type Field } from "./fields";

export type Line = { id: string; field: Field; from: string | null; to: string | null };
/** Changes saved together: same date, reason and person. `promotion`: HR called it one. */
export type Group = { startsOn: Day; reason: string; by: string; state: "past" | "planned" | "corrected" | "undone"; lines: Line[]; promotion: boolean };

/** Everything that was ever said about someone's work, newest first. */
export async function historyOf(employeeId: string, today: Day): Promise<Group[]> {
  const rows = await prisma.employmentChange.findMany({
    where: { employeeId },
    orderBy: [{ startsOn: "asc" }, { createdAt: "asc" }],
    include: { item: { select: { name: true } }, manager: { select: { name: true } }, correctedBy: { select: { current: true, correctedBy: { select: { id: true } } } } },
  });
  const users = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.createdById))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const last = new Map<Field, string | null>();
  const groups = new Map<string, Group>();
  for (const r of rows) {
    const next = r.correctedBy;
    // A row that only takes another back says nothing itself.
    if (!r.current && !next) continue;
    const state = r.current ? (toDay(r.startsOn) > today ? "planned" : "past") : next!.current || next!.correctedBy ? "corrected" : "undone";
    const [field, to] = [r.field as Field, r.item?.name ?? r.manager?.name ?? (r.employmentType && TYPE_LABEL[r.employmentType])];
    const was = r.current ? last.get(field) ?? null : null;
    const line = { id: r.id, field, from: was === to ? null : was, to };
    if (r.current) last.set(field, to);
    const g = { startsOn: toDay(r.startsOn), reason: r.reason, by: users.get(r.createdById) ?? "Someone no longer here", state } as const;
    const key = JSON.stringify(g);
    const held = groups.get(key);
    groups.set(key, { ...g, lines: [...(held?.lines ?? []), line], promotion: r.promotion || !!held?.promotion });
  }
  return [...groups.values()].reverse().sort((a, b) => (a.startsOn < b.startsOn ? 1 : a.startsOn > b.startsOn ? -1 : 0));
}

/** One entry that still counts, to correct it. */
export const findEntry = (employeeId: string, id: string) =>
  prisma.employmentChange.findFirst({ where: { id, employeeId, current: true }, include: { manager: { select: { number: true, name: true } }, item: { select: { id: true, name: true, retiredOn: true } } } });

/** Everyone who reports to them directly, today or in a planned change. */
export async function reportsTo(managerId: string, today: Day): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT l.who AS id FROM (
      SELECT "employeeId" AS who, "managerId" AS boss, "startsOn" AS a, lead("startsOn") OVER (PARTITION BY "employeeId" ORDER BY "startsOn") - 1 AS b
      FROM "EmploymentChange" WHERE "field" = 'MANAGER' AND "current") l
    JOIN "EmploymentPeriod" p ON p."employeeId" = l.who AND (p."lastDay" IS NULL OR p."lastDay" >= GREATEST(l.a, ${today}::date)) AND (l.b IS NULL OR p."joinedOn" <= l.b)
    WHERE l.boss = ${managerId} AND (l.b IS NULL OR l.b >= ${today}::date)`;
  return rows.map((r) => r.id);
}
