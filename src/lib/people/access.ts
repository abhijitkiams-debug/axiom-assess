/**
 * Who may see which employee (hrms-foundation, DESIGN-PART-B section 3). The one place that decides.
 * `seen` answers for one person and `peopleWhere` says the same in SQL for lists, counts and search; a test holds them to each other.
 * Access follows where people are today, also when looking back at an earlier date.
 */
import { Prisma } from "@prisma/client";
import { companyId, prisma } from "../db";
import { isId } from "../access";
import { may, type Level, type Module } from "../modules";
import type { SessionUser } from "../session";
import { Refused } from "./changes";
import { COLUMN, todayIn, type Day, type EmploymentType, type Kind, type Status } from "./fields";

/** A row of employees_as_of(). */
export type Person = {
  id: string; number: string; name: string; workEmail: string | null; userId: string | null; status: Status; joinedOn: Date; noticeFrom: Date | null; lastDay: Date | null;
  entityId: string | null; locationId: string | null; departmentId: string | null; gradeId: string | null; designationId: string | null; costCentreId: string | null;
  managerId: string | null; employmentType: EmploymentType | null;
};
export type Seen = "none" | "directory" | "work" | "full";
export type Scope = "all" | { entityIds: string[]; locationIds: string[] };
export type Viewer = {
  userId: string;
  today: Day;
  scope: Scope | null; // whose records they manage: Company Admin all, HR what Company Admin allowed, others none
  employeeId: string | null; // their own record, by its sign-in, while they have not left
  employed: boolean;
  selves: string[]; // records that are, or by their work email look like, their own: never theirs to manage (BR-5)
  reports: string[]; // everyone under them today, directly or not
  staff?: Pick<SessionUser, "id" | "role" | "staff">; // a company-made role, for what goes by its modules as well
};

export const companyZone = async (db: Pick<typeof prisma, "company"> = prisma): Promise<string> => (await db.company.findUniqueOrThrow({ where: { id: companyId() }, select: { timeZone: true } })).timeZone;
export const companyToday = async (): Promise<Day> => todayIn(await companyZone());

/** `module`: what they came for. Without one a company-made role looks after nobody, so what is under /my stays as it is for everyone. */
export async function viewerFor(u: Pick<SessionUser, "id" | "role" | "email" | "staff">, on?: Day, module?: Module): Promise<Viewer> {
  const today = on ?? (await companyToday());
  const [grant, mine] = await Promise.all([
    u.role === "HR" || (module && may(u, module, "SEE")) ? prisma.employeeAccess.findUnique({ where: { userId: u.id } }) : null,
    prisma.employee.findMany({ where: { OR: [{ userId: u.id }, ...(u.email ? [{ workEmail: u.email.toLowerCase() }] : [])] }, select: { id: true } }),
  ]);
  const own = await Promise.all(mine.map((r) => personOn(r.id, today))); // one by one: that is quick, everyone at once is not
  const me = own.find((r) => r.userId === u.id && r.status !== "left");
  const reports = me
    ? await prisma.$queryRaw<{ id: string }[]>`
        WITH RECURSIVE p AS MATERIALIZED (SELECT "id", "managerId" FROM employees_as_of(${today}::date) WHERE "status" <> 'left'),
          under AS (SELECT "id" FROM p WHERE "managerId" = ${me.id} UNION SELECT p."id" FROM p JOIN under ON p."managerId" = under."id")
        SELECT "id" FROM under`
    : [];
  return {
    userId: u.id,
    today,
    scope: u.role === "SUPER_ADMIN" ? "all" : !grant ? null : grant.everyone ? "all" : { entityIds: grant.entityIds, locationIds: grant.locationIds },
    employeeId: me?.id ?? null,
    employed: me?.status === "active" || me?.status === "notice",
    selves: own.map((r) => r.id),
    reports: reports.map((r) => r.id),
    ...(u.role === "STAFF" && { staff: { id: u.id, role: u.role, staff: u.staff } }),
  };
}

/** For what someone may do for themself or for those they look after: a company-made role looks after people here only with the module at this level. */
export const viewerWith = (u: Pick<SessionUser, "id" | "role" | "email" | "staff">, module: Module, level: Level = "MANAGE"): Promise<Viewer> => viewerFor(u, undefined, may(u, module, level) ? module : undefined);

type Target = Pick<Person, "id" | "entityId" | "locationId" | "status">;
/** An empty list means any; when both are chosen, both must match. Someone with no place yet is in nobody's chosen places. */
const within = (chosen: string[], id: string | null) => !chosen.length || (id !== null && chosen.includes(id));
export const inScope = (s: Scope | null, t: Pick<Target, "entityId" | "locationId">) =>
  s === "all" || (s !== null && s.entityIds.length + s.locationIds.length > 0 && within(s.entityIds, t.entityId) && within(s.locationIds, t.locationId));

