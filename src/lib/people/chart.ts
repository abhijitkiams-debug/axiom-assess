/**
 * The organisation chart (hr-home FR-C1 to FR-C8, DESIGN section 4). One question to the database, then plain code. It is worked out from the
 * manager on each record (D7), so there is no second list to keep. `read` decides who may be seen and how much of them; everything else starts from it.
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { offerWhere } from "../offers/access";
import { writeBook } from "../sheets";
import { peopleWhere, type Viewer } from "./access";
import { onDay, toDay, type Day, type Past } from "./fields";

/** All that a chart, a profile, a search or a download says about someone (D8). `open`: false for a manager outside HR's places, who is a name and a job. */
export type ChartPerson = {
  id: string; name: string; job: string | null; departmentId: string | null; department: string | null; location: string | null; workEmail: string | null;
  managerId: string | null; direct: number; all: number; photo: boolean; open: boolean;
  offRole?: true; // on an agency's payroll (people/ours.ts); for HR who look after them, never told to colleagues
};
export type Chart = {
  day: Day; // the day it is of: today for whoever may not look at another
  people: Map<string, ChartPerson>; // by name
  teams: Map<string, string[]>; // who reports to whom
  top: string[]; // nobody above them
  managerLeft: { name: string; team: string[] }[]; // never shown as if there were nobody above them (BR-3)
  unknown: string[]; // before their work is known here
};

type Row = Omit<ChartPerson, "direct" | "all" | "open" | "offRole"> & { offRole: boolean; managerName: string | null; known: boolean; mine: boolean };
/** Whom the reader looks after as HR; their own team and their own record don't count. For a query over `employees_as_of(today) t`. */
export const lookedAfter = (v: Viewer) => (v.scope ? peopleWhere({ ...v, reports: [], employeeId: null }, "full") : Prisma.sql`false`);

/** Everyone who works here on the day, by name. `mine`: whether the reader looks after them today, whatever the day of the chart. */
const read = (v: Viewer, day: Day) => prisma.$queryRaw<Row[]>`
  SELECT p."id", p."name", g."name" AS job, p."departmentId", d."name" AS department, l."name" AS location, p."workEmail", p."managerId", m."name" AS "managerName",
    COALESCE(e."knownFrom" <= ${day}::date, true) AS known, EXISTS (SELECT 1 FROM "EmployeePhoto" f WHERE f."employeeId" = p."id") AS photo, ${lookedAfter(v)} AS mine,
    EXISTS (SELECT 1 FROM "EmploymentPeriod" w WHERE w."employeeId" = p."id" AND w."joinedOn" = p."joinedOn" AND w."employerId" IS NOT NULL) AS "offRole"
  FROM employees_as_of(${day}::date) p JOIN "Employee" e ON e."id" = p."id" JOIN employees_as_of(${v.today}::date) t ON t."id" = p."id" LEFT JOIN "Employee" m ON m."id" = p."managerId"
    LEFT JOIN "OrgItem" g ON g."id" = p."designationId" LEFT JOIN "OrgItem" d ON d."id" = p."departmentId" LEFT JOIN "OrgItem" l ON l."id" = p."locationId"
  WHERE p."status" IN ('active', 'notice') ORDER BY p."name", p."id"`;

/**
 * Whoever works here sees everyone who works here today. HR sees whom they look after on any day, and on the way to the top a name and a job.
 * On another day the way ends at the first manager they don't look after, by name: what that person did, or will do, isn't theirs to see.
 * Counts are of the people on this chart, so they never tell of someone the reader may not see (BR-2).
 */
export async function chartOn(v: Viewer, asked: Day): Promise<Chart> {
  const day = v.scope ? asked : v.today, everyone = v.employed && day === v.today;
  const people: Chart["people"] = new Map(), teams: Chart["teams"] = new Map(), top: string[] = [], unknown: string[] = [], left = new Map<string, Chart["managerLeft"][number]>();
  const rows = (v.scope || everyone ? await read(v, day) : []).map((r) => (r.mine || day === v.today ? r : { ...r, job: null, managerId: null, known: true })), here = new Map(rows.map((r) => [r.id, r]));
  const above = (r: Row): Row[] => { // nearest first; a loop, which the records refuse, would end it
    const line: Row[] = [];
    for (let at = here.get(r.managerId ?? ""); at && !line.includes(at); at = here.get(at.managerId ?? "")) line.push(at);
    return line;
  };
  const open = new Set(rows.filter((r) => everyone || r.mine).map((r) => r.id)), shown = new Set(open);
  for (const r of rows) if (open.has(r.id)) for (const m of above(r)) shown.add(m.id);

  for (const { id, name, job, departmentId, department, location, workEmail, managerId, photo, offRole, mine } of rows) {
    if (!shown.has(id)) continue;
    const always = { id, name, job, managerId, direct: 0, all: 0 };
    people.set(id, open.has(id) ? { ...always, departmentId, department, location, workEmail, photo, open: true, ...(offRole && mine && { offRole }) } : { ...always, departmentId: null, department: null, location: null, workEmail: null, photo: false, open: false });
  }
  for (const id of people.keys()) {
    const r = here.get(id)!, manager = people.get(r.managerId ?? "");
    if (manager) {
      const team = teams.get(manager.id) ?? [];
      team.push(id);
      teams.set(manager.id, team);
      manager.direct++;
      for (const m of above(r)) people.get(m.id)!.all++;
    } else if (r.managerId) {
      const m = left.get(r.managerId) ?? { name: r.managerName!, team: [] };
      m.team.push(id);
      left.set(r.managerId, m);
    } else (r.known ? top : unknown).push(id);
  }
  return { day, people, teams, top, managerLeft: [...left.values()], unknown };
}

