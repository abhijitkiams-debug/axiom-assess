/**
 * Items and what happens to them (run-the-day FR-B3 to FR-B7, FR-B10). An item is where its last entry says; nothing else is kept. The desk that
 * looks after its kind moves it, and who has it answers for it. To anyone else it isn't there. A desk sees of a person only their name, number,
 * job, place, work email and, once it is confirmed, their last day (AC-B4).
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { companyZone, PAGE, type Person, type Viewer } from "../people/access";
import { peopleWrite, Refused, Stale, type Tx } from "../people/changes";
import { addDays, isDay, NUMBER_RULE, toDay, type Day } from "../people/fields";
import { writeBook, type Sheet } from "../sheets";
import { placeDays } from "../time/place";
import { once } from "../time/setup";
import { deskFor, desksOf, maySetUp, type Detail } from "./desks";
import { holdings, next, STATES, STEPS, type AssetState, type Holding, type Now, type Step } from "./line";

export const CONDITIONS = { GOOD: "Good", DAMAGED: "Damaged", BROKEN: "Not working" } as const;
export type Condition = keyof typeof CONDITIONS;
/** Working days someone has to answer before it shows to the desk (FR-B5). */
export const PATIENCE = 3;

const gone = () => new Refused("That item was not found. Reload the page.");
const log = (tx: Tx | typeof prisma, v: Viewer, what: string, assetId: string | null, meta: Prisma.InputJsonObject) =>
  tx.auditLog.create({ data: { actorId: v.userId, action: `asset.${what}`, entity: "asset", entityId: assetId, meta } });

/* ------------------------------ The item itself ------------------------------ */

export type ItemInput = { tag: string; details: Record<string, string>; locationId: string | null };

/** A tag, details and place that can be saved. Also what the importer goes by. */
export const tagProblem = (tag: string) => (!tag ? "Enter the item’s tag." : tag.length > 40 || !NUMBER_RULE.test(tag) ? "A tag may use letters, digits, spaces and . _ / - and up to 40 characters." : null);
export function detailsFrom(asked: Detail[], said: Record<string, string>): Record<string, string> {
  const values = asked.flatMap((d) => { const s = (said[d.id] ?? "").trim(); return s ? [[d.id, s] as const] : []; });
  if (values.some(([, s]) => s.length > 200)) throw new Refused("Use up to 200 characters for a detail.");
  return Object.fromEntries(values);
}
async function itemData(tx: Tx, asked: Detail[], x: ItemInput, wasAt: string | null) {
  const tag = x.tag.trim(), problem = tagProblem(tag);
  if (problem) throw new Refused(problem);
  if (x.locationId && x.locationId !== wasAt && !(await tx.orgItem.count({ where: { id: x.locationId, kind: "LOCATION", retiredOn: null } }))) throw new Refused("Choose a location from the list.");
  return { tag, details: detailsFrom(asked, x.details), locationId: x.locationId };
}
const TWICE = "There is already an item with this tag.";
const past = (v: Viewer, on: Day) => { if (!isDay(on) || on > v.today) throw new Refused("Enter a real date, today or earlier."); };

/** `on`: the day it came into stock. Whatever happened to it before that can't be entered later. */
export async function addItem(v: Viewer, x: ItemInput & { kindId: string; on: Day }): Promise<string> {
  const kind = isId(x.kindId) ? await prisma.assetKind.findUnique({ where: { id: x.kindId }, select: { id: true, deskId: true, details: true } }) : null;
  if (!kind || !(await deskFor(v, kind.deskId))?.items) throw gone();
  past(v, x.on);
  return once(TWICE, peopleWrite(async (tx) => {
    const data = await itemData(tx, kind.details as Detail[], x, null);
    const { id } = await tx.asset.create({ data: { ...data, kindId: kind.id, entries: { create: { seq: 1, step: "ADDED", state: "STOCK", on: new Date(x.on), createdById: v.userId } } }, select: { id: true } });
    await log(tx, v, "added", id, { tag: data.tag });
    return id;
  }));
}
export async function editItem(v: Viewer, id: string, x: ItemInput): Promise<void> {
  const was = await atDesk(v, id);
  await once(TWICE, peopleWrite(async (tx) => {
    const data = await itemData(tx, was.kind.details as Detail[], x, was.locationId);
    await tx.asset.update({ where: { id }, data, select: { id: true } });
    await log(tx, v, "edit", id, { from: { tag: was.tag, details: was.details, locationId: was.locationId }, to: data });
  }));
}
async function atDesk(v: Viewer, id: string) {
  const a = isId(id) ? await prisma.asset.findUnique({ where: { id }, include: { kind: true } }) : null;
  if (!a || !(await deskFor(v, a.kind.deskId))?.items) throw gone();
  return a;
}

