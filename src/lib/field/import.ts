/**
 * Mandates from a sheet (field-hiring FR-A3): a row a mandate, given to its recruiter in the same step. The same steps, storage and sealing as the other
 * importers (people/import.ts, desks/asset-import.ts), as a kind of its own. HR alone, which the caller checks.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { peopleWrite, Refused, type Actor, type Tx } from "../people/changes";
import { isDay, type Day } from "../people/fields";
import type { ImportStatus } from "../people/import";
import { dayOrder, isSensitive, parseDay, wordKey, type Order } from "../people/import-read";
import { open, seal } from "../secrets";
import { readGrid, SheetError, type SheetRow } from "../sheets";
import { MANDATE_KINDS, saveFieldItemIn, type MandateKind } from "./lists";
import { CAN_BE_GIVEN, codeOf, createMandatesIn, type MandateInput, type Priority } from "./mandates";

export const COLUMNS = { lender: "Lender", city: "City", state: "State", places: "How many people", kind: "Field officer or calling agent", assignee: "Recruiter", priority: "Priority", openOn: "Open date", targetOn: "Target date", location: "Our location" } as const;
type Column = keyof typeof COLUMNS;
export type Skipped = { row: number; what: string; why: string };
type State = { kind: "MANDATES"; name: string; all?: MandateKind | null; entityId?: string; locationId?: string; openOn?: Day; order?: Order; made?: number; skipped?: Skipped[]; /** Not undone: somebody was in them. */ kept?: string[] };
type Read = { headings: string[]; rows: SheetRow[] };
type Matched = { rows: { row: number; cells: Partial<Record<Column, string>> }[] };

const MAX_ROWS = 2_000;
const OVER = "This import has moved on. Reload the page.";
const json = (x: unknown) => x as Prisma.InputJsonObject;
const sealed = (x: unknown, id: string) => Buffer.from(seal(x, `import:${id}`));
const log = (tx: Tx, actor: Actor, what: string, id: string, meta: object) => tx.auditLog.create({ data: { actorId: actor.id, action: `mandate.import.${what}`, entity: "import", entityId: id, meta: json(meta) } });
/** Here a column headed Bank is the lender. A bank account is still never read. */
export const neverRead = (heading: string) => isSensitive(heading.replace(/\bbank\b/gi, ""));

async function find(id: string, db: Tx | typeof prisma = prisma) {
  const b = isId(id) ? await db.importBatch.findUnique({ where: { id }, select: { id: true, status: true, state: true, file: true } }) : null, state = b?.state as unknown as State | undefined;
  if (!b || state?.kind !== "MANDATES") return null;
  return { id: b.id, status: b.status as ImportStatus, state, read: <T>() => { if (!b.file) throw new Refused(OVER); return open<T>(Buffer.from(b.file).toString(), `import:${b.id}`); } };
}
async function at(id: string, steps: ImportStatus[], db: Tx | typeof prisma = prisma) {
  const b = await find(id, db);
  if (!b || !steps.includes(b.status)) throw new Refused(OVER);
  return b;
}
async function move(tx: Tx, id: string, from: ImportStatus, data: Prisma.ImportBatchUpdateManyMutationInput) {
  if (!(await tx.importBatch.updateMany({ where: { id, status: from }, data })).count) throw new Refused(OVER);
}

export const listMandateImports = async () =>
  (await prisma.importBatch.findMany({ where: { state: { path: ["kind"], equals: "MANDATES" } }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, status: true, state: true, createdAt: true } }))
    .map((b) => ({ id: b.id, createdAt: b.createdAt, status: b.status as ImportStatus, name: (b.state as unknown as State).name }));

/* ------------------------------ Matching ------------------------------ */

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const KNOWN: Record<Column, string> = {
  lender: "lender lendername bank bankname client clientname nbfc principal", city: "city cityname town", state: "state statename",
  places: "positions noofpositions numberofpositions positionsrequired vacancies noofvacancies openings headcount count required requirement quantity qty noofpeople howmanypeople",
  kind: "kind type role position profile jobrole designation fieldofficerorcallingagent", assignee: "recruiter recruiteremail recruitername assignee assignedto owner spoc", priority: "priority urgency",
  openOn: "opendate openedon openon startdate requestdate requestedon date", targetOn: "targetdate target targeton deadline closeby closingdate duedate tat", location: "ourlocation branch office location",
};
function suggest(headings: string[]): (Column | "")[] {
  const out: (Column | "")[] = headings.map(() => "");
  for (const c of Object.keys(KNOWN) as Column[]) for (const word of KNOWN[c].split(" ")) {
    const i = headings.findIndex((h, j) => !neverRead(h) && !out[j] && squash(h) === word);
    if (i >= 0 && !out.includes(c)) out[i] = c;
  }
  return out;
}

