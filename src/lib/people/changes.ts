/**
 * Every write to employee records (hrms-foundation, DESIGN-PART-B sections 2 and 4). Values are dated rows; nothing is overwritten.
 * Writes in one company run one at a time. Each saves first, then checks the whole result, and takes everything back if a rule is broken,
 * so a loop or a gap that would only appear next month is caught however it came about.
 * Who may call these is decided by src/lib/people/access.ts, before.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { open, seal } from "../secrets";
import { MORE_KEYS, type More } from "./more-details";
import { ended, FIELD_LABEL, isDay, KINDS, PROMOTABLE, showDay, toDay, TYPE_LABEL, type Day, type EmploymentType, type Field, type Kind, type Past } from "./fields";

export type Tx = Prisma.TransactionClient;
/** Who is saving, and the company's date today (companyToday in access.ts). */
export type Actor = { id: string; today: Day };
/** Only the fields named are set; null means "none". */
export type Values = Partial<Record<Field, string | null>>;

/** A rule said no. The message is for the person saving; `people` are the employees in the way. */
export class Refused extends Error {
  name = "Refused";
  constructor(message: string, readonly people: string[] = []) { super(message); }
}
/** Someone saved in between. What to do about it depends on the page, which adds it. */
export class Stale extends Refused {}

