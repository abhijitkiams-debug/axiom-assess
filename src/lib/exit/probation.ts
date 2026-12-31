/**
 * Probation (time-and-exit FR-B1 to FR-B3). It belongs to one time someone works here, so whoever comes back starts another.
 * A date that passes decides nothing (BR-11): HR sees it as overdue. The manager gives a view, HR decides, and nobody decides about themself (BR-1).
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { why } from "../leave/entries";
import { findPerson, mayManage, peopleWhere, type Viewer } from "../people/access";
import { log, peopleWrite, Refused, type Tx } from "../people/changes";
import { addDays, isDay, showDay, toDay, type Day, type EmploymentType } from "../people/fields";
import { probationEnd, termFor } from "./dates";
import { exitSetup } from "./setup";
import { isOneOf, VIEWS, type View } from "./words";

const SOON = 30;
const gone = () => new Refused("That probation was not found. Reload the page.");

/** Run every hour. For whoever of our own people joined on or after the day HR switched it on, is here, and has none yet. */
export async function startProbations(today: Day): Promise<number> {
  if (!(await exitSetup()).on) return 0;
  return peopleWrite(async (tx) => {
    const { on, terms } = await exitSetup(tx);
    if (!on) return 0;
    const rows = await tx.$queryRaw<{ id: string; joinedOn: Day; entityId: string | null; type: EmploymentType | null }[]>`
      SELECT p."id", p."joinedOn"::text AS "joinedOn",
        (SELECT c."itemId" FROM "EmploymentChange" c WHERE c."employeeId" = p."employeeId" AND c."field" = 'LEGAL_ENTITY' AND c."current" AND c."startsOn" <= p."joinedOn" ORDER BY c."startsOn" DESC LIMIT 1) AS "entityId",
        (SELECT c."employmentType"::text FROM "EmploymentChange" c WHERE c."employeeId" = p."employeeId" AND c."field" = 'EMPLOYMENT_TYPE' AND c."current" AND c."startsOn" <= p."joinedOn" ORDER BY c."startsOn" DESC LIMIT 1) AS type
      FROM "EmploymentPeriod" p
      WHERE p."joinedOn" BETWEEN ${on}::date AND ${today}::date AND (p."lastDay" IS NULL OR p."lastDay" >= ${today}::date) AND p."employerId" IS NULL
        AND NOT EXISTS (SELECT 1 FROM "Probation" b WHERE b."periodId" = p."id")`;
    const data = rows.flatMap((r) => {
      const { months } = termFor(terms, r.entityId, r.type);
      return months ? [{ periodId: r.id, endsOn: new Date(probationEnd(r.joinedOn, months)) }] : [];
    });
    return data.length ? (await tx.probation.createMany({ data })).count : 0;
  });
}

const shown = (p: Prisma.ProbationGetPayload<object>) => ({ id: p.id, endsOn: toDay(p.endsOn), view: p.view as View | null, viewNote: p.viewNote, decision: p.decision as "CONFIRMED" | "ENDED" | null, reason: p.reason, decidedOn: p.decidedAt });
export type Probation = ReturnType<typeof shown>;
/** That of their latest time here. The caller has checked who asks: the view and its note are for HR and the manager only. */
export async function probationOf(employeeId: string): Promise<Probation | null> {
  const p = await prisma.employmentPeriod.findFirst({ where: { employeeId }, orderBy: { joinedOn: "desc" }, select: { probation: true } });
  return p?.probation ? shown(p.probation) : null;
}

type Row = { id: string; employeeId: string; name: string; number: string; endsOn: Day; view: View | null; viewNote: string | null; viewBy: string | null; managerId: string | null; managerName: string | null };
/** Open ones that end by a day, for people who are staying. */
const open = (v: Viewer, by: Day, who: Prisma.Sql) => prisma.$queryRaw<Row[]>`
  SELECT b."id", t."id" AS "employeeId", t."name", t."number", b."endsOn"::text AS "endsOn", b."view", b."viewNote", u."name" AS "viewBy", t."managerId", m."name" AS "managerName"
  FROM employees_as_of(${v.today}::date) t JOIN "EmploymentPeriod" p ON p."employeeId" = t."id" AND p."joinedOn" = t."joinedOn" JOIN "Probation" b ON b."periodId" = p."id"
    LEFT JOIN "User" u ON u."id" = b."viewById" LEFT JOIN "Employee" m ON m."id" = t."managerId"
  WHERE b."decision" IS NULL AND b."endsOn" <= ${by}::date AND t."status" = 'active' AND p."lastDay" IS NULL AND NOT (t."id" = ANY(${v.selves})) AND ${who}
    AND NOT EXISTS (SELECT 1 FROM "Exit" x WHERE x."periodId" = p."id" AND x."state" IN ('ASKED', 'CONFIRMED'))
  ORDER BY b."endsOn", t."name", t."id"`;

/** For HR: due within 30 days, and overdue. */
export const probationsDue = async (v: Viewer, days = SOON) =>
  v.scope ? (await open(v, addDays(v.today, days), peopleWhere({ ...v, reports: [], employeeId: null }))).map((p) => ({ ...p, overdue: p.endsOn < v.today })) : [];