export async function startMandates(actor: Actor, file: Buffer | File, name: string): Promise<string> {
  const sheets = (await readGrid(file, name, { maxRows: MAX_ROWS + 20 })).filter((s) => s.rows.length);
  if (!sheets.length) throw new SheetError("There is nothing in this file.");
  // The row that looks most like headings, among the first ones of each sheet.
  const { s, r } = sheets.flatMap((s) => s.rows.slice(0, 20).map((r) => ({ s, r, n: suggest(r.cells).filter(Boolean).length }))).reduce((a, b) => (b.n > a.n ? b : a));
  const read: Read = { headings: r.cells, rows: s.rows.filter((x) => x.row > r.row) };
  if (!read.rows.length) throw new SheetError("There are no mandates in this file.");
  const id = randomUUID();
  await prisma.$transaction(async (tx) => {
    await tx.importBatch.create({ data: { id, status: "MATCH", file: sealed(read, id), state: json({ kind: "MANDATES", name: name.slice(0, 120) } satisfies State), createdById: actor.id }, select: { id: true } });
    await log(tx, actor, "start", id, { rows: read.rows.length });
  });
  return id;
}

/** An import at whatever step it is; null when there is none. */
export async function mandateImport(id: string) {
  const b = await find(id);
  if (!b) return null;
  const read = b.status === "MATCH" ? b.read<Read>() : { headings: [], rows: [] }, columns = suggest(read.headings), days = columns.flatMap((c, i) => (c === "openOn" || c === "targetOn" ? [i] : []));
  return {
    ...b.state, id, status: b.status, headings: read.headings, columns, rows: read.rows.length, order: (dayOrder(read.rows.flatMap((r) => days.map((i) => r.cells[i] ?? ""))) === "mdy" ? "mdy" : "dmy") as Order,
    samples: read.headings.map((h, i) => (neverRead(h) ? [] : [...new Set(read.rows.map((r) => (r.cells[i] ?? "").slice(0, 60)).filter(Boolean))].slice(0, 3))),
  };
}

/** `kind`: what all of them are, when no column says. `locationId` and `openOn`: for a row that doesn't say. */
export type MandateMatch = { columns: string[]; kind: MandateKind | null; entityId: string; locationId: string; order: Order; openOn: Day };
/** Keeps the matched columns, and lets go of the rest of the file for good. */
export async function matchMandates(actor: Actor, id: string, x: MandateMatch): Promise<void> {
  const mine = x.columns.flatMap((c, i) => (Object.hasOwn(COLUMNS, c) ? [{ c: c as Column, i }] : []));
  if (new Set(mine.map((m) => m.c)).size < mine.length) throw new Refused("Two columns are matched to the same thing.");
  for (const c of ["lender", "city", "places", "targetOn"] as const) if (!mine.some((m) => m.c === c)) throw new Refused(`Choose the column with the ${COLUMNS[c].toLowerCase()}.`);
  const byColumn = mine.some((m) => m.c === "kind");
  if (!byColumn && !(typeof x.kind === "string" && Object.hasOwn(MANDATE_KINDS, x.kind))) throw new Refused("Choose the column with the kind, or say what they all are.");
  if (!isDay(x.openOn) || x.openOn > actor.today) throw new Refused("Choose an open date that is today or earlier.");
  const has = (kind: "LEGAL_ENTITY" | "LOCATION", id: string) => (isId(id) ? prisma.orgItem.count({ where: { id, kind, retiredOn: null } }) : 0);
  if (!(await has("LEGAL_ENTITY", x.entityId))) throw new Refused("Choose a legal entity from the list.");
  if (!(await has("LOCATION", x.locationId))) throw new Refused("Choose a location from the list.");
  await prisma.$transaction(async (tx) => {
    const b = await at(id, ["MATCH"], tx), read = b.read<Read>();
    if (mine.some((m) => neverRead(read.headings[m.i] ?? ""))) throw new Refused("A column with pay, bank or ID details can’t be brought in.");
    const file: Matched = { rows: read.rows.map((r) => ({ row: r.row, cells: Object.fromEntries(mine.map((m) => [m.c, (r.cells[m.i] ?? "").trim()])) })) };
    const state: State = { ...b.state, all: byColumn ? null : x.kind, entityId: x.entityId, locationId: x.locationId, order: x.order === "mdy" ? "mdy" : "dmy", openOn: x.openOn };
    await move(tx, id, "MATCH", { status: "PREVIEW", file: sealed(file, id), state: json(state) });
  });
}