/** The people on the chart and their managers, as a sheet: what the chart says of them and no more. Logged before it is handed over (FR-C10). */
export async function chartBook(v: Viewer, asked: Day): Promise<Buffer> {
  const c = await chartOn(v, asked), rows = [...c.people.values()].filter((p) => p.open);
  const left = new Map(c.managerLeft.flatMap((m) => m.team.map((id): [string, string] => [id, `${m.name} (has left)`]))), unknown = new Set(c.unknown);
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "chart.export", entity: "employee", meta: { day: c.day, people: rows.length } } });
  const some = rows.some((p) => p.offRole);
  return writeBook([{
    name: `Organisation ${c.day}`, columns: ["Name", "Job", "Department", "Location", "Work email", "Manager", "Manager’s work email", "Direct reports", "All reports", ...(some ? ["Employed by"] : [])],
    rows: rows.map((p) => {
      const m = c.people.get(p.managerId ?? "");
      return [p.name, p.job ?? "", p.department ?? "", p.location ?? "", p.workEmail ?? "", m?.name ?? left.get(p.id) ?? (unknown.has(p.id) ? "Not known" : ""), m?.workEmail ?? "", p.direct, p.all, ...(some ? [p.offRole ? "Off-role" : "Us"] : [])];
    }),
  }]);
}

export type Profile = {
  person: ChartPerson; line: ChartPerson[]; managerLeft: string | null; team: ChartPerson[]; beside: ChartPerson[];
  joinedOn: Day | null; // for HR, the managers above them and themself: it isn't among what everyone sees (D8)
  record: boolean; // the reader looks after them, so may open the record
  you: boolean;
};

/** Someone as they are today, or null to whoever may not see them. */
export async function profileFor(v: Viewer, id: string): Promise<Profile | null> {
  if (!isId(id)) return null;
  const c = await chartOn(v, v.today), person = c.people.get(id);
  if (!person?.open) return null;
  const line: ChartPerson[] = [], get = (ids: string[] = []) => ids.map((x) => c.people.get(x)!);
  for (let at = c.people.get(person.managerId ?? ""); at && !line.includes(at); at = c.people.get(at.managerId ?? "")) line.unshift(at);
  const [r] = await prisma.$queryRaw<{ joinedOn: Date; mine: boolean }[]>`SELECT t."joinedOn", ${lookedAfter(v)} AS mine FROM employees_as_of(${v.today}::date) t WHERE t."id" = ${id}`;
  const left = c.managerLeft.find((m) => m.team.includes(id)), you = id === v.employeeId;
  return {
    person, line, managerLeft: left?.name ?? null, team: get(c.teams.get(id)), beside: get(left?.team ?? c.teams.get(person.managerId ?? "")).filter((x) => x.id !== id),
    joinedOn: r.mine || you || v.reports.includes(id) ? toDay(r.joinedOn) : null, record: r.mine, you,
  };
}

/** `people`: those in it itself; `all`: our own people, with the departments inside it, and `offRole` the agencies' beside them. `head`: who heads it today, and empty on any other day, since only today's is kept. */
export type ChartDepartment = { id: string; name: string; parentId: string | null; head: { id: string; name: string; job: string | null } | null; people: string[]; all: number; offRole: number };

/** Who heads each department today; nobody where they have left. The reader may be HR for other places: whom to go to is for everyone (D10). */
export const headsOn = async (today: Day) => {
  const rows = await prisma.$queryRaw<{ of: string; id: string; number: string; name: string; job: string | null }[]>`
    SELECT o."id" AS of, t."id", t."number", t."name", g."name" AS job FROM "OrgItem" o JOIN employees_as_of(${today}::date) t ON t."id" = o."headId" LEFT JOIN "OrgItem" g ON g."id" = t."designationId" WHERE t."status" IN ('active', 'notice')`;
  return new Map(rows.map(({ of, ...h }) => [of, h]));
};