/* ------------------------------ What happens to it ------------------------------ */

export type StepInput = { on: Day; holderId?: string; condition?: string; note?: string };
/** Whoever has it answers for it; the desk does the rest. Either may say it is lost. */
const HOLDER: Step[] = ["CONFIRMED", "NOT_RECEIVED", "DAMAGED", "LOST"];
const DESK: Step[] = ["GIVEN", "KEPT", "RETURNED", "LOST", "FOUND", "REPAIR", "REPAIRED", "RETIRED"];

/** `seq`: the last entry the page showed. When there is a newer one the step is refused, so two people can't both give it out (AC-B1). */
export async function record(v: Viewer, assetId: string, seq: number, step: Step, x: StepInput): Promise<void> {
  const a = isId(assetId) ? await prisma.asset.findUnique({ where: { id: assetId }, select: { tag: true, kind: { select: { deskId: true } } } }) : null;
  if (!a) throw gone();
  const desk = DESK.includes(step) && !!(await deskFor(v, a.kind.deskId))?.items;
  past(v, x.on);
  const note = x.note?.trim() || null, condition = step === "RETURNED" ? x.condition ?? "" : null;
  if (note && note.length > 500) throw new Refused("Use up to 500 characters for the note.");
  await peopleWrite(async (tx) => {
    const last = await tx.assetEntry.findFirstOrThrow({ where: { assetId }, orderBy: { seq: "desc" } });
    const theirs = HOLDER.includes(step) && last.holderId !== null && last.holderId === v.employeeId;
    if (!desk && !theirs) throw gone();
    if (last.seq !== seq) throw new Stale("This item has just changed, or someone else has it now. Reload the page.");
    // A leaver on the desk can't sign off their own laptop. Anyone may say that theirs is lost.
    if (step !== "LOST" && !HOLDER.includes(step) && last.holderId !== null && isSelf(v, last.holderId)) throw new Refused("You have this item yourself. Someone else on the desk, or HR, does this.");
    // Who says they never got it, or lost it, has said so: the desk settles it from there.
    if (!desk && last.state !== "WITH") throw new Refused("You have said so already. The desk settles it.");
    const to = next({ state: last.state as AssetState, holderId: last.holderId, step: last.step as Step, on: toDay(last.on) }, step, x);
    if ("why" in to) throw new Refused(to.why);
    if (condition !== null && !Object.hasOwn(CONDITIONS, condition)) throw new Refused("Choose the condition it came back in.");
    if (step === "DAMAGED" && !note) throw new Refused("Say what is wrong with it.");
    if (step === "LOST" && !note) throw new Refused("Say what happened.");
    if (step === "GIVEN") await mayHave(tx, v, x.holderId!, x.on);
    await tx.assetEntry.create({ data: { assetId, seq: seq + 1, step, ...to, on: new Date(x.on), condition, note, createdById: v.userId }, select: { id: true } });
    await log(tx, v, step.toLowerCase(), assetId, { tag: a.tag, employeeId: to.holderId ?? last.holderId, on: x.on });
  });
}

export const isSelf = (v: Viewer, employeeId: string) => employeeId === v.employeeId || v.selves.includes(employeeId);

/** Someone who works here, today and on that day, and never the one who gives it (BR-1). */
async function mayHave(tx: Tx, v: Viewer, employeeId: string, on: Day) {
  if (isSelf(v, employeeId)) throw new Refused("You can’t give an item to yourself. Ask someone else on the desk, or HR.");
  for (const day of new Set([v.today, on])) {
    const [p] = await tx.$queryRaw<Pick<Person, "status">[]>`SELECT "status" FROM employees_as_of(${day}::date) WHERE "id" = ${employeeId}`;
    if (!p) throw new Refused("Choose who gets it from the list.");
    if (p.status !== "active" && p.status !== "notice") throw new Refused(day === v.today ? "They don't work here today, so they can’t be given an item." : "They didn't work here on that day.");
  }
}

