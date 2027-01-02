/**
 * A lender's request for people: an opening that knows its lender, city and target date (field-hiring FR-A1, D1). The opening holds its places and state;
 * everything written here goes with it. HR writes, which the caller checks; what a reader sees goes through reach.ts.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { turnDown } from "../openings/deciding";
import { undecided } from "../openings/applicants";
import { allFilled, holdOpening, OF_MANDATE, setOpeningState } from "../openings/openings";
import { PAGE, companyZone } from "../people/access";
import { peopleWrite, Refused, type Actor, type Tx } from "../people/changes";
import { isDay, type Day } from "../people/fields";
import { UNTOUCHED } from "../plan/drafts";
import { VISITED } from "../plan/inround";
import { copyPlan } from "../plan/plans";
import { daysBetween } from "../time/calendar";
import { MANDATE_KINDS, roleOf, type MandateKind } from "./lists";
import { reachOf, within, type Reader } from "./reach";
import { staged, STAGES, type Stage } from "./stage";

export const PRIORITIES = { HIGH: "High", NORMAL: "Normal", LOW: "Low" } as const;
export type Priority = keyof typeof PRIORITIES;
/** Filled is worked out: every place has its first visit (BR-1). Closed without that is cancelled. */
export const MANDATE_STATUS = { OPEN: "Open", HOLD: "On hold", FILLED: "Filled", CANCELLED: "Cancelled" } as const;
export type MandateStatus = keyof typeof MANDATE_STATUS;
export type MandateInput = {
  kind: MandateKind; cityId: string; lenderId: string; places: number; assigneeId: string | null; openOn: Day; targetOn: Day; priority: Priority; entityId: string; locationId: string;
  /** Whether its lender wants a police verification of everyone (D6). Not said: no, or as it was. */
  verification?: boolean;
};

export const codeOf = (number: number) => `M-${String(number).padStart(5, "0")}`;
const FILLED = Prisma.sql`${VISITED} >= p."places"`;
/** Over FROM. */
export const STATUS = Prisma.sql`CASE WHEN ${FILLED} THEN 'FILLED' WHEN p."state" = 'CLOSED' THEN 'CANCELLED' WHEN p."state" = 'PAUSED' THEN 'HOLD' ELSE 'OPEN' END`;
export const over = (filled: boolean) => `This mandate is ${filled ? "filled and closed" : "cancelled"}.`;
/** Who a mandate can be given to. */
export const CAN_BE_GIVEN = { active: true, OR: [{ role: { in: ["RECRUITER", "HR", "SUPER_ADMIN"] } }, { role: "STAFF", staffAccess: { role: { levels: { path: ["FIELD"], equals: "MANAGE" } } } }] } satisfies Prisma.UserWhereInput;
export const assignees = () => prisma.user.findMany({ where: CAN_BE_GIVEN, orderBy: [{ role: "desc" }, { name: "asc" }], select: { id: true, name: true, role: true } });

const log = (tx: Tx, actor: Actor, action: string, id: string, meta: Prisma.InputJsonObject = {}) =>
  tx.auditLog.create({ data: { actorId: actor.id, action: `mandate.${action}`, entity: "mandate", entityId: id, meta } });

/** Never the lender: the person hired reads the title. */
const titled = (kind: MandateKind, city: string, number: number) => `${MANDATE_KINDS[kind]}, ${city} (${codeOf(number)})`;

/** Asks the database each question once: a sheet names the same few cities and lenders a thousand times. */
const remembered = () => {
  const known = new Map<string, unknown>();
  return async <T>(key: string, ask: () => Promise<T>): Promise<T> => { if (!known.has(key)) known.set(key, await ask()); return known.get(key) as T; };
};