/** The departments as they stood on the day of a chart, by name, with the people on it. */
export async function departmentsOn(v: Viewer, chart: Chart): Promise<{ chart: Chart; departments: ChartDepartment[]; none: string[] }> {
  if (!v.scope && !v.employed) return { chart, departments: [], none: [] };
  const [items, heads] = await Promise.all([
    prisma.orgItem.findMany({ where: { kind: "DEPARTMENT", OR: [{ retiredOn: null }, { retiredOn: { gt: new Date(chart.day) } }] }, orderBy: { name: "asc" }, select: { id: true, name: true, parentId: true, past: true } }),
    chart.day !== v.today ? null : headsOn(v.today),
  ]);
  const head = (id: string) => { const h = heads?.get(id); return h ? { id: h.id, name: h.name, job: h.job } : null; };
  const all = new Map(items.map((i): [string, ChartDepartment] => [i.id, { id: i.id, name: i.name, parentId: onDay({ parentId: i.parentId }, i.past as Past<{ parentId: string | null }>, chart.day).parentId, head: head(i.id), people: [], all: 0, offRole: 0 }]));
  for (const x of all.values()) if (x.parentId && !all.has(x.parentId)) x.parentId = null; // inside one that is retired
  const none: string[] = [];
  for (const p of chart.people.values()) {
    if (!p.open) continue;
    const own = all.get(p.departmentId ?? "");
    if (!own) { none.push(p.id); continue; }
    own.people.push(p.id);
    const passed = new Set<ChartDepartment>();
    for (let at: ChartDepartment | undefined = own; at && !passed.has(at); at = all.get(at.parentId ?? "")) { at[p.offRole ? "offRole" : "all"]++; passed.add(at); }
  }
  return { chart, departments: [...all.values()], none };
}

/** `version`: for the form that gives them a new manager; `may`: whether the reader may (never themself). */
export type GapPerson = { id: string; name: string; job: string | null; department: string | null; version: number; may: boolean };
export type Gaps = {
  // Nobody whose next manager is already planned is a gap: they would be given one twice.
  none: GapPerson[]; // no manager
  leaving: { id: string; name: string; left: boolean; mine: boolean; team: GapPerson[] }[]; // their manager has left, or is leaving; `mine`: the reader may open that manager's record and move the whole team
  wide: { id: string; name: string; direct: number; may: boolean }[]; // more than MANY direct reports
  headless: { id: string; name: string }[]; // departments nobody who works here heads
};
export const MANY = 15;

/** What the chart lacks today, among the people HR looks after (FR-C8). */
export async function gapsFor(v: Viewer): Promise<Gaps> {
  if (!v.scope) return { none: [], leaving: [], wide: [], headless: [] };
  const [rows, headless] = await Promise.all([
    prisma.$queryRaw<(GapPerson & { managerId: string | null; managerName: string | null; left: boolean; leaving: boolean; mine: boolean; planned: boolean })[]>`
      WITH now AS MATERIALIZED (SELECT * FROM employees_as_of(${v.today}::date)), mine AS (SELECT t."id", t."lastDay", t."status", t."joinedOn" FROM now t WHERE ${lookedAfter(v)}),
        -- A resignation is told only to HR who look after the one who resigned. One from an earlier time here is over.
        going AS (SELECT n."id" FROM mine n WHERE n."lastDay" IS NOT NULL OR n."status" = 'notice' OR EXISTS (
          SELECT 1 FROM "Exit" x JOIN "EmploymentPeriod" p ON p."id" = x."periodId" WHERE p."employeeId" = n."id" AND p."joinedOn" = n."joinedOn" AND x."state" IN ('ASKED', 'CONFIRMED')))
      SELECT t."id", t."name", g."name" AS job, d."name" AS department, e."version", t."managerId", m."name" AS "managerName", t."managerId" IN (SELECT "id" FROM mine) AS mine,
        m."id" IS NOT NULL AND m."status" NOT IN ('active', 'notice') AS "left",
        m."id" IN (SELECT "id" FROM going) AS leaving,
        EXISTS (SELECT 1 FROM "EmploymentChange" c WHERE c."employeeId" = t."id" AND c."field" = 'MANAGER' AND c."current" AND c."startsOn" > ${v.today}::date AND c."managerId" IS DISTINCT FROM t."managerId") AS planned
      FROM now t JOIN "Employee" e ON e."id" = t."id" LEFT JOIN now m ON m."id" = t."managerId" LEFT JOIN "OrgItem" g ON g."id" = t."designationId" LEFT JOIN "OrgItem" d ON d."id" = t."departmentId"
      WHERE t."status" IN ('active', 'notice') AND t."id" IN (SELECT "id" FROM mine) ORDER BY t."name", t."id"`,
    prisma.$queryRaw<{ id: string; name: string }[]>`SELECT o."id", o."name" FROM "OrgItem" o WHERE o."kind" = 'DEPARTMENT' AND o."retiredOn" IS NULL
      AND NOT EXISTS (SELECT 1 FROM employees_as_of(${v.today}::date) t WHERE t."id" = o."headId" AND t."status" IN ('active', 'notice')) ORDER BY o."name"`,
  ]);
  const one = ({ id, name, job, department, version }: (typeof rows)[number]): GapPerson => ({ id, name, job, department, version, may: !v.selves.includes(id) });
  const teams = [...Map.groupBy(rows.filter((r) => r.managerId), (r) => r.managerId!)].map(([id, team]) => ({ id, name: team[0].managerName!, left: team[0].left, looks: team[0].mine, mine: team[0].mine && !v.selves.includes(id), team }));
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  return {
    none: rows.filter((r) => !r.managerId && !r.planned).map(one),
    leaving: teams.map(({ id, name, left, mine, team }) => ({ id, name, left, mine, team: team.filter((r) => (r.left || r.leaving) && !r.planned).map(one) })).filter((t) => t.team.length).sort(byName),
    wide: teams.filter((t) => t.team.length > MANY && t.looks).map((t) => ({ id: t.id, name: t.name, direct: t.team.length, may: t.mine })).sort((a, b) => b.direct - a.direct || byName(a, b)),
    headless,
  };
}

