/**
 * Leaving (time-and-exit FR-B3 to FR-B9, FR-B11, FR-B13; DESIGN section 6). An exit says why and how someone leaves. Its confirmed dates are the
 * record's own, saved by setLeavingIn in the same step, so they are in one place (FR-B7). "Left" is worked out from the last day.
 * HR's functions answer "not found" outside their people, and for themself (BR-1, BR-2). Until HR confirms, a resignation is known to the
 * person, the managers above them and HR in scope, and what HR prepares is known to HR alone (BR-8).
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { exitLines, heldBy, type ExitLine } from "../desks/assets";
import { desksOf } from "../desks/desks";
import { why } from "../leave/entries";
import { leaveFor } from "../leave/views";
import { offerWhere } from "../offers/access";
import { OWNERS, taskFrom, type Owner } from "../offers/setup";
import { samePerson } from "../password";
import { companyZone, findPerson, mayManage, PAGE, peopleWhere, personOn, type Person, type Viewer } from "../people/access";
import { lastingAdmins, log, openPrivate, peopleWrite, Refused, setLeavingIn, type Tx } from "../people/changes";
import { addDays, hasLeft, isDay, showDay, toDay, todayIn, type Day } from "../people/fields";
import { placeDays } from "../time/place";
import { lastDayFor, termFor, wagesDue } from "./dates";
import { decide } from "./probation";
import { exitSetup, type ExitTaskInput } from "./setup";
import { EXIT_KINDS, isOneOf, REASONS, WITH_NOTICE, type ExitKind, type ExitState, type Reason } from "./words";

const OPEN = ["ASKED", "CONFIRMED"];
const MAX_TASKS = 60;
const gone = () => new Refused("That exit was not found. Reload the page.");
const actor = (v: Viewer) => ({ id: v.userId, today: v.today });
/** Every step is in the audit log, with the exit it belongs to (BR-12). */
export const did = (tx: Tx, v: Viewer, employeeId: string, exitId: string, what: string, more: Prisma.InputJsonObject = {}) => log(tx, actor(v), "exit", employeeId, { exitId, did: what, ...more });

const include = { period: { select: { id: true, employeeId: true, noticeFrom: true, lastDay: true } } } satisfies Prisma.ExitInclude;
type Row = Prisma.ExitGetPayload<{ include: typeof include }>;
export type Held = Row & { kind: ExitKind; state: ExitState; employeeId: string; lastDay: Day | null; noticeFrom: Day | null; passed: boolean };
const read = (r: Row, today: Day): Held => {
  const lastDay = r.period.lastDay && toDay(r.period.lastDay);
  return { ...r, kind: r.kind as ExitKind, state: r.state as ExitState, employeeId: r.period.employeeId, lastDay, noticeFrom: r.period.noticeFrom && toDay(r.period.noticeFrom), passed: r.state === "CONFIRMED" && !!lastDay && lastDay < today };
};

/** Someone the viewer manages, never themself. */
export const theirs = async (v: Viewer, employeeId: string): Promise<Person | null> => { const p = await findPerson(v, employeeId, "full"); return p && mayManage(v, p) ? p : null; };
/** An exit HR may work on, whatever its state. */
export async function findExit(v: Viewer, id: string): Promise<{ exit: Held; person: Person } | null> {
  const r = v.scope && isId(id) ? await prisma.exit.findUnique({ where: { id }, include }) : null;
  const person = r && (await theirs(v, r.period.employeeId));
  return person ? { exit: read(r, v.today), person } : null;
}
/** The same, held until it is saved, and still open. Once they work here again only what doesn't touch their record goes on: `evenRehired`. */
export async function change<T>(v: Viewer, id: string, fn: (tx: Tx, e: Held) => Promise<T>, evenRehired = false): Promise<T> {
  if (!(await findExit(v, id))) throw gone();
  return peopleWrite(async (tx) => {
    const e = read(await tx.exit.findUniqueOrThrow({ where: { id }, include }), v.today);
    if (!OPEN.includes(e.state)) throw new Refused("This exit is closed. Reload the page.");
    if (!evenRehired && (await newest(tx, e.employeeId)).id !== e.periodId) throw new Refused("They work here again, so this exit stays as it is. If they leave again, start a new one on their record.");
    return fn(tx, e);
  });
}
const note = (s: string) => { const t = s.trim(); if (t.length > 1000) throw new Refused("Use up to 1,000 characters for the note."); return t || null; };
const newest = (tx: Tx | typeof prisma, employeeId: string) => tx.employmentPeriod.findFirstOrThrow({ where: { employeeId }, orderBy: { joinedOn: "desc" }, select: { id: true, joinedOn: true, lastDay: true, exits: { where: { state: { in: OPEN } }, select: { id: true, kind: true } } } });