/** One write at a time per company, so no two saves can break a rule together. */
export function peopleWrite<T>(fn: (tx: Tx) => Promise<T>, timeout = 20_000): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('people:' || app_company()))`;
    return fn(tx);
  }, { timeout, maxWait: 10_000 });
}

export const log = (tx: Tx, actor: Actor, action: string, entityId: string, meta: Prisma.InputJsonObject) =>
  tx.auditLog.create({ data: { actorId: actor.id, action: `employee.${action}`, entity: "employee", entityId, meta } });

/** Moves the record to its next version, or refuses when someone saved in between. */
export async function claim(tx: Tx, id: string, version: number) {
  const { count } = await tx.employee.updateMany({ where: { id, version }, data: { version: { increment: 1 } } });
  if (!count) throw new Stale("Someone else changed this record while you were editing.");
}

const pick = (field: Field) => `Choose ${/^[aeiou]/i.test(FIELD_LABEL[field]) ? "an" : "a"} ${FIELD_LABEL[field].toLowerCase()} from the list.`;
const valueOf = (r: { itemId: string | null; managerId: string | null; employmentType: string | null }) => r.itemId ?? r.managerId ?? r.employmentType;

/** The value in the column that fits its field, once it is known to be a real one. */
async function valueData(tx: Tx, employeeId: string, field: Field, value: string | null) {
  const none = { itemId: null, managerId: null, employmentType: null };
  if (value === null) return none;
  if (field === "EMPLOYMENT_TYPE") {
    if (!(value in TYPE_LABEL)) throw new Refused(pick(field));
    return { ...none, employmentType: value as EmploymentType };
  }
  if (field === "MANAGER") {
    if (value === employeeId) throw new Refused("Nobody can report to themselves.");
    if (!(await tx.employee.findUnique({ where: { id: value }, select: { id: true } }))) throw new Refused(pick(field));
    return { ...none, managerId: value };
  }
  if (!(await tx.orgItem.findFirst({ where: { id: value, kind: field }, select: { id: true } }))) throw new Refused(pick(field));
  return { ...none, itemId: value };
}

type NewRow = { field: Field; value: string | null; startsOn: Day; reason: string; correctsId?: string };
async function addRow(tx: Tx, actor: Actor, employeeId: string, r: NewRow) {
  const clash = await tx.employmentChange.findFirst({ where: { employeeId, field: r.field, startsOn: new Date(r.startsOn), current: true }, select: { id: true } });
  if (clash && clash.id !== r.correctsId) throw new Refused(`${FIELD_LABEL[r.field]} already changes on ${showDay(r.startsOn)}. Correct that entry in the history instead.`);
  // Corrected, a promotion is still one, unless it was corrected to nothing.
  const promotion = r.value !== null && !!r.correctsId && (await tx.employmentChange.count({ where: { id: r.correctsId, promotion: true } })) > 0;
  await tx.employmentChange.create({
    data: { employeeId, field: r.field, ...(await valueData(tx, employeeId, r.field, r.value)), startsOn: new Date(r.startsOn), reason: r.reason, createdById: actor.id, correctsId: r.correctsId, promotion },
    select: { id: true },
  });
}

const later = (a: Day, b: Day | null) => (b && b > a ? b : a);
/** When the day their work is first known moves, what they had on it moves along. */
async function moveStart(tx: Tx, actor: Actor, employeeId: string, from: Day, to: Day, reason: string) {
  if (from === to) return;
  for (const r of await tx.employmentChange.findMany({ where: { employeeId, current: true, startsOn: new Date(from) } })) {
    await addRow(tx, actor, employeeId, { field: r.field as Field, value: valueOf(r), startsOn: to, reason, correctsId: r.id });
  }
}

/* ------------------------------ What must hold after every save ------------------------------ */

/** Work details may only change on days the person works here. */
async function checkDates(tx: Tx, ids: string[]) {
  const [bad] = await tx.$queryRaw<{ field: Field; day: Day; joined: Day; last: Day | null }[]>`
    SELECT c."field"::text AS field, c."startsOn"::text AS day, first."joinedOn"::text AS joined,
      (SELECT max(p."lastDay")::text FROM "EmploymentPeriod" p WHERE p."employeeId" = c."employeeId" AND p."lastDay" < c."startsOn") AS last
    FROM "EmploymentChange" c, LATERAL (SELECT min(p."joinedOn") AS "joinedOn" FROM "EmploymentPeriod" p WHERE p."employeeId" = c."employeeId") first
    WHERE c."employeeId" = ANY(${ids}) AND c."current" AND NOT EXISTS (
      SELECT 1 FROM "EmploymentPeriod" p WHERE p."employeeId" = c."employeeId" AND c."startsOn" >= p."joinedOn" AND (p."lastDay" IS NULL OR c."startsOn" <= p."lastDay"))
    ORDER BY c."startsOn" LIMIT 1`;
  if (bad) throw new Refused(`${FIELD_LABEL[bad.field]} would change on ${showDay(bad.day)}, but ${bad.last ? `their last day is ${showDay(bad.last)}` : `they joined on ${showDay(bad.joined)}`}.`);
}

/**
 * Everyone has a legal entity, a location and an employment type from the day they join, or from the day their work is known here.
 * Without a place, HR for one place loses sight of them.
 */
async function checkPlace(tx: Tx, ids: string[]) {
  const [bad] = await tx.$queryRaw<{ field: keyof typeof NEEDED }[]>`
    SELECT f AS field FROM unnest(${Object.keys(NEEDED)}::text[]) f
    WHERE EXISTS (SELECT 1 FROM "EmploymentChange" c WHERE c."employeeId" = ANY(${ids}) AND c."field"::text = f AND c."current" AND c."itemId" IS NULL AND c."employmentType" IS NULL)
      OR EXISTS (SELECT 1 FROM "EmploymentPeriod" p JOIN "Employee" e ON e."id" = p."employeeId" WHERE p."employeeId" = ANY(${ids}) AND NOT EXISTS (
        SELECT 1 FROM "EmploymentChange" c WHERE c."employeeId" = p."employeeId" AND c."field"::text = f AND c."current" AND c."startsOn" <= GREATEST(p."joinedOn", e."knownFrom"))) LIMIT 1`;
  if (bad) throw new Refused(`Everyone needs ${NEEDED[bad.field]}, from the day they join.`);
}
const NEEDED = { LEGAL_ENTITY: "a legal entity", LOCATION: "a location", EMPLOYMENT_TYPE: "an employment type" };

/** Nobody reports to themselves through others, on any date from `from` (BR-3). Only these people's lines changed, so a new loop runs through one of them. */
async function checkLoops(tx: Tx, ids: string[], from: Day) {
  const rows = await tx.$queryRaw<{ who: string; boss: string | null; day: Day }[]>`
    SELECT "employeeId" AS who, "managerId" AS boss, "startsOn"::text AS day FROM "EmploymentChange" WHERE "field" = 'MANAGER' AND "current" ORDER BY "startsOn"`;
  const lines = new Map<string, typeof rows>();
  for (const r of rows) lines.set(r.who, [...(lines.get(r.who) ?? []), r]);
  const bossOn = (who: string, day: Day) => lines.get(who)?.findLast((r) => r.day <= day)?.boss ?? null;
  for (const day of new Set([from, ...rows.map((r) => r.day).filter((x) => x > from)])) for (const id of ids) {
    const passed = new Set<string>();
    for (let at = bossOn(id, day); at && !passed.has(at); at = bossOn(at, day)) {
      if (at === id) throw new Refused(`On ${showDay(day)} their manager already reports to them, directly or through others. Choose someone else.`);
      passed.add(at);
    }
  }
}

/** A manager works here for as long as anyone reports to them (BR-4), for these people's managers and for everyone under them. */
async function checkManagers(tx: Tx, ids: string[], from: Day) {
  const bad = await tx.$queryRaw<{ who: string; boss: string; name: string; last: Day | null }[]>`
    WITH line AS (
      SELECT "employeeId" AS who, "managerId" AS boss, "startsOn" AS a, lead("startsOn") OVER (PARTITION BY "employeeId" ORDER BY "startsOn") - 1 AS b
      FROM "EmploymentChange" WHERE "field" = 'MANAGER' AND "current"
    ), need AS (
      SELECT l.who, l.boss, GREATEST(l.a, p."joinedOn", ${from}::date) AS a, LEAST(l.b, p."lastDay") AS b
      FROM line l JOIN "EmploymentPeriod" p ON p."employeeId" = l.who WHERE l.boss IS NOT NULL AND (l.who = ANY(${ids}) OR l.boss = ANY(${ids}))
    )
    SELECT DISTINCT n.who, n.boss, e."name", (SELECT max("lastDay")::text FROM "EmploymentPeriod" WHERE "employeeId" = n.boss) AS last
    FROM need n JOIN "Employee" e ON e."id" = n.boss
    WHERE CASE WHEN n.b IS NULL OR n.a <= n.b THEN NOT COALESCE(
      daterange(n.a, n.b, '[]') <@ (SELECT range_agg(daterange("joinedOn", "lastDay", '[]')) FROM "EmploymentPeriod" WHERE "employeeId" = n.boss), false) END`;
  const own = bad.find((r) => ids.includes(r.who));
  if (own) throw new Refused(`${own.name} doesn't work here for all of that time. Choose another manager or another date.`);
  if (bad.length) throw new Refused(bad[0].last ? `People still report to them after ${showDay(bad[0].last)}. Give them a new manager first.` : "People report to them before that date. Change that first.", bad.map((r) => r.who));
}