/** What it names must exist. `was`: what it already has may stay, though taken off the list since. Returns the city's name and its state's. */
async function checked(tx: Tx, actor: Actor, x: MandateInput, was?: { cityId: string; lenderId: string; assigneeId: string | null; entityId: string | null; locationId: string | null }, once = remembered()) {
  if (typeof x.kind !== "string" || !Object.hasOwn(MANDATE_KINDS, x.kind)) throw new Refused("Choose Field officer or Calling agent.");
  if (typeof x.priority !== "string" || !Object.hasOwn(PRIORITIES, x.priority)) throw new Refused("Choose a priority.");
  if (!Number.isInteger(x.places) || x.places < 1 || x.places > 1000) throw new Refused("Enter how many people are needed, from 1 to 1,000.");
  if (!isDay(x.openOn) || !isDay(x.targetOn)) throw new Refused("Enter the open date and the target date as real dates.");
  if (x.openOn > actor.today) throw new Refused("The open date can't be in the future.");
  if (x.targetOn < x.openOn) throw new Refused("The target date can't be before the open date.");
  const on = (is: boolean) => (is ? {} : { retiredOn: null });
  const city = isId(x.cityId) && (await once(`city ${x.cityId}`, () => tx.fieldItem.findFirst({ where: { id: x.cityId, kind: "CITY", ...on(x.cityId === was?.cityId) }, select: { name: true, parent: { select: { name: true } } } })));
  if (!city) throw new Refused("Choose a city from the list.");
  if (!isId(x.lenderId) || !(await once(`lender ${x.lenderId}`, () => tx.fieldItem.count({ where: { id: x.lenderId, kind: "LENDER", ...on(x.lenderId === was?.lenderId) } })))) throw new Refused("Choose a lender from the list.");
  if (!isId(x.entityId) || !(await once(`entity ${x.entityId}`, () => tx.orgItem.count({ where: { id: x.entityId, kind: "LEGAL_ENTITY", ...on(x.entityId === was?.entityId) } })))) throw new Refused("Choose a legal entity from the list.");
  if (!isId(x.locationId) || !(await once(`location ${x.locationId}`, () => tx.orgItem.count({ where: { id: x.locationId, kind: "LOCATION", ...on(x.locationId === was?.locationId) } })))) throw new Refused("Choose a location from the list.");
  if (x.assigneeId !== (was?.assigneeId ?? null)) await once(`assignee ${x.assigneeId}`, () => mayBeGiven(tx, x.assigneeId));
  return { city: city.name, state: city.parent!.name };
}
async function mayBeGiven(tx: Tx, id: string | null) {
  if (id !== null && !(isId(id) && (await tx.user.count({ where: { id, ...CAN_BE_GIVEN } })))) throw new Refused("Choose a recruiter, or someone in HR, who can sign in.");
}
const about = (kind: MandateKind, at: { city: string; state: string }) => `${MANDATE_KINDS[kind]} in ${at.city}, ${at.state}.`;

export const createMandate = (actor: Actor, x: MandateInput): Promise<string> => peopleWrite(async (tx) => (await createMandatesIn(tx, actor, [x]))[0]);
/** Inside peopleWrite, whose lock gives each its own number. */
export async function createMandatesIn(tx: Tx, actor: Actor, all: MandateInput[], importId: string | null = null): Promise<string[]> {
  let number = (await tx.mandate.aggregate({ _max: { number: true } }))._max.number ?? 0;
  const now = new Date(), once = remembered(), rows = [];
  for (const x of all) {
    const at = await checked(tx, actor, x, undefined, once), roleId = await once(`role ${x.kind}`, () => roleOf(x.kind, tx));
    if (!roleId) throw new Refused(`The job role for ${MANDATE_KINDS[x.kind].toLowerCase()}s is gone. Open Setup under Mandates, which makes it again.`);
    rows.push({ x, at, roleId, number: ++number, id: randomUUID(), openingId: randomUUID(), driveId: randomUUID() });
  }
  // A thousand rows a table at a time, since everyone else who saves about people waits for this.
  await tx.drive.createMany({ data: rows.map(({ x, at, ...r }) => ({ id: r.driveId, title: titled(x.kind, at.city, r.number), roleId: r.roleId, createdById: actor.id })) });
  await tx.opening.createMany({ data: rows.map(({ x, at, ...r }) => ({ id: r.openingId, driveId: r.driveId, description: about(x.kind, at), entityId: x.entityId, locationId: x.locationId, places: x.places, state: "OPEN" as const, openedAt: now, activeAt: now, createdById: actor.id })) });
  for (const kind of new Set(rows.map((r) => r.x.kind))) {
    const of = rows.filter((r) => r.x.kind === kind);
    if (!(await copyPlan(tx, of.map((r) => r.driveId), of[0].roleId))) throw new Refused(`${MANDATE_KINDS[kind]} has no hiring plan. Add its rounds under Job roles first.`);
  }
  await tx.mandate.createMany({ data: rows.map(({ x, ...r }) => ({ id: r.id, number: r.number, openingId: r.openingId, kind: x.kind, cityId: x.cityId, lenderId: x.lenderId, assigneeId: x.assigneeId, openOn: new Date(x.openOn), targetOn: new Date(x.targetOn), priority: x.priority, verification: x.verification === true, importId })) });
  await tx.auditLog.createMany({ data: rows.map((r) => ({ actorId: actor.id, action: "mandate.create", entity: "mandate", entityId: r.id, meta: { number: r.number, assigneeId: r.x.assigneeId } })) });
  return rows.map((r) => r.id);
}