/* ------------------------------ The person ------------------------------ */

export async function resign(v: Viewer, x: { lastDay: Day; reason: string; note: string; password: string }): Promise<string> {
  const employeeId = v.employeeId;
  if (!employeeId || !v.employed) throw new Refused("You can resign once you work here.");
  if (!isDay(x.lastDay)) throw new Refused("Enter a real date for your last day.");
  if (x.lastDay < v.today) throw new Refused("Choose a last day that is today or later.");
  if (x.lastDay > addDays(v.today, 366)) throw new Refused("Choose a last day within a year.");
  if (!isOneOf(REASONS, x.reason)) throw new Refused("Choose a reason from the list.");
  const said = note(x.note);
  await samePerson(v.userId, x.password, "resign");
  return peopleWrite(async (tx) => {
    const p = await newest(tx, employeeId);
    if (p.exits.some((e) => e.kind === "RESIGNED")) throw new Refused("You have already resigned. Reload the page.");
    // What HR may be preparing is not for them to learn here.
    if (p.lastDay || p.exits.length) throw new Refused("You can’t resign here just now. Talk to HR.");
    const { id } = await tx.exit.create({ data: { periodId: p.id, kind: "RESIGNED", askedLastDay: new Date(x.lastDay), reason: x.reason, note: said, createdById: v.userId }, select: { id: true } });
    await did(tx, v, employeeId, id, "asked", { lastDay: x.lastDay });
    return id;
  });
}

/** Until HR confirms the last day (D8). */
export async function withdraw(v: Viewer, id: string): Promise<void> {
  await peopleWrite(async (tx) => {
    const r = isId(id) && v.employeeId ? await tx.exit.findUnique({ where: { id }, include }) : null;
    if (!r || r.period.employeeId !== v.employeeId || r.kind !== "RESIGNED") throw gone();
    if (r.state === "CONFIRMED") throw new Refused("Your last day is confirmed. Ask HR to cancel it.");
    if (r.state !== "ASKED") throw new Refused("This is closed. Reload the page.");
    await tx.exit.update({ where: { id }, data: { state: "WITHDRAWN", endedById: v.userId, endedAt: new Date() }, select: { id: true } });
    await did(tx, v, r.period.employeeId, id, "withdrawn");
  });
}

/* ------------------------------ HR ------------------------------ */

async function openIn(tx: Tx, v: Viewer, employeeId: string, periodId: string, x: { kind: string; note: string }): Promise<string> {
  if (!isOneOf(EXIT_KINDS, x.kind)) throw new Refused("Choose how they leave from the list.");
  if (await tx.exit.count({ where: { periodId, state: { in: OPEN } } })) throw new Refused("They already have an open exit. Reload the page.");
  const { id } = await tx.exit.create({ data: { periodId, kind: x.kind, note: note(x.note), createdById: v.userId }, select: { id: true } });
  await did(tx, v, employeeId, id, "opened", { kind: x.kind });
  return id;
}
export async function openExit(v: Viewer, employeeId: string, x: { kind: string; note: string }): Promise<string> {
  if (!(await theirs(v, employeeId))) throw new Refused("Employee not found.");
  return peopleWrite(async (tx) => openIn(tx, v, employeeId, (await newest(tx, employeeId)).id, x));
}

/** Ends someone's probation and opens their exit, both or neither. */
export async function decideAndOpen(v: Viewer, probationId: string, kind: string, reason: string): Promise<string> {
  if (kind !== "DISMISSED" && kind !== "CONTRACT_END") throw new Refused("Choose how their job ends.");
  let id = "";
  await decide(v, probationId, "ENDED", reason, async (tx, periodId) => {
    const { employeeId } = await tx.employmentPeriod.findUniqueOrThrow({ where: { id: periodId }, select: { employeeId: true } });
    id = await openIn(tx, v, employeeId, periodId, { kind, note: "" });
  });
  return id;
}

