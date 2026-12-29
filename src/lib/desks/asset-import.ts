/**
 * Items from a file (run-the-day FR-B4): a row an item, with whoever has it. The same steps, storage and sealing as the other importers
 * (people/import.ts, leave/opening.ts), as a kind of its own. Whoever has an item is asked to confirm it, so the first import is a stock check.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import type { Viewer } from "../people/access";
import { peopleWrite, Refused, type Tx } from "../people/changes";
import { hasLeft, isDay, toDay, type Day } from "../people/fields";
import type { ImportStatus } from "../people/import";
import { dayOrder, isSensitive, parseDay, suggestColumns, type Order } from "../people/import-read";
import { open, seal } from "../secrets";
import { readGrid, SheetError, type SheetRow } from "../sheets";
import { once } from "../time/setup";
import { tagProblem } from "./assets";
import { maySetUp, type Detail } from "./desks";

/** Beside these a column can be a detail: "detail " and its name in small letters, as different kinds may ask for the same one. */
export const COLUMNS = { tag: "Tag", kind: "Kind", location: "Location", holder: "Who has it", since: "Since when" } as const;
const DETAIL = "detail ";
type Skipped = { row: number; tag: string; why: string };
type State = { kind: "ASSETS"; name: string; kindId?: string | null; on?: Day; order?: Order; items?: number; given?: number; skipped?: Skipped[] };
type Read = { headings: string[]; rows: SheetRow[] };
type Matched = { rows: { row: number; cells: Record<string, string> }[] };

const MAX_ROWS = 5_000;
const OVER = "This import has moved on. Reload the page.";
const json = (x: unknown) => x as Prisma.InputJsonObject;
const sealed = (x: unknown, id: string) => Buffer.from(seal(x, `import:${id}`));
const log = (tx: Tx, v: Viewer, what: string, id: string, meta: object) => tx.auditLog.create({ data: { actorId: v.userId, action: `asset.import.${what}`, entity: "import", entityId: id, meta: json(meta) } });
const may = (v: Viewer) => { if (!maySetUp(v)) throw new Refused("That import was not found. Reload the page."); };

async function find(id: string, db: Tx | typeof prisma = prisma) {
  const b = isId(id) ? await db.importBatch.findUnique({ where: { id }, select: { id: true, status: true, state: true, file: true } }) : null, state = b?.state as unknown as State | undefined;
  if (!b || state?.kind !== "ASSETS") return null;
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

export const listAssetImports = async () =>
  (await prisma.importBatch.findMany({ where: { state: { path: ["kind"], equals: "ASSETS" } }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, status: true, state: true, createdAt: true } }))
    .map((b) => ({ ...b, status: b.status as ImportStatus, state: b.state as unknown as State }));
const kindsOf = async (db: Tx | typeof prisma = prisma) => (await db.assetKind.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, details: true } })).map((k) => ({ ...k, details: k.details as Detail[] }));

/* ------------------------------ Matching ------------------------------ */

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const KNOWN: Record<keyof typeof COLUMNS, string> = {
  tag: "tag assettag assetid assetcode assetno assetnumber tagno tagnumber itemcode itemid inventoryid", kind: "kind type assettype category assetcategory itemtype item asset",
  location: "location office branch site place", holder: "employeecode employeeid employeenumber empid empcode employeeno assignedtoid assignedto issuedto allottedto holder user useremail employeeemail email workemail employee",
  since: "since issuedon issuedate assignedon assigneddate dateofissue allocationdate givenon handoverdate date",
};
const short = (s: string) => squash(s).replace(/(number|no)$/, "");
/** By the headings: "Serial No" is the detail Serial number. */
function suggest(headings: string[], details: string[]): string[] {
  const out = headings.map(() => ""), take = (i: number, c: string) => { if (i >= 0 && !out[i] && !out.includes(c)) out[i] = c; };
  const free = (i: number) => !isSensitive(headings[i]);
  for (const d of details) take(headings.findIndex((h, i) => free(i) && short(h) !== "" && short(h) === short(d)), DETAIL + d);
  for (const c of Object.keys(KNOWN) as (keyof typeof COLUMNS)[]) for (const word of KNOWN[c].split(" ")) take(headings.findIndex((h, i) => free(i) && !out[i] && squash(h) === word), c);
  return out;
}
const detailNames = (kinds: { details: Detail[] }[]) => [...new Set(kinds.flatMap((k) => k.details.map((d) => d.name.toLowerCase())))];
/** The row that looks most like headings, among the first ones of each sheet. */
function headingsIn(sheets: { rows: SheetRow[] }[], details: string[]) {
  const all = sheets.flatMap((s) => s.rows.slice(0, 20).map((r) => ({ s, r, n: Math.max(suggest(r.cells, details).filter(Boolean).length, suggestColumns(r.cells, "PEOPLE").filter(Boolean).length) })));
  return all.reduce((a, b) => (b.n > a.n ? b : a));
}