/** The mandate, with its opening held until the write is saved. */
export async function holdMandateRow(tx: Tx, id: string) {
  const m = isId(id) ? await tx.mandate.findUnique({ where: { id } }) : null;
  if (!m) throw new Refused("Mandate not found. Reload the page.");
  const opening = await holdOpening(tx, m.openingId);
  if (opening.state === "CLOSED") throw new Refused(over(allFilled(opening)));
  return { ...(await tx.mandate.findUniqueOrThrow({ where: { id } })), opening };
}

export const changeMandate = (actor: Actor, id: string, x: MandateInput): Promise<void> => peopleWrite(async (tx) => {
  const m = await holdMandateRow(tx, id);
  if (x.kind !== m.kind) throw new Refused("The kind can't change: it decides the rounds. Cancel this one and make another.");
  const at = await checked(tx, actor, x, { ...m, entityId: m.opening.entityId, locationId: m.opening.locationId });
  await tx.drive.update({ where: { id: m.opening.driveId }, data: { title: titled(x.kind, at.city, m.number) }, select: { id: true } });
  await tx.opening.update({ where: { id: m.openingId }, data: { description: about(x.kind, at), entityId: x.entityId, locationId: x.locationId, places: x.places, activeAt: new Date() }, select: { id: true } });
  await tx.mandate.update({ where: { id }, data: { cityId: x.cityId, lenderId: x.lenderId, assigneeId: x.assigneeId, openOn: new Date(x.openOn), targetOn: new Date(x.targetOn), priority: x.priority, verification: x.verification } });
  await log(tx, actor, "update", id, { ...x });
});

/** Everything in them goes to the new assignee at once: whose they are is asked at every click. */
export const assignMandates = (actor: Actor, ids: string[], assigneeId: string | null): Promise<number> => peopleWrite(async (tx) => {
  if (!ids.length || !ids.every(isId)) throw new Refused("Choose at least one mandate.");
  await mayBeGiven(tx, assigneeId);
  const found = await tx.mandate.findMany({ where: { id: { in: ids }, opening: { state: { not: "CLOSED" } } }, select: { id: true, assigneeId: true } });
  const moved = found.filter((m) => m.assigneeId !== assigneeId);
  await tx.mandate.updateMany({ where: { id: { in: moved.map((m) => m.id) } }, data: { assigneeId } });
  await tx.auditLog.createMany({ data: moved.map((m) => ({ actorId: actor.id, action: "mandate.assign", entity: "mandate", entityId: m.id, meta: { from: m.assigneeId, to: assigneeId } })) });
  return moved.length;
});

const openingOf = async (id: string) => {
  const m = isId(id) ? await prisma.mandate.findUnique({ where: { id }, select: { ...OF_MANDATE.select, openingId: true, opening: { select: { state: true, places: true } } } }) : null;
  if (!m) throw new Refused("Mandate not found. Reload the page.");
  const filled = m._count.visits >= m.opening.places;
  if (m.opening.state === "CLOSED") throw new Refused(over(filled));
  return { openingId: m.openingId, filled };
};
export const holdMandate = async (actor: Actor, id: string, on: boolean): Promise<void> => setOpeningState(actor, (await openingOf(id)).openingId, on ? "PAUSED" : "OPEN");