export type Proposal = { noticeFrom: Day; lastDay: Day; noticeDays: number; probation: boolean };
/** The day their notice gives, for someone who gives or gets notice. It was given when it was entered here, unless HR says another day. */
async function proposalFor(db: Tx | typeof prisma, e: Pick<Row, "kind" | "createdAt" | "askedLastDay" | "periodId">, p: Pick<Person, "entityId" | "employmentType">, from?: Day | null): Promise<Proposal | null> {
  if (!WITH_NOTICE.includes(e.kind as ExitKind)) return null;
  const [{ terms }, on, zone] = await Promise.all([exitSetup(db), db.probation.findUnique({ where: { periodId: e.periodId } }), companyZone(db)]);
  const given = from ?? todayIn(zone, e.createdAt), term = termFor(terms, p.entityId, p.employmentType);
  // A date that passed decides nothing: they are on probation until someone confirms them (BR-11).
  const probation = !!on && on.decision !== "CONFIRMED", noticeDays = probation ? term.noticeDuring : term.noticeAfter;
  return { noticeFrom: given, lastDay: lastDayFor(given, noticeDays, e.askedLastDay && toDay(e.askedLastDay)), noticeDays, probation };
}

/** Confirms the dates, or moves confirmed ones. A day other than the notice gives needs a reason, and so does every move (FR-B6). */
export async function confirmExit(v: Viewer, id: string, x: { noticeFrom: Day | null; lastDay: Day; why?: string; version: number }): Promise<void> {
  if (!isDay(x.lastDay) || (x.noticeFrom !== null && !isDay(x.noticeFrom))) throw new Refused("Enter real dates.");
  if (x.lastDay > addDays(v.today, 731)) throw new Refused("Choose a last day within two years.");
  const found = await findExit(v, id);
  if (!found) throw gone();
  await change(v, id, async (tx, e) => {
    const noticeFrom = e.kind === "DIED" ? null : x.noticeFrom;
    const first = e.state === "ASKED", proposal = await proposalFor(tx, e, found.person, noticeFrom);
    const other = !first || (proposal !== null && x.lastDay !== proposal.lastDay);
    const gives = first && proposal ? `Notice from ${showDay(proposal.noticeFrom)} gives ${showDay(proposal.lastDay)}. ` : "";
    const said = other || x.why?.trim() ? why(x.why ?? "", `${gives}Say why it is another day: early release, notice given up, or extended.`) : null;
    await setLeavingIn(tx, actor(v), e.employeeId, x.version, { noticeFrom, lastDay: x.lastDay, reason: EXIT_KINDS[e.kind] });
    await tx.exit.update({ where: { id }, data: { why: said, ...(first && { state: "CONFIRMED", confirmedById: v.userId, confirmedAt: new Date() }) }, select: { id: true } });
    if (first) await startTasks(tx, e, v.today);
    await did(tx, v, e.employeeId, id, first ? "confirmed" : "dates changed", { from: e.lastDay, to: x.lastDay, ...(said && { why: said }) });
  });
}

export async function changeKind(v: Viewer, id: string, kind: string, reason: string): Promise<void> {
  if (!isOneOf(EXIT_KINDS, kind)) throw new Refused("Choose how they leave from the list.");
  const said = why(reason);
  await change(v, id, async (tx, e) => {
    if (e.kind === kind) throw new Refused("That is already how they leave.");
    await tx.exit.update({ where: { id }, data: { kind }, select: { id: true } });
    if (e.state === "CONFIRMED") {
      const { version } = await tx.employee.findUniqueOrThrow({ where: { id: e.employeeId }, select: { version: true } });
      await setLeavingIn(tx, actor(v), e.employeeId, version, { noticeFrom: kind === "DIED" ? null : e.noticeFrom, lastDay: e.lastDay, reason: EXIT_KINDS[kind] });
    }
    await did(tx, v, e.employeeId, id, "kind changed", { from: e.kind, to: kind, why: said });
  });
}