/* ------------------------------ Looking it over, and saving ------------------------------ */

const EMPTY = /^(-+|n\/?a|null|nil|none|tbd)$/i;
const kindOf = (s: string): MandateKind | null => (/call|tele/i.test(s) ? "CALLING" : /field|\bf\.?o\.?s?\b|collection/i.test(s) ? "FIELD" : null);
const priorityOf = (s: string): Priority | null => (!s || /^(normal|medium|p2)$/i.test(s) ? "NORMAL" : /^(high|urgent|p1)$/i.test(s) ? "HIGH" : /^(low|p3)$/i.test(s) ? "LOW" : null);
type Good = { row: number; lender: string; city: string; state: string; location: string; places: number; kind: MandateKind; assignee: string | null; priority: Priority; openOn: Day; targetOn: Day; data: MandateInput };
type Unknown = { lenders: string[]; cities: { name: string; state: string; stateId: string }[] };

async function planned(actor: Actor, b: Awaited<ReturnType<typeof at>>, db: Tx | typeof prisma) {
  const { all, entityId, locationId, openOn, order } = b.state;
  const [items, places, people] = await Promise.all([
    db.fieldItem.findMany({ where: { retiredOn: null, kind: { not: "AGENCY" } }, select: { id: true, kind: true, name: true, parentId: true } }), db.orgItem.findMany({ where: { kind: "LOCATION", retiredOn: null }, select: { id: true, name: true } }),
    db.user.findMany({ where: CAN_BE_GIVEN, select: { id: true, name: true, email: true } }),
  ]);
  const named = (kind: string, name: string) => items.filter((i) => i.kind === kind && wordKey(i.name) === wordKey(name));
  const good: Good[] = [], bad: Skipped[] = [], unknown: Unknown = { lenders: [], cities: [] };
  for (const { row, cells } of b.read<Matched>().rows) {
    const c = (k: Column) => { const s = (cells[k] ?? "").replace(/\s+/g, " "); return EMPTY.test(s) ? "" : s; }, no = (why: string) => { bad.push({ row, what: [c("lender"), c("city")].filter(Boolean).join(", ").slice(0, 80), why }); };
    const say = (s: string) => `“${s.slice(0, 40)}”`;
    const kind = all ?? kindOf(c("kind")), places_ = /^\d{1,4}$/.test(c("places")) ? Number(c("places")) : 0, priority = priorityOf(c("priority"));
    const opened = c("openOn") ? parseDay(c("openOn"), order ?? "dmy") : openOn!, target = c("targetOn") ? parseDay(c("targetOn"), order ?? "dmy") : null;
    const who = c("assignee") ? people.filter((p) => p.email?.toLowerCase() === c("assignee").toLowerCase() || wordKey(p.name) === wordKey(c("assignee"))) : [];
    const [place] = c("location") ? places.filter((p) => wordKey(p.name) === wordKey(c("location"))) : places.filter((p) => p.id === locationId);
    const [state] = c("state") ? named("STATE", c("state")) : [];
    const cities = named("CITY", c("city")).filter((i) => !c("state") || i.parentId === state?.id), [lender] = named("LENDER", c("lender"));

    if (!c("lender")) { no("It doesn’t name the lender."); continue; }
    if (!c("city")) { no("It doesn’t name the city."); continue; }
    if (places_ < 1 || places_ > 1000) { no("Say how many people are needed, from 1 to 1,000."); continue; }
    if (!kind) { no(c("kind") ? `${say(c("kind"))} is neither a field officer nor a calling agent.` : "It doesn’t say field officer or calling agent."); continue; }
    if (!priority) { no(`${say(c("priority"))} is no priority. Use High, Normal or Low.`); continue; }
    if (!opened) { no(`${say(c("openOn"))} is not a date.`); continue; }
    if (!target) { no(c("targetOn") ? `${say(c("targetOn"))} is not a date.` : "It has no target date."); continue; }
    if (opened > actor.today) { no("The open date is in the future."); continue; }
    if (target < opened) { no("The target date is before the open date."); continue; }
    if (c("assignee") && !who.length) { no(`No recruiter who can sign in has the email or name ${say(c("assignee"))}.`); continue; }
    if (who.length > 1) { no(`More than one recruiter is called ${say(c("assignee"))}. Use the email.`); continue; }
    if (!place) { no(c("location") ? `No location is called ${say(c("location"))}.` : "The location was taken off the list. Start again."); continue; }
    if (c("state") && !state) { no(`No state is called ${say(c("state"))}.`); continue; }
    if (cities.length > 1) { no(`There is a ${say(c("city"))} in more than one state. Say which.`); continue; }
    // Last, so that only what a sound row needs can be added to the lists.
    if (!cities.length && !state) { no(`No city is called ${say(c("city"))}. Name its state, and it can be added.`); continue; }
    if (!cities.length || !lender) {
      if (!cities.length && !unknown.cities.some((x) => wordKey(x.name) === wordKey(c("city")) && x.stateId === state.id)) unknown.cities.push({ name: c("city").slice(0, 80), state: state.name, stateId: state.id });
      if (!lender && !unknown.lenders.some((x) => wordKey(x) === wordKey(c("lender")))) unknown.lenders.push(c("lender").slice(0, 80));
      no([!lender && `No lender is called ${say(c("lender"))}.`, !cities.length && `No city is called ${say(c("city"))}.`].filter(Boolean).join(" "));
      continue;
    }
    const data: MandateInput = { kind, cityId: cities[0].id, lenderId: lender.id, places: places_, assigneeId: who[0]?.id ?? null, openOn: opened, targetOn: target, priority, entityId: entityId!, locationId: place.id };
    good.push({ row, lender: lender.name, city: cities[0].name, state: items.find((i) => i.id === cities[0].parentId)!.name, location: place.name, places: places_, kind, assignee: who[0]?.name ?? null, priority, openOn: opened, targetOn: target, data });
  }
  return { good, bad, unknown, digest: createHash("sha256").update(JSON.stringify([actor.today, good, bad])).digest("hex") };
}
export const previewMandates = async (actor: Actor, id: string) => planned(actor, await at(id, ["PREVIEW"]), prisma);