/* ------------------------------ Who has what ------------------------------ */

/** `since`: the day they got it. `confirm`: they haven't said yet that they have it. A lost item, or one that never came, is theirs until the desk settles it. */
export type Held = { id: string; tag: string; kind: string; deskId: string; desk: string; lettersWait: boolean; state: AssetState; step: Step; seq: number; since: Day; confirm: boolean };

/** What these people have today. Who may ask is for the caller to check. */
export async function heldBy(employeeIds: string[], db: Tx | typeof prisma = prisma): Promise<Map<string, Held[]>> {
  if (!employeeIds.length) return new Map();
  const rows = await db.$queryRaw<(Held & { holderId: string })[]>`
    SELECT a."id", a."tag", k."name" AS kind, d."id" AS "deskId", d."name" AS desk, d."lettersWait", e."state", e."step", e."seq", e."holderId", e."step" = 'GIVEN' AS confirm,
      (SELECT max(x."on")::text FROM "AssetEntry" x WHERE x."assetId" = a."id" AND x."step" = 'GIVEN' AND x."seq" <= e."seq") AS since
    FROM "Asset" a JOIN "AssetKind" k ON k."id" = a."kindId" JOIN "Desk" d ON d."id" = k."deskId"
      JOIN LATERAL (SELECT x.* FROM "AssetEntry" x WHERE x."assetId" = a."id" ORDER BY x."seq" DESC LIMIT 1) e ON true
    WHERE a."id" IN (SELECT "assetId" FROM "AssetEntry" WHERE "holderId" = ANY(${employeeIds})) AND e."holderId" = ANY(${employeeIds})
    ORDER BY d."name", k."name", a."tag"`;
  return Map.groupBy(rows, (r) => r.holderId);
}

/** What is left to give back when someone leaves, a line for each desk (FR-B8). Read from the items each time, so one given today is there too. */
export type ExitLine = { deskId: string; name: string; lettersWait: boolean; left: Held[] };
/** `since`: the day the exit began. A desk that has everything back since then keeps its line, with nothing left. `back`: when they joined again; things of that job are not on it. */
export async function exitLines(employeeId: string, since: Day, back: Day | null, db: Tx | typeof prisma = prisma): Promise<ExitLine[]> {
  const [held, had] = await Promise.all([heldBy([employeeId], db), hadBy([employeeId], db)]);
  const left = (held.get(employeeId) ?? []).filter((h) => !back || h.since < back), lines = new Map<string, { desk: string; lettersWait: boolean; left: Held[] }>();
  for (const h of had) if ((!back || h.from < back) && (h.until ?? since) >= since) lines.set(h.deskId, { desk: h.desk, lettersWait: h.lettersWait, left: left.filter((x) => x.deskId === h.deskId) });
  for (const h of left) if (!lines.has(h.deskId)) lines.set(h.deskId, { desk: h.desk, lettersWait: h.lettersWait, left: left.filter((x) => x.deskId === h.deskId) });
  return [...lines].map(([deskId, l]) => ({ deskId, lettersWait: l.lettersWait, left: l.left, name: `Return ${l.left.length ? `${l.left.length} ${l.left.length === 1 ? "item" : "items"}` : "items"} to ${l.desk}` })).sort((a, b) => a.name.localeCompare(b.name));
}