/** For good, unless HR opens its job again. Nobody in it is left without an answer: they are turned down only once whoever cancels says so (BR-4). A filled one is closed the same way, and needs no reason. */
export async function cancelMandate(actor: Actor, id: string, why: string, andTurnDown: boolean): Promise<void> {
  const { openingId, filled } = await openingOf(id), reason = why.trim();
  if ((!reason && !filled) || reason.length > 500) throw new Refused("Say why it is cancelled, in up to 500 characters.");
  const waiting = (await undecided(openingId)).map((a) => a.id);
  if (waiting.length && !andTurnDown) throw new Refused(`${waiting.length} ${waiting.length === 1 ? "person is" : "people are"} still in it. Confirm that they are turned down too.`);
  // Before anybody is turned down: an offer HR wrote is ended on its own page, never on the way.
  const offers = await prisma.offer.findMany({ where: { drive: { opening: { id: openingId } }, candidate: { applications: { some: { id: { in: waiting } } } }, state: { in: ["DRAFT", "WAITING"] }, NOT: UNTOUCHED }, select: { candidate: { select: { name: true } } } });
  if (offers.length) throw new Refused(`An offer is being prepared for ${offers.map((o) => o.candidate.name).join(", ")}. Withdraw it first.`);
  if (waiting.length) await turnDown(actor, openingId, waiting, "OTHER", filled ? "Every place was filled" : "The mandate was cancelled");
  if (!filled) await prisma.mandate.update({ where: { id }, data: { cancelWhy: reason }, select: { id: true } });
  await setOpeningState(actor, openingId, "CLOSED");
}

/* Reading */

export type MandateFilter = { q: string; status: MandateStatus | "all"; lender: string; state: string; assignee: string; kind: MandateKind | ""; /** Open, and past its target date. */ late: boolean; page: number };
/** From a page's address, whatever was typed there. */
export function mandateFilter(s: Record<string, unknown>): MandateFilter {
  const id = (k: string) => (isId(s[k]) ? s[k] : ""), page = Number(s.page);
  return {
    q: typeof s.q === "string" ? s.q.trim().slice(0, 80) : "", status: s.status === "all" ? "all" : Object.hasOwn(MANDATE_STATUS, String(s.status)) ? (s.status as MandateStatus) : s.status === undefined ? "OPEN" : "all",
    lender: id("lender"), state: id("state"), assignee: id("assignee"), kind: Object.hasOwn(MANDATE_KINDS, String(s.kind)) ? (s.kind as MandateKind) : "", late: s.late === "1", page: Number.isInteger(page) && page > 0 && page < 10_000 ? page : 1,
  };
}

export type MandateRow = {
  id: string; openingId: string; driveId: string; number: number; code: string; kind: MandateKind; city: string; state: string; lender: string; places: number; filled: number; /** Places opened again, by HR. */ replaced: number; closed: boolean; assigneeId: string | null; assignee: string | null;
  openOn: Day; targetOn: Day; priority: Priority; status: MandateStatus; daysOpen: number; /** Below 0: past it. */ toTarget: number; stages: Record<Stage, number>;
};
/** Nobody can sign in as them any more, or it was never given: the reverse of CAN_BE_GIVEN. */
export const NOT_GIVEN = Prisma.sql`(u."id" IS NULL OR NOT u."active" OR NOT (u."role" IN ('RECRUITER', 'HR', 'SUPER_ADMIN') OR (u."role" = 'STAFF' AND EXISTS (
  SELECT 1 FROM "StaffAccess" sa JOIN "StaffRole" sr ON sr."id" = sa."roleId" WHERE sa."userId" = u."id" AND sr."levels"->>'FIELD' = 'MANAGE'))))`;
export const FROM = Prisma.sql`"Mandate" m JOIN "Opening" p ON p."id" = m."openingId" JOIN "FieldItem" c ON c."id" = m."cityId" JOIN "FieldItem" s ON s."id" = c."parentId" JOIN "FieldItem" l ON l."id" = m."lenderId" LEFT JOIN "User" u ON u."id" = m."assigneeId"`;