/** Structure in use today or later: which people hold which items. For one person, or for one item. */
export function itemsInUse(tx: Tx, today: Day, only: { employeeIds: string[] } | { itemId: string }) {
  const one = "itemId" in only ? Prisma.sql`s."itemId" = ${only.itemId}` : Prisma.sql`s."employeeId" = ANY(${only.employeeIds})`;
  return tx.$queryRaw<{ employeeId: string; item: string; retired: boolean }[]>`
    SELECT DISTINCT s."employeeId", o."name" AS item, o."retiredOn" IS NOT NULL AS retired
    FROM (SELECT "employeeId", "itemId", "startsOn" AS a, lead("startsOn") OVER (PARTITION BY "employeeId", "field" ORDER BY "startsOn") - 1 AS b
          FROM "EmploymentChange" WHERE "current") s
    JOIN "OrgItem" o ON o."id" = s."itemId"
    WHERE ${one} AND (s.b IS NULL OR s.b >= ${today}::date) AND EXISTS (
      SELECT 1 FROM "EmploymentPeriod" p WHERE p."employeeId" = s."employeeId" AND (s.b IS NULL OR p."joinedOn" <= s.b)
        AND (p."lastDay" IS NULL OR p."lastDay" >= GREATEST(s.a, ${today}::date)))`;
}

const check = (tx: Tx, actor: Actor, id: string, from: Day) => checkAll(tx, actor, [id], from);
export async function checkAll(tx: Tx, actor: Actor, ids: string[], from: Day) {
  await checkDates(tx, ids);
  await checkPlace(tx, ids);
  await checkLoops(tx, ids, from);
  await checkManagers(tx, ids, from);
  const old = (await itemsInUse(tx, actor.today, { employeeIds: ids })).find((r) => r.retired);
  if (old) throw new Refused(`${old.item} is retired. Choose another.`);
}

/* ------------------------------ The writes ------------------------------ */

export type NewEmployee = { number: string; name: string; workEmail: string | null; joinedOn: Day; values: Values; /** The agency whose payroll they are on. Nobody: ours. */ employerId?: string | null };

const cleanEmail = (e: string | null) => e?.trim().toLowerCase() || null;
async function checkEmail(tx: Tx, actor: Actor, email: string | null, except = "") {
  if (!email) return;
  const [same] = await tx.$queryRaw<unknown[]>`SELECT 1 FROM employees_as_of(${actor.today}::date) WHERE "workEmail" = ${email} AND "status" <> 'left' AND "id" <> ${except} LIMIT 1`;
  if (same) throw new Refused("Another employee already has this work email.");
}

/** The same for many people at once, after they are saved. */
export async function checkEmails(tx: Tx, actor: Actor, ids: string[]) {
  const [same] = await tx.$queryRaw<unknown[]>`SELECT 1 FROM employees_as_of(${actor.today}::date) WHERE "status" <> 'left' AND "workEmail" IS NOT NULL GROUP BY "workEmail" HAVING count(*) > 1 AND bool_or("id" = ANY(${ids})) LIMIT 1`;
  if (same) throw new Refused("Another employee already has this work email.");
}

/** Their own sign-in follows their name and work email. One it cannot follow to, because it is empty or someone else's, leaves it as it was. */
export const followDetails = (tx: Tx, ids: string[]) => tx.$executeRaw`
  UPDATE "User" u SET "name" = e."name", "email" = CASE
    WHEN e."workEmail" IS NULL OR EXISTS (SELECT 1 FROM "User" o WHERE lower(o."email") = e."workEmail" AND o."id" <> u."id") THEN u."email" ELSE e."workEmail" END
  FROM "Employee" e WHERE e."userId" = u."id" AND u."role" = 'EMPLOYEE' AND e."id" = ANY(${ids})`;