export type Had = Holding & { id: string; tag: string; kind: string; deskId: string; desk: string; lettersWait: boolean };
/** Everything these people have or ever had, latest first. */
export async function hadBy(employeeIds: string[], db: Tx | typeof prisma = prisma): Promise<Had[]> {
  const items = await db.asset.findMany({ where: { entries: { some: { holderId: { in: employeeIds } } } }, select: LINE });
  const who = new Set(employeeIds);
  return lines(items).filter((h) => who.has(h.holderId)).sort((a, b) => b.from.localeCompare(a.from) || a.tag.localeCompare(b.tag));
}
const LINE = { id: true, tag: true, kind: { select: { name: true, desk: { select: { id: true, name: true, lettersWait: true } } } }, entries: { orderBy: { seq: "asc" }, select: { step: true, state: true, holderId: true, on: true, condition: true } } } satisfies Prisma.AssetSelect;
const lines = (items: Prisma.AssetGetPayload<{ select: typeof LINE }>[]): Had[] => items.flatMap((a) =>
  holdings(a.entries.map((e) => ({ ...(e as unknown as Now), on: toDay(e.on), condition: e.condition }))).map((h) => ({ ...h, id: a.id, tag: a.tag, kind: a.kind.name, deskId: a.kind.desk.id, desk: a.kind.desk.name, lettersWait: a.kind.desk.lettersWait })));

/* ------------------------------ For the desk ------------------------------ */

export type Holder = { id: string; number: string; name: string; job: string | null; location: string | null; email: string | null; lastDay: Day | null };
export const SHOWS = { all: "All", attention: "Needs you", leaving: "With people leaving", ...STATES } as const;
export type Show = keyof typeof SHOWS;
export type ItemQuery = { q: string; show: Show; page: number; deskId?: string; kindId?: string };
export type ItemRow = { id: string; tag: string; kind: string; desk: string; location: string | null; state: AssetState; step: Step; on: Day; late: boolean; holderId: string | null; holder: Holder | null };
type Raw = Omit<ItemRow, "holder"> & Record<"number" | "name" | "job" | "place" | "email" | "lastDay", string | null>;
const rowOf = ({ number, name, job, place, email, lastDay, ...r }: Raw): ItemRow => ({ ...r, holder: r.holderId === null ? null : { id: r.holderId, number: number!, name: name!, job, location: place, email, lastDay } });

/** The desks whose items the viewer works with, each with the day before which an unanswered item has waited long enough. */
async function mine(v: Viewer, deskId?: string) {
  const desks = (maySetUp(v) ? await prisma.desk.findMany({ select: { id: true, locationId: true } }) : await desksOf(v)).filter((d) => !deskId || d.id === deskId);
  const limit = new Map(await Promise.all([...new Set(desks.map((d) => d.locationId))].map(async (at) =>
    [at, (await placeDays(at, addDays(v.today, -60), addDays(v.today, -1))).filter((d) => d.work > 0).at(-PATIENCE)?.day ?? addDays(v.today, -60)] as const)));
  return desks.map((d) => ({ id: d.id, before: limit.get(d.locationId)! }));
}
async function source(v: Viewer, desks: { id: string; before: Day }[]) {
  const zone = await companyZone();
  return Prisma.sql`(SELECT a."id", a."tag", a."kindId", a."details"::text AS details, k."name" AS kind, d."name" AS desk, l."name" AS location, e."state", e."step", e."on"::text AS "on", e."holderId",
      e."step" = 'GIVEN' AND (e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${zone})::date < c.before AS late,
      t."number", t."name", g."name" AS job, h."name" AS place, t."workEmail" AS email,
      CASE WHEN t."lastDay" < ${v.today}::date OR NOT EXISTS (SELECT 1 FROM "Exit" x JOIN "EmploymentPeriod" p ON p."id" = x."periodId" WHERE p."employeeId" = t."id" AND x."state" = 'ASKED') THEN t."lastDay"::text END AS "lastDay"
    FROM "Asset" a JOIN "AssetKind" k ON k."id" = a."kindId" JOIN "Desk" d ON d."id" = k."deskId" JOIN (VALUES ${Prisma.join(desks.map((x) => Prisma.sql`(${x.id}, ${x.before}::date)`))}) c(id, before) ON c.id = d."id"
      JOIN LATERAL (SELECT x.* FROM "AssetEntry" x WHERE x."assetId" = a."id" ORDER BY x."seq" DESC LIMIT 1) e ON true
      LEFT JOIN "OrgItem" l ON l."id" = a."locationId" LEFT JOIN employees_as_of(${v.today}::date) t ON t."id" = e."holderId"
      LEFT JOIN "OrgItem" g ON g."id" = t."designationId" LEFT JOIN "OrgItem" h ON h."id" = t."locationId") i`;
}
const ATTENTION = Prisma.sql`(i."state" IN ('NOT_RECEIVED', 'LOST') OR i."step" = 'DAMAGED' OR i.late)`;
const LEAVING = Prisma.sql`(i."lastDay" IS NOT NULL)`;