export async function startAssets(v: Viewer, file: Buffer | File, name: string): Promise<string> {
  may(v);
  const sheets = (await readGrid(file, name, { maxRows: MAX_ROWS + 20 })).filter((s) => s.rows.length);
  if (!sheets.length) throw new SheetError("There is nothing in this file.");
  const { s, r } = headingsIn(sheets, detailNames(await kindsOf())), read: Read = { headings: r.cells, rows: s.rows.filter((x) => x.row > r.row) };
  if (!read.rows.length) throw new SheetError("There are no items in this file.");
  const id = randomUUID();
  await prisma.$transaction(async (tx) => {
    await tx.importBatch.create({ data: { id, status: "MATCH", file: sealed(read, id), state: json({ kind: "ASSETS", name: name.slice(0, 120) }), createdById: v.userId }, select: { id: true } });
    await log(tx, v, "start", id, { rows: read.rows.length });
  });
  return id;
}

/** An import at whatever step it is; null when there is none. */
export async function assetImport(id: string) {
  const b = await find(id);
  if (!b) return null;
  const kinds = await kindsOf(), read = b.status === "MATCH" ? b.read<Read>() : { headings: [], rows: [] }, columns = suggest(read.headings, detailNames(kinds)), day = columns.indexOf("since");
  const order = day < 0 ? "none" : dayOrder(read.rows.map((r) => r.cells[day] ?? ""));
  return {
    ...b.state, id, status: b.status, kinds, headings: read.headings, columns, rows: read.rows.length, order: b.state.order ?? (order === "mdy" ? "mdy" : "dmy"),
    targets: [...Object.entries(COLUMNS), ...detailNames(kinds).map((d) => [DETAIL + d, kinds.flatMap((k) => k.details).find((x) => x.name.toLowerCase() === d)!.name])] as [string, string][],
    samples: read.headings.map((h, i) => (isSensitive(h) ? [] : [...new Set(read.rows.map((r) => (r.cells[i] ?? "").slice(0, 60)).filter(Boolean))].slice(0, 3))),
  };
}

/** `kindId`: what all of them are, when no column says. `on`: since when, for a row that doesn't say. */
export type AssetMatch = { columns: string[]; kindId: string | null; order: Order; on: Day };
/** Keeps the matched columns, and lets go of the rest of the file for good. */
export async function matchAssets(v: Viewer, id: string, x: AssetMatch): Promise<void> {
  may(v);
  const kinds = await kindsOf(), known = new Set([...Object.keys(COLUMNS), ...detailNames(kinds).map((d) => DETAIL + d)]);
  const mine = x.columns.flatMap((c, i) => (known.has(c) ? [{ c, i }] : []));
  if (new Set(mine.map((m) => m.c)).size < mine.length) throw new Refused("Two columns are matched to the same thing.");
  if (!mine.some((m) => m.c === "tag")) throw new Refused("Choose the column with the tag.");
  const byColumn = mine.some((m) => m.c === "kind");
  if (!byColumn && !kinds.some((k) => k.id === x.kindId)) throw new Refused("Choose the column with the kind, or say what kind they all are.");
  if (!isDay(x.on) || x.on > v.today) throw new Refused("Choose a day that is today or earlier.");
  await prisma.$transaction(async (tx) => {
    const b = await at(id, ["MATCH"], tx), read = b.read<Read>();
    if (mine.some((m) => isSensitive(read.headings[m.i] ?? ""))) throw new Refused("A column with pay, bank or ID details can’t be brought in.");
    const file: Matched = { rows: read.rows.map((r) => ({ row: r.row, cells: Object.fromEntries(mine.map((m) => [m.c, (r.cells[m.i] ?? "").trim()])) })) };
    await move(tx, id, "MATCH", { status: "PREVIEW", file: sealed(file, id), state: json({ ...b.state, kindId: byColumn ? null : x.kindId, order: x.order === "mdy" ? "mdy" : "dmy", on: x.on }) });
  });
}