export type DepartmentPage = {
  id: string; name: string; day: Day; above: { id: string; name: string }[]; head: ChartDepartment["head"]; all: number; offRole: number; people: ChartPerson[]; inner: ChartDepartment[];
  places: { name: string; n: number }[]; // where they all work, inner departments included
  jobs: { id: string; title: string; left: number }[] | null; // for HR: with places to fill
  joiners: { name: string; on: Day; href: string }[] | null; // for HR: accepted an offer or on record, and not here yet
};

export async function departmentFor(v: Viewer, id: string, day: Day): Promise<DepartmentPage | null> {
  if (!isId(id)) return null;
  const { chart, departments } = await departmentsOn(v, await chartOn(v, day)), by = new Map(departments.map((x) => [x.id, x])), it = by.get(id);
  if (!it) return null;
  const above: ChartDepartment[] = [];
  for (let at = by.get(it.parentId ?? ""); at && !above.includes(at); at = by.get(at.parentId ?? "")) above.unshift(at);
  const within = new Set([id]);
  for (const x of within) for (const y of departments) if (y.parentId === x) within.add(y.id); // grows as it goes
  const places = new Map<string, number>(), ids = [...within];
  for (const p of chart.people.values()) if (p.open && p.location && within.has(p.departmentId ?? "")) places.set(p.location, (places.get(p.location) ?? 0) + 1);
  const [jobs, joiners] = !v.scope ? [null, null] : await Promise.all([
    prisma.$queryRaw<{ id: string; title: string; left: number }[]>`SELECT * FROM (SELECT o."id", d."title", o."places" - (SELECT count(*)::int FROM "Offer" f WHERE f."driveId" = o."driveId" AND f."state" = 'JOINED') AS "left"
      FROM "Opening" o JOIN "Drive" d ON d."id" = o."driveId" WHERE o."state" IN ('OPEN', 'PAUSED') AND o."departmentId" = ANY(${ids})) j WHERE j."left" > 0 ORDER BY j."title", j."id"`,
    prisma.$queryRaw<{ name: string; on: Day; href: string }[]>`
      SELECT t."name", t."joinedOn"::text AS "on", '/console/employees/' || t."id" AS href FROM employees_as_of(${v.today}::date) t WHERE t."status" = 'joining' AND t."departmentId" = ANY(${ids}) AND ${lookedAfter(v)}
      UNION ALL SELECT v."name", j."joinOn"::text, '/console/offers/' || o."id" FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live" JOIN "Joining" j ON j."offerId" = o."id"
        WHERE o."state" = 'ACCEPTED' AND v."departmentId" = ANY(${ids}) AND ${offerWhere(v)}
      ORDER BY 2, 1`,
  ]);
  return {
    id, name: it.name, day: chart.day, above: above.map((x) => ({ id: x.id, name: x.name })), head: it.head, all: it.all, offRole: it.offRole, people: it.people.map((x) => chart.people.get(x)!),
    inner: departments.filter((x) => x.parentId === id), places: [...places].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)), jobs, joiners,
  };
}