export function seen(v: Viewer, t: Target): Seen {
  if (inScope(v.scope, t) || t.id === v.employeeId) return "full";
  if (v.reports.includes(t.id)) return "work";
  return v.employed && (t.status === "active" || t.status === "notice") ? "directory" : "none";
}

/** The same rule for a query over `employees_as_of(today) t`: everyone seen at `need` or closer. */
export function peopleWhere(v: Viewer, need: Exclude<Seen, "none"> = "work"): Prisma.Sql {
  const s = v.scope;
  if (s === "all") return Prisma.sql`true`;
  const or: Prisma.Sql[] = [Prisma.sql`t."id" = ${v.employeeId}`];
  if (s && s.entityIds.length + s.locationIds.length > 0) {
    const both = [s.entityIds.length && Prisma.sql`t."entityId" = ANY(${s.entityIds})`, s.locationIds.length && Prisma.sql`t."locationId" = ANY(${s.locationIds})`].filter((x) => !!x) as Prisma.Sql[];
    or.push(Prisma.sql`(${Prisma.join(both, " AND ")})`);
  }
  if (need !== "full") or.push(Prisma.sql`t."id" = ANY(${v.reports})`);
  if (need === "directory" && v.employed) or.push(Prisma.sql`t."status" IN ('active', 'notice')`);
  return Prisma.sql`COALESCE(${Prisma.join(or, " OR ")}, false)`;
}

/** May change this person's record. Never one's own (BR-5). */
export const mayManage = (v: Viewer, t: Target) => inScope(v.scope, t) && !v.selves.includes(t.id);

/** Today's row of someone the viewer may see at `need` or closer; null otherwise, whether or not they exist. */
export async function findPerson(v: Viewer, id: string, need: Exclude<Seen, "none"> = "work"): Promise<Person | null> {
  if (!isId(id)) return null;
  return (await prisma.$queryRaw<Person[]>`SELECT t.* FROM employees_as_of(${v.today}::date) t WHERE t."id" = ${id} AND ${peopleWhere(v, need)}`)[0] ?? null;
}
export const findPeople = (v: Viewer, ids: string[], need: Exclude<Seen, "none"> = "work") =>
  prisma.$queryRaw<Person[]>`SELECT t.* FROM employees_as_of(${v.today}::date) t WHERE t."id" = ANY(${ids}) AND ${peopleWhere(v, need)} ORDER BY t."name"`;

/** Someone's row on another date. Call findPerson first: access is decided by today. */
export async function personOn(id: string, day: Day): Promise<Person> {
  return (await prisma.$queryRaw<Person[]>`SELECT * FROM employees_as_of(${day}::date) WHERE "id" = ${id}`)[0];
}

/** Unretired structure to choose from. */
export async function structureChoices(chosen: string[] = []) {
  const items = await prisma.orgItem.findMany({ where: { OR: [{ retiredOn: null }, { id: { in: chosen } }] }, orderBy: { name: "asc" }, select: { id: true, kind: true, name: true } });
  return { ...Object.groupBy(items, (i) => i.kind) }; // a plain object: React won't send groupBy's own kind to the browser
}

/** Someone in a picker: "E-0142 · Meera Rao". The number says who; people may share a name. */
export const pickLabel = (p: { number: string; name: string }) => `${p.number} · ${p.name}`;

/** Whoever manages records may choose any manager, by number and name only: a manager often sits in another place (BR-6, the directory exception). */
const pickable = (v: Viewer) => (v.scope ? Prisma.sql`true` : peopleWhere(v, "directory"));
/** Everyone who may be chosen as a manager. shortcut: the whole list goes to the page, fine to a few thousand people; past that, search as you type. */
export const managerChoices = async (v: Viewer): Promise<string[]> =>
  (await prisma.$queryRaw<{ number: string; name: string }[]>`SELECT t."number", t."name" FROM employees_as_of(${v.today}::date) t WHERE t."status" <> 'left' AND ${pickable(v)} ORDER BY t."name"`).map(pickLabel);

export async function managerFrom(v: Viewer, label: string, otherwise = "Choose a manager from the list."): Promise<string> {
  const number = label.split(" · ")[0].trim();
  const [m] = await prisma.$queryRaw<{ id: string }[]>`SELECT t."id" FROM employees_as_of(${v.today}::date) t WHERE lower(t."number") = lower(${number}) AND ${pickable(v)}`;
  if (!m) throw new Refused(otherwise);
  return m.id;
}