/** Puts the lenders and cities nobody knew on HR's lists. The preview shows them first, as one may be a slip of the pen. */
export const addNames = (actor: Actor, id: string): Promise<void> => peopleWrite(async (tx) => {
  const { unknown } = await planned(actor, await at(id, ["PREVIEW"], tx), tx);
  for (const name of unknown.lenders) await saveFieldItemIn(tx, actor, null, { kind: "LENDER", name, parentId: null });
  for (const { name, stateId } of unknown.cities) await saveFieldItemIn(tx, actor, null, { kind: "CITY", name, parentId: stateId });
}, 60_000);

/** Saves what the preview showed, all of it or nothing. */
export const confirmMandates = (actor: Actor, id: string, digest: string): Promise<void> => peopleWrite(async (tx) => {
  const b = await at(id, ["PREVIEW"], tx), { good, bad, digest: now } = await planned(actor, b, tx);
  if (now !== digest) throw new Refused("Something has changed since this preview. Look at it again, then confirm.");
  if (!good.length) throw new Refused("There is nothing to bring in. Every row has a problem.");
  await createMandatesIn(tx, actor, good.map((g) => g.data), id);
  await move(tx, id, "PREVIEW", { status: "DONE", file: null, state: json({ ...b.state, made: good.length, skipped: bad } satisfies State) });
  await log(tx, actor, "confirm", id, { mandates: good.length });
}, 60_000);

export const cancelMandates = (actor: Actor, id: string): Promise<void> => prisma.$transaction(async (tx) => {
  const b = await at(id, ["MATCH", "PREVIEW"], tx);
  await tx.importBatch.delete({ where: { id: b.id }, select: { id: true } });
  await log(tx, actor, "cancel", id, {});
});

/** Takes the mandates out again, but none that has had anybody in it. */
export const undoMandates = (actor: Actor, id: string): Promise<void> => peopleWrite(async (tx) => {
  const b = await at(id, ["DONE"], tx);
  await tx.$queryRaw`SELECT 1 FROM "Opening" p JOIN "Mandate" m ON m."openingId" = p."id" WHERE m."importId" = ${id} ORDER BY p."id" FOR UPDATE OF p`; // so nobody is added meanwhile
  const kept = await tx.mandate.findMany({ where: { importId: id, opening: { applications: { some: {} } } }, orderBy: { number: "asc" }, select: { number: true } });
  const empty = await tx.opening.findMany({ where: { mandate: { importId: id }, applications: { none: {} } }, select: { id: true, driveId: true } });
  await tx.opening.deleteMany({ where: { id: { in: empty.map((o) => o.id) } } });
  const { count } = await tx.drive.deleteMany({ where: { id: { in: empty.map((o) => o.driveId) } } });
  await move(tx, id, "DONE", { status: "UNDONE", state: json({ ...b.state, skipped: undefined, kept: kept.map((m) => codeOf(m.number)) }) });
  await log(tx, actor, "undo", id, { mandates: count, kept: kept.length });
}, 60_000);