/** The dates go, the checklist is over, and the history stays (FR-B13). A sign-in that was closed stays closed until someone opens it. */
export async function cancelExit(v: Viewer, id: string, reason: string): Promise<void> {
  const endReason = why(reason);
  await change(v, id, async (tx, e) => {
    if (e.passed) throw new Refused("Their last day has passed, so this can’t be cancelled. If they come back, rehire them.");
    if (e.state === "CONFIRMED") {
      const { version } = await tx.employee.findUniqueOrThrow({ where: { id: e.employeeId }, select: { version: true } });
      await setLeavingIn(tx, actor(v), e.employeeId, version, { noticeFrom: null, lastDay: null, reason: null });
    }
    await tx.exit.update({ where: { id }, data: { state: "CANCELLED", endReason, endedById: v.userId, endedAt: new Date() }, select: { id: true } });
    // Ending the probation led here, so it is open again.
    await tx.probation.updateMany({ where: { periodId: e.periodId, decision: "ENDED" }, data: { decision: null, reason: null, decidedById: null, decidedAt: null } });
    await did(tx, v, e.employeeId, id, "cancelled", { why: endReason });
  });
}

/* ------------------------------ The checklist ------------------------------ */

const isHere = async (tx: Tx, ids: string[], today: Day) => new Set((await tx.employee.findMany({ where: { id: { in: ids } }, select: { id: true, periods: true } })).filter((e) => !hasLeft(e.periods, today)).map((e) => e.id));
/** A copy of the company's list for this kind. What was for someone who has left, or for the person themself, goes to HR. */
async function startTasks(tx: Tx, e: Held, today: Day) {
  const tasks = (await exitSetup(tx)).tasks.filter((t) => !t.kinds.length || t.kinds.includes(e.kind));
  const here = await isHere(tx, tasks.flatMap((t) => t.ownerId ?? []), today);
  here.delete(e.employeeId);
  await tx.exitTask.createMany({ data: tasks.map(({ name, owner, ownerId, deskId, days, needed }) => ({ exitId: e.id, name, days, needed, ...(owner === "PERSON" && !here.has(ownerId!) ? { owner: "HR" } : { owner, ownerId, deskId }) })) });
}

const confirmed = (e: Held) => { if (e.state !== "CONFIRMED") throw new Refused("Confirm the last day first."); };
export async function saveExitTask(v: Viewer, id: string, taskId: string | null, x: ExitTaskInput): Promise<void> {
  await change(v, id, async (tx, e) => {
    confirmed(e);
    const { kindId: _, ...task } = await taskFrom(tx, { ...x, kindId: null }), data = { ...task, needed: x.needed };
    if (data.ownerId === e.employeeId) throw new Refused("They are leaving. Choose someone else.");
    if (taskId === null) {
      if ((await tx.exitTask.count({ where: { exitId: id } })) >= MAX_TASKS) throw new Refused(`Keep it to ${MAX_TASKS} tasks.`);
      await tx.exitTask.create({ data: { ...data, exitId: id }, select: { id: true } });
    } else if (!(await tx.exitTask.updateMany({ where: { id: taskId, exitId: id }, data })).count) throw new Refused("That task is gone. Reload the page.");
    await did(tx, v, e.employeeId, id, taskId ? "task changed" : "task added", { task: data.name });
  }, true);
}
export async function removeExitTask(v: Viewer, id: string, taskId: string): Promise<void> {
  await change(v, id, async (tx, e) => {
    const t = await tx.exitTask.findFirst({ where: { id: taskId, exitId: id }, select: { name: true } });
    if (!t) throw new Refused("That task is gone. Reload the page.");
    await tx.exitTask.delete({ where: { id: taskId }, select: { id: true } });
    await did(tx, v, e.employeeId, id, "task removed", { task: t.name });
  }, true);
}