/* ------------------------------ Looking it over, and saving ------------------------------ */

const EMPTY = /^(-+|n\/?a|null|nil|none)$/i;
type Good = { row: number; tag: string; kind: string; location: string | null; holder: string | null; number: string | null; since: Day; data: { kindId: string; locationId: string | null; holderId: string | null; details: Record<string, string> } };

async function planned(v: Viewer, b: Awaited<ReturnType<typeof at>>, db: Tx | typeof prisma) {
  const rows = b.read<Matched>().rows.map((r) => ({ row: r.row, cells: Object.fromEntries(Object.entries(r.cells).map(([k, s]) => [k, EMPTY.test(s) ? "" : s])) as Record<string, string> }));
  const low = (s: string | undefined) => (s ?? "").toLowerCase(), said = [...new Set(rows.flatMap((r) => (r.cells.holder ? [low(r.cells.holder)] : [])))];
  const [kinds, places, here, people] = await Promise.all([
    kindsOf(db), db.orgItem.findMany({ where: { kind: "LOCATION", retiredOn: null }, select: { id: true, name: true } }),
    db.$queryRaw<{ tag: string }[]>`SELECT lower("tag") AS tag FROM "Asset" WHERE lower("tag") = ANY(${rows.map((r) => low(r.cells.tag))})`,
    db.$queryRaw<{ id: string; number: string; email: string | null }[]>`SELECT "id", lower("number") AS number, lower("workEmail") AS email FROM "Employee" WHERE lower("number") = ANY(${said}) OR lower("workEmail") = ANY(${said})`,
  ]);
  const full = new Map((await db.employee.findMany({ where: { id: { in: people.map((p) => p.id) } }, select: { id: true, name: true, number: true, periods: true } })).map((p) => [p.id, p]));
  const [byNumber, byEmail] = [new Map(people.map((p) => [p.number, p.id])), new Map(people.flatMap((p) => (p.email ? [[p.email, p.id] as const] : [])))];
  const [taken, kind, place, times] = [new Set(here.map((x) => x.tag)), new Map(kinds.map((k) => [low(k.name), k])), new Map(places.map((p) => [low(p.name), p])), new Map<string, number>()];
  for (const r of rows) times.set(low(r.cells.tag), (times.get(low(r.cells.tag)) ?? 0) + 1);
  const good: Good[] = [], bad: Skipped[] = [];
  for (const { row, cells } of rows) {
    const tag = cells.tag, no = (why: string) => { bad.push({ row, tag, why }); };
    const problem = tagProblem(tag);
    if (problem) { no(problem); continue; }
    if (times.get(low(tag))! > 1) { no("This tag is in the file more than once."); continue; }
    if (taken.has(low(tag))) { no("There is already an item with this tag."); continue; }
    const k = b.state.kindId ? kinds.find((x) => x.id === b.state.kindId) : kind.get(low(cells.kind));
    if (!k) { no(cells.kind ? `No kind is called “${cells.kind.slice(0, 40)}”.` : "It doesn’t say what kind it is."); continue; }
    const l = cells.location ? place.get(low(cells.location)) : null;
    if (l === undefined) { no(`No location is called “${cells.location.slice(0, 40)}”.`); continue; }
    const details = Object.entries(cells).flatMap(([c, value]) => (c.startsWith(DETAIL) && value ? [{ name: c.slice(DETAIL.length), value }] : [])).map((x) => ({ ...x, d: k.details.find((d) => low(d.name) === x.name) }));
    const odd = details.find((x) => !x.d);
    if (odd) { no(`${k.name} has no ${kinds.flatMap((x) => x.details).find((d) => low(d.name) === odd.name)?.name ?? odd.name}. Add it to the kind, or empty the cell.`); continue; }
    if (details.some((x) => x.value.length > 200)) { no("A detail is longer than 200 characters."); continue; }
    const since = cells.since ? parseDay(cells.since, b.state.order ?? "dmy", v.today) : b.state.on!;
    if (!since) { no(`“${cells.since.slice(0, 40)}” is not a date.`); continue; }
    if (since > v.today) { no("The day has to be today or earlier."); continue; }
    const holderId = cells.holder ? byNumber.get(low(cells.holder)) ?? byEmail.get(low(cells.holder)) : null, p = holderId ? full.get(holderId)! : null;
    if (holderId === undefined) { no(`No employee has the number or work email “${cells.holder.slice(0, 60)}”.`); continue; }
    if (p) {
      const then = p.periods.some((x) => toDay(x.joinedOn) <= since && (!x.lastDay || toDay(x.lastDay) >= since)), now = p.periods.some((x) => toDay(x.joinedOn) <= v.today) && !hasLeft(p.periods, v.today);
      if (v.selves.includes(p.id) || p.id === v.employeeId) { no("You have this one. You can’t give an item to yourself, so someone else has to add it."); continue; }
      if (!now) { no(`${p.name} (${p.number}): they don't work here today.`); continue; }
      if (!then) { no(`${p.name} (${p.number}): they didn't work here on that day.`); continue; }
    }
    good.push({ row, tag, kind: k.name, location: l?.name ?? null, holder: p?.name ?? null, number: p?.number ?? null, since, data: { kindId: k.id, locationId: l?.id ?? null, holderId, details: Object.fromEntries(details.map((x) => [x.d!.id, x.value])) } });
  }
  return { good, bad, digest: createHash("sha256").update(JSON.stringify([v.today, good, bad])).digest("hex") };
}
export async function previewAssets(v: Viewer, id: string) { may(v); return planned(v, await at(id, ["PREVIEW"]), prisma); }