async function rowsOf(where: Prisma.Sql, today: Day, tail = Prisma.empty): Promise<MandateRow[]> {
  const rows = await prisma.$queryRaw<(Omit<MandateRow, "code" | "daysOpen" | "toTarget" | "stages">)[]>`
    SELECT m."id", m."openingId", p."driveId", m."number", m."kind", c."name" AS city, s."name" AS state, l."name" AS lender, p."places", m."assigneeId", u."name" AS assignee, m."openOn"::text AS "openOn", m."targetOn"::text AS "targetOn", m."priority", ${VISITED} AS filled,
      (SELECT count(*)::int FROM "Replacement" b WHERE b."mandateId" = m."id") AS replaced, p."state" = 'CLOSED' AS closed, ${STATUS} AS status
    FROM ${FROM} WHERE ${where} ORDER BY p."state" = 'CLOSED', ${FILLED}, CASE m."priority" WHEN 'HIGH' THEN 0 WHEN 'NORMAL' THEN 1 ELSE 2 END, m."targetOn", m."number" ${tail}`;
  const counts = rows.length ? await prisma.$queryRaw<{ id: string; stage: Stage; n: number }[]>`
    SELECT s."mandateId" AS id, s.stage, count(*)::int AS n FROM (${staged(await companyZone(), Prisma.sql`m."id" = ANY(${rows.map((r) => r.id)})`, today)}) s GROUP BY 1, 2` : [];
  return rows.map((r) => {
    const stages = Object.fromEntries(STAGES.map((stage) => [stage, counts.find((c) => c.id === r.id && c.stage === stage)?.n ?? 0])) as Record<Stage, number>;
    return { ...r, code: codeOf(r.number), stages, daysOpen: Math.max(0, daysBetween(r.openOn, today)), toTarget: daysBetween(today, r.targetOn) };
  });
}

/** The reader's mandates, the urgent ones first. Null: they have nothing to do with field hiring. */
export async function listMandates(u: Reader, f: MandateFilter, today: Day): Promise<{ rows: MandateRow[]; total: number } | null> {
  const r = await reachOf(u);
  if (!r) return null;
  const number = /^(?:m-?)?0*(\d{1,9})$/i.exec(f.q)?.[1], has = `%${f.q.replace(/[\\%_]/g, "\\$&")}%`;
  const where = Prisma.join([
    within(r),
    ...(f.q ? [number ? Prisma.sql`m."number" = ${Number(number)}` : Prisma.sql`(c."name" ILIKE ${has} OR l."name" ILIKE ${has} OR s."name" ILIKE ${has})`] : []),
    ...(f.status === "all" ? [] : [Prisma.sql`${STATUS} = ${f.status}`]),
    ...(f.lender ? [Prisma.sql`m."lenderId" = ${f.lender}`] : []), ...(f.state ? [Prisma.sql`s."id" = ${f.state}`] : []), ...(f.kind ? [Prisma.sql`m."kind" = ${f.kind}`] : []),
    ...(f.assignee === "none" ? [NOT_GIVEN, Prisma.sql`p."state" <> 'CLOSED'`] : f.assignee ? [Prisma.sql`m."assigneeId" = ${f.assignee}`] : []),
    ...(f.late ? [Prisma.sql`${STATUS} = 'OPEN' AND m."targetOn" < ${today}::date`] : []),
  ], " AND ");
  const [rows, [{ n }]] = await Promise.all([
    rowsOf(where, today, Prisma.sql`LIMIT ${PAGE} OFFSET ${(f.page - 1) * PAGE}`),
    prisma.$queryRaw<[{ n: number }]>`SELECT count(*)::int AS n FROM ${FROM} WHERE ${where}`,
  ]);
  return { rows, total: n };
}

/** One of the reader's mandates; null for any other, as if it weren't there. */
export async function mandateFor(u: Reader, id: string, today: Day) {
  const r = isId(id) ? await reachOf(u) : null;
  const [row] = r ? await rowsOf(Prisma.sql`${within(r)} AND m."id" = ${id}`, today) : [];
  if (!row) return null;
  const m = await prisma.mandate.findUniqueOrThrow({ where: { id }, select: { cityId: true, lenderId: true, verification: true, cancelWhy: true, holds: true, opening: { select: { entityId: true, locationId: true } } } });
  return { ...row, ...m, holds: m.holds as { from: Day; to: Day | null }[] };
}
export type OneMandate = NonNullable<Awaited<ReturnType<typeof mandateFor>>>;