export async function listItems(v: Viewer, x: ItemQuery): Promise<{ rows: ItemRow[]; total: number; counts: Record<Show, number> }> {
  const counts = Object.fromEntries(Object.keys(SHOWS).map((k) => [k, 0])) as Record<Show, number>, desks = await mine(v, x.deskId);
  if (!desks.length) return { rows: [], total: 0, counts };
  const like = `%${x.q.trim().replace(/[\\%_]/g, "\\$&")}%`, from = await source(v, desks);
  const where = Prisma.sql`(i."tag" ILIKE ${like} OR i."name" ILIKE ${like} OR i."number" ILIKE ${like} OR EXISTS (SELECT 1 FROM jsonb_each_text(i.details::jsonb) j WHERE j.value ILIKE ${like})) AND ${x.kindId ? Prisma.sql`i."kindId" = ${x.kindId}` : Prisma.sql`true`}`;
  const show = x.show === "all" ? Prisma.sql`true` : x.show === "attention" ? ATTENTION : x.show === "leaving" ? LEAVING : Prisma.sql`i."state" = ${x.show}`;
  const [rows, [sums]] = await Promise.all([
    prisma.$queryRaw<Raw[]>`SELECT i."id", i."tag", i.kind, i.desk, i.location, i."state", i."step", i."on", COALESCE(i.late, false) AS late, i."holderId", i."number", i."name", i.job, i.place, i.email, i."lastDay"
      FROM ${from} WHERE ${where} AND ${show} ORDER BY ${x.show === "leaving" ? Prisma.sql`i."lastDay", i."name",` : Prisma.empty} i."tag" LIMIT ${PAGE} OFFSET ${(x.page - 1) * PAGE}`,
    prisma.$queryRaw<Record<Show, number>[]>`SELECT count(*)::int AS "all", count(*) FILTER (WHERE ${ATTENTION})::int AS attention, count(*) FILTER (WHERE ${LEAVING})::int AS leaving,
      ${Prisma.join((Object.keys(STATES) as AssetState[]).map((s) => Prisma.sql`count(*) FILTER (WHERE i."state" = ${s})::int AS ${Prisma.raw(`"${s}"`)}`))} FROM ${from} WHERE ${where}`,
  ]);
  return { rows: rows.map(rowOf), total: sums[x.show], counts: sums };
}

/** For the dashboard: items handed out that nobody has confirmed yet, of the desks the viewer works with. */
export async function unconfirmed(v: Viewer): Promise<{ id: string; tag: string; kind: string; holderId: string; on: Day; late: boolean }[]> {
  const desks = await mine(v);
  return desks.length ? prisma.$queryRaw`SELECT i."id", i."tag", i.kind, i."holderId", i."on", i.late FROM ${await source(v, desks)} WHERE i."step" = 'GIVEN'` : [];
}

/** What of the viewer's own desks waits for them: to settle, or to get back from someone who leaves. */
export async function deskWaits(v: Viewer): Promise<ItemRow[]> {
  const desks = v.employed && (await desksOf(v)).length ? await mine({ ...v, scope: null }) : [];
  return desks.length ? (await prisma.$queryRaw<Raw[]>`SELECT i."id", i."tag", i.kind, i.desk, i.location, i."state", i."step", i."on", COALESCE(i.late, false) AS late, i."holderId", i."number", i."name", i.job, i.place, i.email, i."lastDay"
    FROM ${await source(v, desks)} WHERE ${ATTENTION} OR ${LEAVING}`).map(rowOf) : [];
}