export type MyExitTask = { id: string; task: string; due: Day; done: boolean; name: string; role: string | null; location: string | null; lastDay: Day };
/** The viewer's own tasks for people who are leaving: who, where and when, never why. What they did stays for 30 days. */
export async function myExitTasks(v: Viewer): Promise<MyExitTask[]> {
  if (!v.employeeId) return [];
  const desks = (await desksOf(v)).map((d) => d.id);
  return prisma.$queryRaw<MyExitTask[]>`SELECT k."id", k."name" AS task, (p."lastDay" + k."days")::text AS due, k."doneAt" IS NOT NULL AS done, t."name", g."name" AS role, l."name" AS location, p."lastDay"::text AS "lastDay"
    FROM "ExitTask" k JOIN "Exit" x ON x."id" = k."exitId" JOIN "EmploymentPeriod" p ON p."id" = x."periodId" JOIN employees_as_of(${v.today}::date) t ON t."id" = p."employeeId"
      LEFT JOIN "OrgItem" g ON g."id" = t."designationId" LEFT JOIN "OrgItem" l ON l."id" = t."locationId"
    WHERE x."state" = 'CONFIRMED' AND p."lastDay" IS NOT NULL AND t."id" <> ${v.employeeId} AND (k."doneAt" IS NULL OR k."doneAt" > now() - interval '30 days')
      AND (k."ownerId" = ${v.employeeId} OR k."deskId" = ANY(${desks}) OR (k."owner" = 'MANAGER' AND t."managerId" = ${v.employeeId}))
    ORDER BY done, due, k."id"`;
}

/** Done, or not after all: by whoever's task it is, and by HR for any of them. Pressing twice changes nothing. */
export async function tickExitTask(v: Viewer, taskId: string, done: boolean): Promise<void> {
  const t = isId(taskId) ? await prisma.exitTask.findUnique({ where: { id: taskId }, select: { exitId: true, name: true, exit: { select: { state: true, period: { select: { employeeId: true } } } } } }) : null;
  if (!t || t.exit.state !== "CONFIRMED" || !((await myExitTasks(v)).some((x) => x.id === taskId) || (await findExit(v, t.exitId)))) throw new Refused("Task not found. Reload the page.");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.exitTask.updateMany({ where: { id: taskId, doneAt: done ? null : { not: null } }, data: done ? { doneAt: new Date(), doneById: v.userId } : { doneAt: null, doneById: null } });
    if (count) await did(tx, v, t.exit.period.employeeId, t.exitId, done ? "task done" : "task opened again", { task: t.name });
  });
}

/* ------------------------------ Reading ------------------------------ */

/** What the leaver still has, once the last day is confirmed (run-the-day FR-B8). It never moves the wages or the last day (D7). */
export async function itemsOf(e: Held, db: Tx | typeof prisma = prisma): Promise<ExitLine[]> {
  if (!e.lastDay || e.state !== "CONFIRMED") return [];
  const again = await db.employmentPeriod.findFirst({ where: { employeeId: e.employeeId, joinedOn: { gt: new Date(e.lastDay) } }, orderBy: { joinedOn: "asc" }, select: { joinedOn: true } });
  return exitLines(e.employeeId, todayIn(await companyZone(db), e.createdAt), again && toDay(again.joinedOn), db);
}
/** What the letters still wait for: tasks marked so, and the items of a desk that says so. */
export const waitFor = (tasks: { name: string; needed: boolean; done: boolean }[], items: ExitLine[]) => [...tasks.filter((t) => t.needed && !t.done), ...items.filter((l) => l.lettersWait && l.left.length)].map((x) => x.name);

/** What is left on the last day, by type, and when final wages are due. No rupees. */
async function lastDayFacts(e: Held, today: Day) {
  if (!e.lastDay || e.state !== "CONFIRMED") return { leave: [], wagesDue: null, items: [] };
  const at = await personOn(e.employeeId, e.lastDay);
  const [items, leave, days] = await Promise.all([itemsOf(e),leaveFor(e.employeeId, today, e.lastDay), placeDays(at.locationId, addDays(e.lastDay, 1), addDays(e.lastDay, 60))]);
  return { items, leave: leave.types.flatMap((t) => (t.left === null ? [] : [{ name: t.name, left: t.left }])), wagesDue: wagesDue(e.kind, e.lastDay, days) };
}