/** Active Company Admins who are here with no last day set. One who is leaving, or only comes back later, will not be there to let anyone in. */
export const lastingAdmins = (db: Tx | typeof prisma, except = "") =>
  db.user.count({ where: { role: "SUPER_ADMIN", active: true, id: { not: except }, OR: [{ employee: null }, { employee: { periods: { some: { lastDay: null, joinedOn: { lte: new Date() } } } } }] } });
/** BR-1. Their sign-in ends with their last day, so the last one cannot leave. `ids`: whose dates were just saved. HR may not shut an admin out with one. */
export async function checkAdmins(tx: Tx, actor: Actor, ids: string[]) {
  if (!(await lastingAdmins(tx))) throw new Refused("The company would be left without a Company Admin. Make someone else one first, under Users.");
  const leaving = await tx.employee.count({ where: { id: { in: ids }, user: { role: "SUPER_ADMIN" }, periods: { none: { lastDay: null } } } });
  if (leaving && !(await isAdmin(tx, actor))) throw new Refused("Only a Company Admin can record that a Company Admin is leaving.");
}
export const isAdmin = async (tx: Tx, actor: Actor) => (await tx.user.count({ where: { id: actor.id, role: "SUPER_ADMIN" } })) > 0;

/** Someone who comes back may find their old work email given to someone else. */
const checkBack = async (tx: Tx, actor: Actor, id: string) => checkEmail(tx, actor, (await tx.employee.findUniqueOrThrow({ where: { id }, select: { workEmail: true } })).workEmail, id);

const given = (values: Values) => (Object.entries(values) as [Field, string | null][]).filter(([, v]) => v !== undefined);

export const addEmployee = (actor: Actor, x: NewEmployee): Promise<string> => peopleWrite((tx) => addEmployeeIn(tx, actor, x));
/** This and the other `…In` writes run inside someone else's peopleWrite: Joined (offers/joining.ts) saves the record and the offer together. */
export async function addEmployeeIn(tx: Tx, actor: Actor, x: NewEmployee): Promise<string> {
  const number = x.number.trim();
  if (await tx.employee.findFirst({ where: { number: { equals: number.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } }, select: { id: true } })) throw new Refused("There is already an employee with this number. Numbers are never used twice.");
  const workEmail = cleanEmail(x.workEmail);
  await checkEmail(tx, actor, workEmail);
  const { id } = await tx.employee.create({ data: { number, name: x.name.trim(), workEmail, periods: { create: { joinedOn: new Date(x.joinedOn), employerId: x.employerId } } }, select: { id: true } });
  for (const [field, value] of given(x.values)) if (value !== null) await addRow(tx, actor, id, { field, value, startsOn: x.joinedOn, reason: "Joined" });
  await check(tx, actor, id, x.joinedOn);
  await log(tx, actor, "add", id, { number, joinedOn: x.joinedOn });
  return id;
}

/** What someone joins with, or was brought in with, is where they start and not a promotion. */
async function checkNotFirst(tx: Tx, id: string, day: Day) {
  const on = new Date(day);
  if (await tx.employee.count({ where: { id, OR: [{ knownFrom: on }, { periods: { some: { joinedOn: on } } }] } })) throw new Refused(`${showDay(day)} is the day they join or are first known here, so it can’t be a promotion.`);
}

/** What moves the job or the grade that day. */
const movedOn = (employeeId: string, day: Day) => ({ employeeId, current: true, startsOn: new Date(day), field: { in: PROMOTABLE }, itemId: { not: null } });

/** `promotion`: HR calls it one. Only the job and the grade are marked, and one of them has to move (employee-timeline FR-C1). */
export function changeValues(actor: Actor, id: string, version: number, x: { values: Values; startsOn: Day; reason: string; promotion?: boolean }) {
  return peopleWrite(async (tx) => {
    await claim(tx, id, version);
    if (x.promotion) await checkNotFirst(tx, id, x.startsOn);
    const saved: Field[] = [];
    for (const [field, value] of given(x.values)) {
      const now = await tx.employmentChange.findFirst({ where: { employeeId: id, field, current: true, startsOn: { lte: new Date(x.startsOn) } }, orderBy: { startsOn: "desc" } });
      if ((now ? valueOf(now) : null) === value) continue;
      await addRow(tx, actor, id, { field, value, startsOn: x.startsOn, reason: x.reason });
      saved.push(field);
    }
    if (!saved.length) throw new Refused("That is already so on that date. Nothing was changed.");
    if (x.promotion && !saved.some((f) => x.values[f] && PROMOTABLE.includes(f))) throw new Refused("A promotion changes the designation or the grade. Choose the new one, or take the tick away.");
    // One promotion a day: whatever moves the job or the grade on a marked day belongs to it, also when saved apart.
    const moved = movedOn(id, x.startsOn);
    if (x.promotion || (await tx.employmentChange.count({ where: { ...moved, promotion: true } }))) await tx.employmentChange.updateMany({ where: moved, data: { promotion: true } });
    await check(tx, actor, id, x.startsOn);
    await log(tx, actor, "change", id, { fields: saved, startsOn: x.startsOn, ...(x.promotion && { promotion: true }) });
  });
}