/** One item with its whole line, for the desk. Null when it isn't theirs. */
export async function itemFor(v: Viewer, id: string) {
  const a = isId(id) ? await prisma.asset.findUnique({ where: { id }, include: { kind: { select: { deskId: true, details: true } }, entries: { orderBy: { seq: "asc" }, include: { holder: { select: { name: true, number: true } } } } } }) : null;
  if (!a || !(await deskFor(v, a.kind.deskId))?.items) return null;
  const [[raw], users] = await Promise.all([
    prisma.$queryRaw<Raw[]>`SELECT i.* FROM ${await source(v, await mine(v, a.kind.deskId))} WHERE i."id" = ${id}`,
    prisma.user.findMany({ where: { id: { in: a.entries.map((e) => e.createdById) } }, select: { id: true, name: true } }),
  ]);
  const said = a.details as Record<string, string>, by = new Map(users.map((u) => [u.id, u.name]));
  return {
    ...rowOf(raw), deskId: a.kind.deskId, locationId: a.locationId, seq: a.entries.at(-1)!.seq, details: (a.kind.details as Detail[]).map((d) => ({ ...d, value: said[d.id] ?? "" })),
    line: a.entries.map((e) => ({ seq: e.seq, step: e.step as Step, on: toDay(e.on), holder: e.holder && `${e.holder.name} (${e.holder.number})`, condition: e.condition as Condition | null, note: e.note, by: by.get(e.createdById) ?? null })),
  };
}
export type Item = NonNullable<Awaited<ReturnType<typeof itemFor>>>;

/** Every item of the viewer's desks, or of one, and who had it when (FR-B10). Logged before it is handed over. */
export async function assetsBook(v: Viewer, deskId?: string): Promise<Buffer> {
  const desks = await mine(v, deskId);
  if (!desks.length) throw gone();
  const sheets = await assetSheets(v, desks);
  await log(prisma, v, "export", null, { items: sheets[0].rows.length, desks: desks.map((d) => d.id) });
  return writeBook(sheets);
}
/** The same for all desks, for the download of everyone (people/export.ts). */
export const allAssetSheets = async (v: Viewer): Promise<Sheet[]> => { const desks = await mine(v); return desks.length ? assetSheets(v, desks) : []; };
async function assetSheets(v: Viewer, desks: { id: string; before: Day }[]): Promise<Sheet[]> {
  const from = await source(v, desks), ids = desks.map((d) => d.id);
  const [rows, items, kinds] = await Promise.all([
    prisma.$queryRaw<(Raw & { kindId: string; details: string })[]>`SELECT i.* FROM ${from} ORDER BY i.desk, i.kind, i."tag"`,
    prisma.asset.findMany({ where: { kind: { deskId: { in: ids } }, entries: { some: { step: "GIVEN" } } }, orderBy: { tag: "asc" }, select: LINE }),
    prisma.assetKind.findMany({ where: { deskId: { in: ids } }, select: { id: true, details: true } }),
  ]);
  const had = lines(items), since = new Map(had.map((h) => [h.id, h.from])), asked = new Map(kinds.map((k) => [k.id, k.details as Detail[]]));
  const people = new Map((await prisma.employee.findMany({ where: { id: { in: [...new Set(had.map((h) => h.holderId))] } }, select: { id: true, number: true, name: true } })).map((p) => [p.id, p]));
  const details = (r: { kindId: string; details: string }) => { const said = JSON.parse(r.details) as Record<string, string>; return asked.get(r.kindId)!.flatMap((x) => (said[x.id] ? [`${x.name}: ${said[x.id]}`] : [])).join("; "); };
  return [{
    name: "Items", columns: ["Tag", "Kind", "Desk", "Details", "Location", "State", "Since", "Employee number", "Name", "Work email", "Confirmed", "Last day"],
    rows: rows.map((r) => [r.tag, r.kind, r.desk, details(r), r.location ?? "", STATES[r.state], r.state === "WITH" ? since.get(r.id)! : r.on, r.number ?? "", r.name ?? "", r.email ?? "", r.state === "WITH" ? (r.step === "GIVEN" ? "No" : "Yes") : "", r.lastDay ?? ""]),
  }, {
    name: "Who had what", columns: ["Tag", "Kind", "Desk", "Employee number", "Name", "From", "Until", "How it ended", "Condition"],
    rows: had.map((h) => [h.tag, h.kind, h.desk, people.get(h.holderId)!.number, people.get(h.holderId)!.name, h.from, h.until ?? "", h.end ? STEPS[h.end] : "", h.condition ? CONDITIONS[h.condition as Condition] : ""]),
  }];
}