/** What still hangs on them. Listed for HR; nothing is given to someone else by itself. */
async function tiesOf(v: Viewer, e: Held, p: Person) {
  const until = e.lastDay ?? v.today, userId = p.userId ?? "";
  const user = p.userId ? await prisma.user.findUnique({ where: { id: p.userId }, select: { role: true, active: true } }) : null;
  const [reports, leave, interviews, offers, tasks, others] = await Promise.all([
    prisma.$queryRaw<{ id: string; name: string }[]>`SELECT "id", "name" FROM employees_as_of(${v.today}::date) WHERE "managerId" = ${p.id} AND "status" <> 'left' ORDER BY "name", "id"`,
    prisma.leaveRequest.findMany({ where: { employeeId: p.id, state: { in: ["WAITING", "APPROVED"] }, toDay: { gt: new Date(until) } }, orderBy: { fromDay: "asc" }, select: { id: true, fromDay: true, toDay: true } }),
    prisma.interviewBooking.findMany({ where: { interviewerId: userId, status: "BOOKED", startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" }, take: 50, select: { id: true, startsAt: true, student: { select: { name: true } } } }),
    prisma.$queryRaw<{ id: string; name: string }[]>`SELECT o."id", v."name" FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live"
      WHERE o."state" IN ('DRAFT', 'WAITING', 'SENT') AND (${userId} = ANY(v."editorIds") OR v."managerId" = ${p.id}) AND ${offerWhere(v)} ORDER BY v."name" LIMIT 50`,
    prisma.joiningTask.count({ where: { ownerId: p.id, doneAt: null, joining: { offer: { state: { in: ["ACCEPTED", "JOINED"] } } } } }),
    prisma.exitTask.count({ where: { ownerId: p.id, doneAt: null, exit: { state: "CONFIRMED" } } }),
  ]);
  return {
    reports, interviews: interviews.map((i) => ({ id: i.id, at: i.startsAt, name: i.student.name })), offers, tasks: tasks + others,
    leave: leave.map((l) => ({ id: l.id, fromDay: toDay(l.fromDay), toDay: toDay(l.toDay) })),
    lastAdmin: user?.role === "SUPER_ADMIN" && user.active && !(await lastingAdmins(prisma, userId)),
  };
}

type Step = { did: string; by: string | null; at: Date; from?: string; to?: string; why?: string; kind?: string; task?: string; file?: string; lastDay?: string; email?: string };
async function historyOf(employeeId: string, exitId: string): Promise<Step[]> {
  const rows = await prisma.auditLog.findMany({ where: { action: "employee.exit", entityId: employeeId, meta: { path: ["exitId"], equals: exitId } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 300 });
  const users = new Map((await prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => r.actorId ?? []) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return rows.map((r) => {
    const { exitId: _, ...meta } = r.meta as unknown as Omit<Step, "by" | "at"> & { exitId: string };
    return { ...meta, by: r.actorId && (users.get(r.actorId) ?? null), at: r.createdAt };
  });
}

/** All of one exit, for HR. Null when it isn't theirs to see. */
export async function exitFor(v: Viewer, id: string) {
  const found = await findExit(v, id);
  if (!found) return null;
  const { exit: e, person } = found;
  const [latest, tasks, facts, ties, history, proposal, manager, version] = await Promise.all([
    newest(prisma, e.employeeId),
    prisma.exitTask.findMany({ where: { exitId: id }, orderBy: [{ days: "asc" }, { id: "asc" }], include: { person: { select: { number: true, name: true } }, desk: { select: { name: true } } } }),
    lastDayFacts(e, v.today), tiesOf(v, e, person), historyOf(e.employeeId, id), e.state === "ASKED" ? proposalFor(prisma, e, person) : null,
    person.managerId ? prisma.employee.findUnique({ where: { id: person.managerId }, select: { name: true } }) : null,
    prisma.employee.findUniqueOrThrow({ where: { id: e.employeeId }, select: { version: true } }),
  ]);
  const contact = e.kind === "DIED" ? await openPrivate(actor(v), e.employeeId) : null; // logged, as on the record
  return {
    id, employeeId: e.employeeId, person, managerName: manager?.name ?? null, version: version.version, kind: e.kind, state: e.state, passed: e.passed, rehired: latest.id !== e.periodId, reason: e.reason as Reason | null, note: e.note,
    askedLastDay: e.askedLastDay && toDay(e.askedLastDay), noticeFrom: e.noticeFrom, lastDay: e.lastDay, why: e.why, endReason: e.endReason, proposal, ...facts, ties, history,
    emergency: contact && { name: contact.emergencyName, phone: contact.emergencyPhone },
    waitsFor: waitFor(tasks.map((t) => ({ name: t.name, needed: t.needed, done: !!t.doneAt })), facts.items),
    accessClosedAt: e.accessClosedAt, lettersReleasedAt: e.lettersReleasedAt, releaseWhy: e.releaseWhy,
    tasks: tasks.map((t) => ({ id: t.id, name: t.name, owner: t.owner as Owner, ownerId: t.ownerId, deskId: t.deskId, ownerName: t.person ? `${t.person.number} · ${t.person.name}` : t.desk?.name ?? OWNERS[t.owner as Owner], days: t.days, due: e.lastDay && addDays(e.lastDay, t.days), needed: t.needed, done: !!t.doneAt })),
  };
}
export type ExitDetail = NonNullable<Awaited<ReturnType<typeof exitFor>>>;

/** The viewer's own, from the job they have now: what they asked, or what HR confirmed. Not what HR is still preparing. */
export async function myExit(v: Viewer) {
  if (!v.employeeId) return null;
  const r = await prisma.exit.findFirst({ where: { state: { in: OPEN }, periodId: (await newest(prisma, v.employeeId)).id }, include });
  if (!r) return null;
  const e = read(r, v.today);
  if (e.state === "ASKED" && e.kind !== "RESIGNED") return null;
  const asked = e.askedLastDay !== null;
  return { id: e.id, state: e.state, resigned: e.kind === "RESIGNED", askedLastDay: e.askedLastDay && toDay(e.askedLastDay), reason: asked ? (e.reason as Reason | null) : null, note: asked ? e.note : null, noticeFrom: e.noticeFrom, lastDay: e.state === "CONFIRMED" ? e.lastDay : null, ...(await lastDayFacts(e, v.today)) };
}
export type MyExit = NonNullable<Awaited<ReturnType<typeof myExit>>>;

/** For the managers above: who resigned, and whose last day is confirmed. Why, only when the person said so themself. */
export async function teamExits(v: Viewer) {
  if (!v.reports.length) return [];
  const rows = await prisma.exit.findMany({
    where: { period: { employeeId: { in: v.reports } }, OR: [{ state: "ASKED", kind: "RESIGNED" }, { state: "CONFIRMED" }] },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { period: { select: { ...include.period.select, employee: { select: { name: true } } } } },
  });
  return rows.map((r) => ({ ...read(r, v.today), name: r.period.employee.name })).filter((e) => !e.passed && !v.selves.includes(e.employeeId)).map((e) => {
    const own = e.kind === "RESIGNED" && e.askedLastDay;
    return { id: e.id, employeeId: e.employeeId, name: e.name, state: e.state, askedLastDay: own ? toDay(own) : null, reason: own ? (e.reason as Reason | null) : null, note: own ? e.note : null, lastDay: e.state === "CONFIRMED" ? e.lastDay : null };
  });
}

/** How many resignations wait for HR's answer, for the menu. */
export async function resignationsWaiting(v: Viewer): Promise<number> {
  if (!v.scope) return 0;
  const [{ n }] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "Exit" e JOIN "EmploymentPeriod" p ON p."id" = e."periodId" JOIN employees_as_of(${v.today}::date) t ON t."id" = p."employeeId"
    WHERE e."state" = 'ASKED' AND e."kind" = 'RESIGNED' AND ${peopleWhere({ ...v, reports: [], employeeId: null }, "full")} AND NOT (t."id" = ANY(${v.selves}))`;
  return n;
}
/** Every exit of someone, newest first, for HR who manages them: the caller has checked. */
export const exitsOf = async (employeeId: string) =>
  (await prisma.exit.findMany({ where: { period: { employeeId } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, kind: true, state: true, createdAt: true, period: { select: { joinedOn: true } } } }))
    .map((e) => ({ id: e.id, kind: e.kind as ExitKind, state: e.state as ExitState, open: OPEN.includes(e.state), openedOn: e.createdAt, joinedOn: e.period.joinedOn }));

export type ExitQuery = { q: string; show: "open" | "left" | "none"; page: number };
export type ExitRow = { id: string | null; employeeId: string; name: string; number: string; department: string | null; location: string | null; kind: ExitKind | null; state: ExitState; lastDay: Day | null; asked: Day | null; tasks: number; late: number; reports: number; released: boolean };
/** HR's lists by last day (FR-B9). "none": a last day was entered or imported without an exit, and hasn't passed. */
export async function listExits(v: Viewer, x: ExitQuery, size = PAGE): Promise<{ rows: ExitRow[]; total: number; counts: Record<ExitQuery["show"], number> }> {
  if (!v.scope) return { rows: [], total: 0, counts: { open: 0, left: 0, none: 0 } };
  const like = `%${x.q.trim().replace(/[\\%_]/g, "\\$&")}%`;
  const from = Prisma.sql`FROM employees_as_of(${v.today}::date) t JOIN "EmploymentPeriod" p ON p."employeeId" = t."id" LEFT JOIN "Exit" e ON e."periodId" = p."id" AND e."state" IN ('ASKED', 'CONFIRMED')
    WHERE ${peopleWhere({ ...v, reports: [], employeeId: null }, "full")} AND NOT (t."id" = ANY(${v.selves})) AND (t."name" ILIKE ${like} OR t."number" ILIKE ${like})`;
  const show = Prisma.sql`CASE WHEN e."id" IS NULL THEN CASE WHEN p."lastDay" >= ${v.today}::date THEN 'none' END WHEN e."state" = 'CONFIRMED' AND p."lastDay" < ${v.today}::date THEN 'left' ELSE 'open' END`;
  const [rows, sums] = await Promise.all([
    prisma.$queryRaw<(ExitRow & { again: Day | null })[]>`WITH now AS MATERIALIZED (SELECT "id", "managerId", "status" FROM employees_as_of(${v.today}::date)) SELECT e."id", t."id" AS "employeeId", t."name", t."number", d."name" AS department, l."name" AS location, e."kind", e."state", p."lastDay"::text AS "lastDay", e."askedLastDay"::text AS asked,
        (SELECT count(*)::int FROM "ExitTask" k WHERE k."exitId" = e."id" AND k."doneAt" IS NULL) AS tasks,
        (SELECT count(*)::int FROM "ExitTask" k WHERE k."exitId" = e."id" AND k."doneAt" IS NULL AND p."lastDay" + k."days" < ${v.today}::date) AS late,
        (SELECT min(n."joinedOn")::text FROM "EmploymentPeriod" n WHERE n."employeeId" = t."id" AND n."joinedOn" > p."lastDay") AS again,
        (SELECT count(*)::int FROM now r WHERE r."managerId" = t."id" AND r."status" <> 'left') AS reports, e."lettersReleasedAt" IS NOT NULL AS released
      FROM (SELECT t."id" AS tid, p."id" AS pid, e."id" AS eid ${from} AND ${show} = ${x.show} ORDER BY CASE WHEN ${x.show} = 'left' THEN p."lastDay" END DESC, COALESCE(p."lastDay", e."askedLastDay") NULLS FIRST, t."name", p."id" LIMIT ${size} OFFSET ${(x.page - 1) * size}) s
        JOIN employees_as_of(${v.today}::date) t ON t."id" = s.tid JOIN "EmploymentPeriod" p ON p."id" = s.pid LEFT JOIN "Exit" e ON e."id" = s.eid
        LEFT JOIN "OrgItem" d ON d."id" = t."departmentId" LEFT JOIN "OrgItem" l ON l."id" = t."locationId"
      ORDER BY CASE WHEN ${x.show} = 'left' THEN p."lastDay" END DESC, COALESCE(p."lastDay", e."askedLastDay") NULLS FIRST, t."name", p."id"`,
    prisma.$queryRaw<{ show: ExitQuery["show"] | null; n: number }[]>`SELECT ${show} AS show, count(*)::int AS n ${from} GROUP BY 1`,
  ]);
  const counts = { open: 0, left: 0, none: 0 };
  for (const s of sums) if (s.show) counts[s.show] = s.n;
  // What a desk still waits for is a task too, as on the exit's own page.
  const held = await heldBy(rows.filter((r) => r.state === "CONFIRMED").map((r) => r.employeeId));
  return {
    rows: rows.map(({ again, ...r }) => {
      const desks = r.state === "CONFIRMED" ? new Set((held.get(r.employeeId) ?? []).filter((h) => !again || h.since < again).map((h) => h.deskId)).size : 0;
      return { ...r, tasks: r.tasks + desks, late: r.late + (r.lastDay! < v.today ? desks : 0) };
    }),
    total: counts[x.show], counts,
  };
}