/** Calls what moved on a day a promotion, or no longer: the job and the grade together (FR-C2). */
export function markPromotion(actor: Actor, id: string, version: number, day: Day, yes: boolean) {
  return peopleWrite(async (tx) => {
    await claim(tx, id, version);
    if (!isDay(day)) throw new Refused("There is no change of designation or grade on that day. Reload the page.");
    if (yes) await checkNotFirst(tx, id, day);
    const { count } = await tx.employmentChange.updateMany({ where: movedOn(id, day), data: { promotion: yes } });
    if (!count) throw new Refused("There is no change of designation or grade on that day. Reload the page.");
    await log(tx, actor, "promotion", id, { startsOn: day, promotion: yes });
  });
}

async function currentRow(tx: Tx, employeeId: string, changeId: string) {
  const row = await tx.employmentChange.findFirst({ where: { id: changeId, employeeId } });
  if (!row) throw new Refused("That entry was not found. Reload the page.");
  if (!row.current) throw new Refused("That entry has already been corrected or undone. Reload the page.");
  return { ...row, field: row.field as Field, startsOn: toDay(row.startsOn) };
}

export function correctChange(actor: Actor, id: string, version: number, changeId: string, x: { value: string | null; startsOn: Day; reason: string }) {
  return peopleWrite(async (tx) => {
    await claim(tx, id, version);
    const row = await currentRow(tx, id, changeId);
    if (valueOf(row) === x.value && row.startsOn === x.startsOn) throw new Refused("That is what the entry already says. Nothing was changed.");
    await addRow(tx, actor, id, { field: row.field, ...x, correctsId: row.id });
    await check(tx, actor, id, x.startsOn < row.startsOn ? x.startsOn : row.startsOn);
    await log(tx, actor, "correct", id, { field: row.field, startsOn: x.startsOn, corrects: row.id });
  });
}

/** Takes back a change that has not started. Both rows stay in the history. */
export function undoChange(actor: Actor, id: string, version: number, changeId: string) {
  return peopleWrite(async (tx) => {
    await claim(tx, id, version);
    const { id: correctsId, itemId, managerId, employmentType, field, startsOn } = await currentRow(tx, id, changeId);
    if (startsOn <= actor.today) throw new Refused("That change has already started. Correct it instead.");
    await tx.employmentChange.create({ data: { employeeId: id, field, itemId, managerId, employmentType, startsOn: new Date(startsOn), reason: "Undone before it started", createdById: actor.id, correctsId, current: false }, select: { id: true } });
    await check(tx, actor, id, startsOn);
    await log(tx, actor, "undo", id, { field, startsOn });
  });
}

const latestPeriod = (tx: Tx, employeeId: string) => tx.employmentPeriod.findFirstOrThrow({ where: { employeeId }, orderBy: { joinedOn: "desc" } });

/** Name, work email and joining date have no history of their own; the audit log keeps the old and the new. */
export function editDetails(actor: Actor, id: string, version: number, x: { name: string; workEmail: string | null; joinedOn: Day }) {
  return peopleWrite(async (tx) => {
    await claim(tx, id, version);
    const was = await tx.employee.findUniqueOrThrow({ where: { id } });
    const periods = await tx.employmentPeriod.findMany({ where: { employeeId: id }, orderBy: { joinedOn: "desc" }, take: 2 });
    const joined = toDay(periods[0].joinedOn);
    const [name, workEmail] = [x.name.trim(), cleanEmail(x.workEmail)];
    const meta = Object.fromEntries(([["name", was.name, name], ["workEmail", was.workEmail, workEmail], ["joinedOn", joined, x.joinedOn]] as const).filter(([, a, b]) => a !== b).map(([k, a, b]) => [k, [a, b]]));
    if (!Object.keys(meta).length) throw new Refused("Nothing was changed.");
    if (workEmail !== was.workEmail) await checkEmail(tx, actor, workEmail, id);
    const { user } = await tx.employee.update({ where: { id }, data: { name, workEmail }, select: { user: { select: { id: true, role: true } } } });
    if (user?.role === "EMPLOYEE") {
      if (!workEmail) throw new Refused("This is the email they sign in with, so it cannot be left empty.");
      await followDetails(tx, [id]);
      if ((await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true } })).email !== workEmail) throw new Refused("Someone else already signs in with this email.");
    }
    if (joined !== x.joinedOn) {
      const { noticeFrom, lastDay } = periods[0];
      const end = noticeFrom ?? lastDay;
      if (end && x.joinedOn > toDay(end)) throw new Refused(`They cannot join after ${noticeFrom ? "their notice starts" : "their last day"}, ${showDay(toDay(end))}.`);
      if (periods[1] && x.joinedOn <= toDay(periods[1].lastDay!)) throw new Refused(`They worked here before, until ${showDay(toDay(periods[1].lastDay!))}. The joining date must be after that.`);
      await tx.employmentPeriod.update({ where: { id: periods[0].id }, data: { joinedOn: new Date(x.joinedOn) }, select: { id: true } });
      // A probation nobody has touched starts again within the hour, from the right day.
      await tx.probation.deleteMany({ where: { periodId: periods[0].id, view: null, decision: null, reason: null } });
      // What they joined with moves with the date, but never to before their work was known here.
      const known = was.knownFrom && toDay(was.knownFrom);
      await moveStart(tx, actor, id, later(joined, known), later(x.joinedOn, known), "Joining date corrected");
      await check(tx, actor, id, joined < x.joinedOn ? joined : x.joinedOn);
    }
    await log(tx, actor, "edit", id, meta);
  });
}