/** Saves what the preview showed, all of it or nothing. */
export async function confirmAssets(v: Viewer, id: string, digest: string): Promise<void> {
  may(v);
  await once("There is already an item with one of these tags. Look at the preview again.", peopleWrite(async (tx) => {
    const b = await at(id, ["PREVIEW"], tx), { good, bad, digest: now } = await planned(v, b, tx);
    if (now !== digest) throw new Refused("Something has changed since this preview. Look at it again, then confirm.");
    if (!good.length) throw new Refused("There is nothing to bring in. Every row has a problem.");
    const createdAt = new Date(), items = good.map((g) => ({ ...g, id: randomUUID() })); // undo goes by this moment: whatever is later is not the import's
    await tx.asset.createMany({ data: items.map((g) => ({ id: g.id, tag: g.tag, kindId: g.data.kindId, locationId: g.data.locationId, details: g.data.details, importId: id, createdAt })) });
    const entry = { createdById: v.userId, createdAt };
    await tx.assetEntry.createMany({ data: items.map((g) => ({ ...entry, assetId: g.id, seq: 1, step: "ADDED", state: "STOCK", on: new Date(g.since) })) });
    const given = items.filter((g) => g.data.holderId);
    await tx.assetEntry.createMany({ data: given.map((g) => ({ ...entry, assetId: g.id, seq: 2, step: "GIVEN", state: "WITH", holderId: g.data.holderId, on: new Date(g.since) })) });
    await move(tx, id, "PREVIEW", { status: "DONE", file: null, state: json({ ...b.state, items: items.length, given: given.length, skipped: bad } satisfies State) });
    await log(tx, v, "confirm", id, { items: items.length, given: given.length });
  }, 60_000));
}

export async function cancelAssets(v: Viewer, id: string): Promise<void> {
  may(v);
  await prisma.$transaction(async (tx) => {
    const b = await at(id, ["MATCH", "PREVIEW"], tx);
    await tx.importBatch.delete({ where: { id: b.id }, select: { id: true } });
    await log(tx, v, "cancel", id, {});
  });
}

/** Takes the items out again, until something has happened to one of them. */
export async function undoAssets(v: Viewer, id: string): Promise<void> {
  may(v);
  await peopleWrite(async (tx) => {
    const b = await at(id, ["DONE"], tx);
    const [{ n }] = await tx.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "Asset" a WHERE a."importId" = ${id} AND EXISTS (SELECT 1 FROM "AssetEntry" e WHERE e."assetId" = a."id" AND e."createdAt" > a."createdAt")`;
    if (n) throw new Refused(`This import can no longer be undone: ${n === 1 ? "1 item has" : `${n} items have`} moved on since.`);
    const { count } = await tx.asset.deleteMany({ where: { importId: id } });
    await move(tx, id, "DONE", { status: "UNDONE", state: json({ ...b.state, skipped: undefined }) });
    await log(tx, v, "undo", id, { items: count });
  }, 60_000);
}