/** For a manager: whoever reports to them and has no view yet. */
export async function viewsWanted(v: Viewer) {
  if (!v.reports.length) return [];
  return (await open(v, addDays(v.today, SOON), Prisma.sql`t."id" = ANY(${v.reports})`)).filter((p) => p.managerId === v.employeeId && !p.view);
}

type Held = { id: string; endsOn: Day; decision: string | null; employeeId: string; periodId: string };
/** The probation, held until it is saved, for someone who may. Theirs is always one of the latest time here. */
async function on<T>(v: Viewer, id: string, may: (employeeId: string) => Promise<boolean>, fn: (tx: Tx, p: Held) => Promise<T>): Promise<T> {
  const find = (db: Tx | typeof prisma) => db.probation.findUnique({ where: { id }, include: { period: { select: { employeeId: true } } } });
  const was = isId(id) ? await find(prisma) : null;
  if (!was || !(await may(was.period.employeeId))) throw gone();
  return peopleWrite(async (tx) => {
    const p = await find(tx);
    if (!p) throw gone();
    if (p.decision) throw new Refused("This was already decided. Reload the page.");
    return fn(tx, { id, endsOn: toDay(p.endsOn), decision: p.decision, employeeId: p.period.employeeId, periodId: p.periodId });
  });
}
const byHr = (v: Viewer) => async (employeeId: string) => { const p = await findPerson(v, employeeId, "full"); return !!p && mayManage(v, p); };
const did = (tx: Tx, v: Viewer, employeeId: string, meta: Prisma.InputJsonObject) => log(tx, { id: v.userId, today: v.today }, "probation", employeeId, meta);

export async function giveView(v: Viewer, id: string, view: string, note: string): Promise<void> {
  if (!isOneOf(VIEWS, view)) throw new Refused("Choose what you suggest.");
  const viewNote = view === "CONFIRM" && !note.trim() ? null : why(note, "Say why. HR reads this.");
  await on(v, id, async (e) => v.reports.includes(e) && !v.selves.includes(e) && (await findPerson(v, e))?.managerId === v.employeeId, async (tx, p) => {
    await tx.probation.update({ where: { id }, data: { view, viewNote, viewById: v.userId, viewAt: new Date() }, select: { id: true } });
    await did(tx, v, p.employeeId, { did: "view", view });
  });
}

const dayAfter = (day: Day, after: Day, what: string) => {
  if (!isDay(day)) throw new Refused("Enter a real date.");
  if (day <= after) throw new Refused(`Choose a day after ${showDay(after)}, ${what}.`);
  if (day > addDays(after, 366 * 2)) throw new Refused("That is too far ahead. Choose a day within two years.");
};
/** The manager is asked again before the new date. */
export async function extend(v: Viewer, id: string, endsOn: Day, reason: string): Promise<void> {
  const said = why(reason);
  await on(v, id, byHr(v), async (tx, p) => {
    dayAfter(endsOn, p.endsOn, "when it ends now");
    await tx.probation.update({ where: { id }, data: { endsOn: new Date(endsOn), reason: said, view: null, viewNote: null, viewById: null, viewAt: null }, select: { id: true } });
    await did(tx, v, p.employeeId, { did: "extended", from: p.endsOn, to: endsOn, why: said });
  });
}

/** `then` runs in the same save: ending opens an exit (exits.ts). */
export async function decide(v: Viewer, id: string, decision: "CONFIRMED" | "ENDED", reason: string, then?: (tx: Tx, periodId: string) => Promise<unknown>): Promise<void> {
  const said = decision === "ENDED" ? why(reason) : reason.trim() ? why(reason) : null;
  await on(v, id, byHr(v), async (tx, p) => {
    await tx.probation.update({ where: { id }, data: { decision, reason: said, decidedById: v.userId, decidedAt: new Date() }, select: { id: true } });
    await did(tx, v, p.employeeId, { did: decision === "ENDED" ? "ended" : "confirmed", ...(said && { why: said }) });
    await then?.(tx, p.periodId);
  });
}

/** For someone who was here before probation was switched on. */
export async function setProbation(v: Viewer, employeeId: string, endsOn: Day, reason: string): Promise<void> {
  if (!(await byHr(v)(employeeId))) throw new Refused("Employee not found.");
  const said = why(reason);
  await peopleWrite(async (tx) => {
    const p = await tx.employmentPeriod.findFirstOrThrow({ where: { employeeId }, orderBy: { joinedOn: "desc" }, select: { id: true, joinedOn: true, lastDay: true, employerId: true, probation: { select: { id: true } } } });
    if (p.employerId) throw new Refused("They are on an agency’s payroll, so they have no probation here.");
    if (p.probation) throw new Refused("They already have a probation. Extend that one.");
    if (p.lastDay) throw new Refused("They are leaving or have left.");
    if (!isDay(endsOn) || endsOn <= toDay(p.joinedOn)) throw new Refused(`Choose a day after ${showDay(toDay(p.joinedOn))}, when they joined.`);
    await tx.probation.create({ data: { periodId: p.id, endsOn: new Date(endsOn), reason: said }, select: { id: true } });
    await did(tx, v, employeeId, { did: "set", to: endsOn, why: said });
  });
}