/** Notice and last day. Both empty takes the leaving back. */
export type Leaving = { noticeFrom: Day | null; lastDay: Day | null; reason: string | null };
export const setLeaving = (actor: Actor, id: string, version: number, x: Leaving) => peopleWrite((tx) => setLeavingIn(tx, actor, id, version, x));
export async function setLeavingIn(tx: Tx, actor: Actor, id: string, version: number, x: Leaving) {
  await claim(tx, id, version);
  const p = await latestPeriod(tx, id);
  const joined = toDay(p.joinedOn);
  for (const day of [x.noticeFrom, x.lastDay]) if (day && day < joined) throw new Refused(`They joined on ${showDay(joined)}. Notice and last day must be after that.`);
  if (x.noticeFrom && x.lastDay && x.noticeFrom > x.lastDay) throw new Refused("Notice must start on or before the last day.");
  await tx.employmentPeriod.update({ where: { id: p.id }, data: { noticeFrom: x.noticeFrom && new Date(x.noticeFrom), lastDay: x.lastDay && new Date(x.lastDay), reason: x.reason }, select: { id: true } });
  // They left before they were imported: what the import said about them was then true on their last day.
  const { knownFrom } = await tx.employee.findUniqueOrThrow({ where: { id }, select: { knownFrom: true } });
  if (x.lastDay && knownFrom && x.lastDay < toDay(knownFrom)) {
    await moveStart(tx, actor, id, toDay(knownFrom), x.lastDay, "Last day corrected");
    await tx.employee.update({ where: { id }, data: { knownFrom: new Date(x.lastDay) }, select: { id: true } });
  }
  await check(tx, actor, id, x.lastDay ?? actor.today);
  if (!x.lastDay || x.lastDay >= actor.today) await checkBack(tx, actor, id);
  if (x.lastDay) await checkAdmins(tx, actor, [id]);
  // These dates have no history of their own; the audit log keeps the old and the new.
  await log(tx, actor, "leaving", id, { from: { noticeFrom: p.noticeFrom && toDay(p.noticeFrom), lastDay: p.lastDay && toDay(p.lastDay), reason: p.reason }, to: x });
}

/** The same record, with a new period (BR-7). */
export const rehire = (actor: Actor, id: string, version: number, x: { joinedOn: Day; values: Values }) => peopleWrite((tx) => rehireIn(tx, actor, id, version, x));
export async function rehireIn(tx: Tx, actor: Actor, id: string, version: number, x: Pick<NewEmployee, "joinedOn" | "values" | "employerId">) {
  await claim(tx, id, version);
  const { lastDay } = await latestPeriod(tx, id);
  if (!lastDay) throw new Refused("They have no last day, so they still work here.");
  if (x.joinedOn <= toDay(lastDay)) throw new Refused(`The new joining date must be after ${showDay(toDay(lastDay))}, their last day.`);
  await tx.employmentPeriod.create({ data: { employeeId: id, joinedOn: new Date(x.joinedOn), employerId: x.employerId }, select: { id: true } });
  for (const [field, value] of given(x.values)) await addRow(tx, actor, id, { field, value, startsOn: x.joinedOn, reason: "Rejoined" });
  await check(tx, actor, id, x.joinedOn);
  await checkBack(tx, actor, id);
  await log(tx, actor, "rehire", id, { joinedOn: x.joinedOn });
}

type Moved = { id: string; version: number }[];
type NewManager = { managerId: string; startsOn: Day; reason: string };
type Line = { id: string; startsOn: Date; managerId: string | null }[];