/** A manager answers leave and more for everyone under them. A company-made role never does by itself (ADR-016, D2), so it puts nobody under the person who has it. */
export function notUnder(v: Viewer, managerId: string | null): void {
  if (v.staff && managerId && (v.selves.includes(managerId) || v.reports.includes(managerId))) throw new Refused("That puts them under you, so somebody else has to do it. Ask HR or a Company Admin.");
}
/** The same for taking back or moving a change of manager: an earlier one may then hold again. */
export async function notBack(v: Viewer, employeeId: string, changeId: string): Promise<void> {
  if (!v.staff) return;
  for (const r of await prisma.employmentChange.findMany({ where: { employeeId, field: "MANAGER", current: true, id: { not: changeId } }, select: { managerId: true } })) notUnder(v, r.managerId);
}
/** A manager for someone, as chosen. */
export async function bossFrom(v: Viewer, label: string): Promise<string> {
  const id = await managerFrom(v, label);
  notUnder(v, id);
  return id;
}

export const PAGE = 50;
const contains = (q: string) => `%${q.trim().replace(/[\\%_]/g, "\\$&")}%`;
/** "current" is everyone who has not left; looking back it leaves out those who had not joined yet. */
export type StatusFilter = "current" | Status | "all";
/** `team`: only the people under the viewer, however many more they look after. */
export type ListQuery = { asOf: Day; q: string; status: StatusFilter; page: number; team?: boolean } &Partial<Record<Extract<Kind, "LEGAL_ENTITY" | "LOCATION" | "DEPARTMENT">, string>>;
export type ListRow = Person & { managerName: string | null; knownFrom: Date | null };

export async function listPeople(v: Viewer, x: ListQuery): Promise<{ rows: ListRow[]; total: number }> {
  const like = contains(x.q);
  const and = [
    x.team ? Prisma.sql`t."id" = ANY(${v.reports})` : peopleWhere(v),
    x.status === "all" ? Prisma.sql`true`
      : x.status !== "current" ? Prisma.sql`p."status" = ${x.status}`
      : x.asOf < v.today ? Prisma.sql`p."status" IN ('active', 'notice')` : Prisma.sql`p."status" <> 'left'`,
    ...(x.q.trim() ? [Prisma.sql`(p."name" ILIKE ${like} OR p."number" ILIKE ${like} OR p."workEmail" ILIKE ${like})`] : []),
    ...(["LEGAL_ENTITY", "LOCATION", "DEPARTMENT"] as const).filter((k) => x[k]).map((k) => Prisma.sql`p.${Prisma.raw(`"${COLUMN[k]}"`)} = ${x[k]}`),
  ];
  const from = Prisma.sql`FROM employees_as_of(${v.today}::date) t ${x.asOf === v.today ? Prisma.sql`CROSS JOIN LATERAL (SELECT t.*) p` : Prisma.sql`JOIN employees_as_of(${x.asOf}::date) p ON p."id" = t."id"`}`;
  const where = Prisma.join(and, " AND ");
  const [rows, [{ n }]] = await Promise.all([
    prisma.$queryRaw<ListRow[]>`SELECT p.*, m."name" AS "managerName", e."knownFrom" ${from} JOIN "Employee" e ON e."id" = p."id" LEFT JOIN "Employee" m ON m."id" = p."managerId" WHERE ${where} ORDER BY p."name", p."id" LIMIT ${PAGE} OFFSET ${(x.page - 1) * PAGE}`,
    prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n ${from} WHERE ${where}`,
  ]);
  return { rows, total: n };
}

export type Listed = { id: string; name: string; workEmail: string | null; designation: string | null; department: string | null; location: string | null; manager: string | null };
/** The directory (FR-B9, hr-home FR-C7): these details of everyone working here, for everyone working here. Nothing else is read, so nothing else can slip out. */
export async function listDirectory(v: Viewer, q: string, page: number): Promise<{ rows: Listed[]; total: number }> {
  if (!v.employed) return { rows: [], total: 0 };
  const like = contains(q);
  const from = Prisma.sql`FROM employees_as_of(${v.today}::date) t LEFT JOIN "OrgItem" g ON g."id" = t."designationId" LEFT JOIN "OrgItem" d ON d."id" = t."departmentId" LEFT JOIN "OrgItem" l ON l."id" = t."locationId"
    WHERE t."status" IN ('active', 'notice') AND (t."name" ILIKE ${like} OR t."workEmail" ILIKE ${like} OR g."name" ILIKE ${like} OR d."name" ILIKE ${like} OR l."name" ILIKE ${like})`;
  const [rows, [{ n }]] = await Promise.all([
    prisma.$queryRaw<Listed[]>`SELECT t."id", t."name", t."workEmail", g."name" AS designation, d."name" AS department, l."name" AS location, (SELECT m."name" FROM "Employee" m WHERE m."id" = t."managerId" AND EXISTS (SELECT 1 FROM "EmploymentPeriod" e WHERE e."employeeId" = m."id" AND e."joinedOn" <= ${v.today}::date AND (e."lastDay" IS NULL OR e."lastDay" >= ${v.today}::date))) AS manager ${from} ORDER BY t."name", t."id" LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`,
    prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n ${from}`,
  ]);
  return { rows, total: n };
}