/** A new manager for several people, all or none; how many moved. `rowsFor` says what changes on one person's line; empty leaves them as they are. */
function moveAll(actor: Actor, people: Moved, x: NewManager, nobody: string, rowsFor: (line: Line, here: boolean, then: Line[number] | undefined) => NewRow[], everyoneHere = false): Promise<number> {
  return peopleWrite(async (tx) => {
    const ids = people.map((p) => p.id);
    if (ids.includes(x.managerId)) {
      const { name } = await tx.employee.findUniqueOrThrow({ where: { id: x.managerId }, select: { name: true } });
      throw new Refused(`${name} is also in the list, and nobody can report to themselves. Untick them, and give them a manager of their own.`);
    }
    const lines = Map.groupBy(await tx.employmentChange.findMany({ where: { employeeId: { in: ids }, field: "MANAGER", current: true }, orderBy: { startsOn: "asc" } }), (r) => r.employeeId);
    const here = new Set((await tx.employmentPeriod.findMany({ where: { employeeId: { in: ids }, joinedOn: { lte: new Date(x.startsOn) }, OR: [{ lastDay: null }, { lastDay: { gte: new Date(x.startsOn) } }] } })).map((p) => p.employeeId));
    const away = ids.filter((id) => !here.has(id));
    if (everyoneHere && away.length) throw new Refused(`Some of them don’t work here on ${showDay(x.startsOn)}. Untick them, or choose another day:`, away);
    let moved = 0;
    for (const { id, version } of people) {
      const line = lines.get(id) ?? [], rows = rowsFor(line, here.has(id), line.findLast((r) => toDay(r.startsOn) <= x.startsOn));
      await claim(tx, id, version);
      if (!rows.length) continue;
      for (const r of rows) await addRow(tx, actor, id, r);
      await log(tx, actor, "change", id, { fields: ["MANAGER"], startsOn: x.startsOn });
      moved++;
    }
    if (!moved) throw new Refused(nobody);
    await checkLoops(tx, ids, x.startsOn);
    await checkManagers(tx, ids, x.startsOn);
    return moved;
  });
}

/**
 * Everyone who reports to `from` on a date or later reports to someone else instead.
 * A planned change that leads to `from` is corrected on its own date; what leads elsewhere is left alone.
 */
export const moveReports = (actor: Actor, from: string, people: Moved, x: NewManager) =>
  moveAll(actor, people, x, "These people do not report to them on that date or after it. Nothing was changed.", (line, here, then) => {
    const rows: NewRow[] = line.filter((r) => toDay(r.startsOn) >= x.startsOn && r.managerId === from).map((r) => ({ field: "MANAGER", value: x.managerId, startsOn: toDay(r.startsOn), reason: x.reason, correctsId: r.id }));
    if (then && then.managerId === from && toDay(then.startsOn) < x.startsOn && here) rows.push({ field: "MANAGER", value: x.managerId, startsOn: x.startsOn, reason: x.reason });
    return rows; // none when they leave, or move on, before that date
  });

/** These people report to someone from a day on, whoever they had, or nobody, before (hr-home FR-C9). What is planned for later stays. */
export function giveManager(actor: Actor, people: Moved, x: NewManager): Promise<number> {
  if (!people.length) return Promise.reject(new Refused("Choose who gets a new manager."));
  return moveAll(actor, people, x, "They already report to them on that day. Nothing was changed.", (_, __, then) =>
    then?.managerId === x.managerId ? [] : [{ field: "MANAGER", value: x.managerId, startsOn: x.startsOn, reason: x.reason, correctsId: then && toDay(then.startsOn) === x.startsOn ? then.id : undefined }], true);
}

/* ------------------------------ Private details ------------------------------ */

export type Private = { personalEmail: string | null; phone: string | null; birthDate: Day | null; address: string | null; emergencyName: string | null; emergencyPhone: string | null };
/** With the further ones, switched on or not: openDetails in paper-list.ts leaves out those that are off. */
export type PrivateAll = Private & { more: More };
const moreFor = (employeeId: string) => `employee-more:${employeeId}`;
const readPrivate = async (tx: Tx, employeeId: string): Promise<PrivateAll | null> => {
  const r = await tx.employeePrivate.findUnique({ where: { employeeId }, omit: { employeeId: true, updatedAt: true, companyId: true } });
  return r && { ...r, birthDate: r.birthDate && toDay(r.birthDate), more: r.more ? open<More>(r.more, moreFor(employeeId)) : {} };
};

/** Private details, with the look logged first (FR-B14). If it cannot be logged, nothing comes back. */
export const openPrivate = (actor: Actor, id: string): Promise<PrivateAll | null> =>
  prisma.$transaction(async (tx) => {
    await log(tx, actor, "private", id, {});
    return readPrivate(tx, id);
  });

/** Only the details named are set. The log names the fields that changed, never what they say. */
export function savePrivate(actor: Actor, id: string, version: number, x: Partial<PrivateAll>) {
  return peopleWrite(async (tx) => {
    await claim(tx, id, version);
    if (!(await savePrivateIn(tx, actor, id, x))) throw new Refused("Nothing was changed.");
  });
}
/** False when all of it is already so. */
export async function savePrivateIn(tx: Tx, actor: Actor, id: string, { more, ...x }: Partial<PrivateAll>): Promise<boolean> {
  const was = await readPrivate(tx, id), further = MORE_KEYS.filter((k) => more?.[k] !== undefined && more[k] !== (was?.more[k] ?? ""));
  const fields = [...(Object.keys(x) as (keyof Private)[]).filter((k) => x[k] !== (was?.[k] ?? null)), ...further];
  if (!fields.length) return false;
  const all = Object.fromEntries(Object.entries({ ...was?.more, ...more }).filter(([, v]) => v));
  const data = { ...x, birthDate: x.birthDate && new Date(x.birthDate), ...(further.length && { more: Object.keys(all).length ? seal(all, moreFor(id)) : null }) };
  await tx.employeePrivate.upsert({ where: { employeeId: id }, create: { employeeId: id, ...data }, update: data });
  await log(tx, actor, "private.edit", id, { fields });
  return true;
}

/* ------------------------------ Structure ------------------------------ */

const itemLog = (tx: Tx, actor: Actor, action: string, entityId: string, meta: Prisma.InputJsonObject) =>
  tx.auditLog.create({ data: { actorId: actor.id, action: `structure.${action}`, entity: "structure", entityId, meta } });

export type ItemInput = { name: string; code: string | null; parentId: string | null; /** Who heads a department; not given, it stays. */ headId?: string | null };

/** Adds an item, or renames, recodes and moves one. `stay`: a department keeps its place. */
export function saveItem(actor: Actor, target: { kind: Kind } | { id: string }, x: ItemInput, stay = false): Promise<string> {
  return peopleWrite(async (tx) => {
    const was = "id" in target ? await tx.orgItem.findUnique({ where: { id: target.id } }) : null;
    if ("id" in target && !was) throw new Refused("That entry was not found. Reload the page.");
    const kind = was?.kind ?? ("kind" in target ? target.kind : KINDS[0]);
    const name = x.name.trim();
    const same = await tx.orgItem.findFirst({ where: { kind, name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" }, id: { not: was?.id ?? "" } }, select: { retiredOn: true } });
    if (same) throw new Refused(`${FIELD_LABEL[kind]} “${name}” already exists${same.retiredOn ? ", but it is retired. Bring it back instead" : ""}.`);
    const parentId = kind === "DEPARTMENT" ? x.parentId : null;
    if (stay && was && parentId !== was.parentId) throw new Refused("Leave, attendance or a policy goes by departments, so only someone who looks after everyone can move one.");
    for (let at = parentId, first = true; at; first = false) {
      if (at === was?.id) throw new Refused("A department cannot sit inside itself.");
      const above: { parentId: string | null; retiredOn: Date | null; kind: string } | null = await tx.orgItem.findUnique({ where: { id: at }, select: { parentId: true, retiredOn: true, kind: true } });
      if (!above || above.kind !== "DEPARTMENT" || (first && above.retiredOn && at !== was?.parentId)) throw new Refused("Choose a department from the list.");
      at = above.parentId;
    }
    const headId = kind !== "DEPARTMENT" ? null : x.headId === undefined ? was?.headId ?? null : x.headId;
    if (headId && headId !== was?.headId && !(await tx.$queryRaw<unknown[]>`SELECT 1 FROM employees_as_of(${actor.today}::date) WHERE "id" = ${headId} AND "status" IN ('active', 'notice')`).length) throw new Refused("Choose a head who works here today.");
    const data = { name, code: x.code?.trim() || null, parentId, headId };
    const past = was && was.parentId !== parentId ? ended(was.past as Past<{ parentId: string | null }>, { parentId: was.parentId }, actor.today) : undefined;
    const { id } = was ? await tx.orgItem.update({ where: { id: was.id }, data: { ...data, past }, select: { id: true } }) : await tx.orgItem.create({ data: { kind, ...data }, select: { id: true } });
    await itemLog(tx, actor, was ? "edit" : "add", id, was ? { from: { name: was.name, code: was.code, parentId: was.parentId, headId: was.headId }, to: data } : { kind, ...data });
    return id;
  });
}

/** Retires an item, or brings it back. Refused while anyone is in it today or will be (SPEC edge case), with who they are. */
export function retireItem(actor: Actor, id: string, retired: boolean) {
  return peopleWrite(async (tx) => {
    const item = await tx.orgItem.findUnique({ where: { id }, include: { children: { where: { retiredOn: null }, select: { name: true } }, parent: { select: { name: true, retiredOn: true } } } });
    if (!item) throw new Refused("That entry was not found. Reload the page.");
    if (retired) {
      const used = await itemsInUse(tx, actor.today, { itemId: id });
      if (used.length) throw new Refused(`${item.name} is in use, today or in a planned change. Move these people first.`, used.map((r) => r.employeeId));
      if (item.children.length) throw new Refused(`${item.name} still has departments inside it: ${item.children.map((c) => c.name).join(", ")}. Move or retire them first.`);
    } else if (item.parent?.retiredOn) throw new Refused(`${item.name} sits inside ${item.parent.name}, which is retired. Bring that back first.`);
    await tx.orgItem.update({ where: { id }, data: { retiredOn: retired ? new Date(actor.today) : null }, select: { id: true } });
    await itemLog(tx, actor, retired ? "retire" : "restore", id, { name: item.name });
  });
}
