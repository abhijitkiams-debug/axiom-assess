/**
 * Opening balances from another system (FR-A15): a row a person, a column a kind of leave, one date. The same steps, storage and sealing as
 * the employee importer (people/import.ts), as a kind of its own, which that one leaves alone.
 * The caller checks that the viewer sees everyone.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import type { Viewer } from "../people/access";
import { Refused, type Actor, type Tx } from "../people/changes";
import { isDay, showDay, type Day } from "../people/fields";
import { findHeadings, isSensitive, suggestColumns } from "../people/import-read";
import type { ImportStatus } from "../people/import";
import { open, seal } from "../secrets";
import { readGrid, SheetError, type SheetRow } from "../sheets";
import { balanceOn, leaveYears, policyOn, ruleOn, yearOf, type Entry } from "./balance";
import { leaveOf, leaveWrite, writeEntries } from "./entries";

type Total = { typeId: string; name: string; people: number; file: number; here: number };
type State = { kind: "LEAVE"; name: string; on?: Day; types?: string[]; people?: number; skipped?: { row: number; number: string; why: string }[]; totals?: Total[] };
type Read = { headings: string[]; rows: SheetRow[] };
type Matched = { rows: { row: number; number: string; cells: Record<string, string> }[] };

const MAX_ROWS = 5_000;
const OVER = "This import has moved on. Reload the page.";
const json = (x: unknown) => x as Prisma.InputJsonObject;
const sealed = (x: unknown, id: string) => Buffer.from(seal(x, `import:${id}`));
const log = (tx: Tx, actor: Actor, what: string, id: string, meta: object) => tx.auditLog.create({ data: { actorId: actor.id, action: `leave.opening.${what}`, entity: "import", entityId: id, meta: json(meta) } });

async function find(id: string, steps?: ImportStatus[], db: Tx | typeof prisma = prisma) {
  const b = isId(id) ? await db.importBatch.findUnique({ where: { id }, select: { id: true, status: true, state: true, file: true, createdAt: true } }) : null;
  const state = b?.state as unknown as State | undefined;
  if (!b || state?.kind !== "LEAVE") return null;
  if (steps && !steps.includes(b.status as ImportStatus)) throw new Refused(OVER);
  return { id: b.id, status: b.status as ImportStatus, state, createdAt: b.createdAt, read: <T>() => { if (!b.file) throw new Refused(OVER); return open<T>(Buffer.from(b.file).toString(), `import:${b.id}`); } };
}
async function at(id: string, steps: ImportStatus[], db: Tx | typeof prisma = prisma) {
  const b = await find(id, steps, db);
  if (!b) throw new Refused(OVER);
  return b;
}
async function move(tx: Tx, id: string, from: ImportStatus, data: Prisma.ImportBatchUpdateManyMutationInput) {
  if (!(await tx.importBatch.updateMany({ where: { id, status: from }, data })).count) throw new Refused(OVER);
}

export const listOpenings = async () =>
  (await prisma.importBatch.findMany({ where: { state: { path: ["kind"], equals: "LEAVE" } }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, status: true, state: true, createdAt: true } }))
    .map((b) => ({ ...b, status: b.status as ImportStatus, state: b.state as unknown as State }));

/** Kinds of leave with a balance to bring in. */
const kinds = (db: Tx | typeof prisma = prisma) => db.leaveType.findMany({ where: { rules: { some: { give: { not: "NONE" } } } }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true } });

export async function startOpening(actor: Actor, file: Buffer | File, name: string): Promise<string> {
  const sheets = await readGrid(file, name, { maxRows: MAX_ROWS + 20 });
  const { sheet, row } = findHeadings(sheets), all = sheets[sheet].rows;
  const read: Read = { headings: all.find((r) => r.row === row)!.cells, rows: all.filter((r) => r.row > row) };
  if (!read.rows.length) throw new SheetError("There are no people in this file.");
  const id = randomUUID();
  await prisma.$transaction(async (tx) => {
    await tx.importBatch.create({ data: { id, status: "MATCH", file: sealed(read, id), state: json({ kind: "LEAVE", name: name.slice(0, 120) }), createdById: actor.id }, select: { id: true } });
    await log(tx, actor, "start", id, { rows: read.rows.length });
  });
  return id;
}

const plain = (s: string) => s.toLowerCase().replace(/\b(leaves?|balances?|closing|available|remaining|days?)\b/g, "").replace(/[^\p{L}\p{N}]+/gu, "");
/** "Earned Leave" and "EL Balance" are both Earned. */
function suggest(headings: string[], types: { id: string; name: string }[]): string[] {
  const used = new Set<string>(), number = suggestColumns(headings, "PEOPLE").indexOf("number");
  return headings.map((h, i) => {
    if (i === number) return "number";
    const word = plain(h);
    const t = types.find((x) => !used.has(x.id) && word && (word === plain(x.name) || word === `${plain(x.name)[0]}l`));
    if (t) used.add(t.id);
    return t?.id ?? "";
  });
}

/** An opening import at whatever step it is; null when there is none. */
export async function openingView(id: string) {
  const b = await find(id);
  if (!b) return null;
  const types = await kinds();
  const read = b.status === "MATCH" ? b.read<Read>() : { headings: [], rows: [] };
  return {
    ...b.state, id, status: b.status, types, headings: read.headings, columns: suggest(read.headings, types), rows: read.rows.length,
    samples: read.headings.map((h, i) => (isSensitive(h) ? [] : [...new Set(read.rows.map((r) => (r.cells[i] ?? "").slice(0, 60)).filter(Boolean))].slice(0, 3))),
  };
}

/** Keeps the matched columns, and lets go of the rest of the file for good. */
export async function matchOpening(actor: Actor, id: string, x: { columns: string[]; on: Day }): Promise<void> {
  const types = new Set((await kinds()).map((t) => t.id)), number = x.columns.indexOf("number");
  const mine = x.columns.flatMap((c, i) => (types.has(c) ? [{ typeId: c, i }] : []));
  if (number < 0 || x.columns.lastIndexOf("number") !== number) throw new Refused("Choose one column for the employee number.");
  if (!mine.length) throw new Refused("Match at least one column to a kind of leave.");
  if (new Set(mine.map((m) => m.typeId)).size < mine.length) throw new Refused("Two columns are matched to the same kind of leave.");
  if (!isDay(x.on) || x.on > actor.today) throw new Refused("The balances have to be of today or before.");
  await prisma.$transaction(async (tx) => {
    const b = await at(id, ["MATCH"], tx), read = b.read<Read>();
    if ([number, ...mine.map((m) => m.i)].some((i) => isSensitive(read.headings[i] ?? ""))) throw new Refused("A column with pay, bank or ID details can’t be brought in.");
    const file: Matched = { rows: read.rows.map((r) => ({ row: r.row, number: (r.cells[number] ?? "").trim(), cells: Object.fromEntries(mine.map((m) => [m.typeId, (r.cells[m.i] ?? "").trim()])) })) };
    await move(tx, id, "MATCH", { status: "PREVIEW", file: sealed(file, id), state: json({ ...b.state, on: x.on, types: mine.map((m) => m.typeId) }) });
  });
}

const EMPTY = /^(|-+|n\/?a|null|nil|none)$/i;
type Line = { row: number; number: string; name: string; why: string | null; cells: { typeId: string; file: number; was: number }[]; employeeId?: string };

/** What it would do now. A balance is set: what Axiom gave up to that day is made up to the file's number. */
async function planned(v: Viewer, b: Awaited<ReturnType<typeof at>>, db: Tx | typeof prisma) {
  const on = b.state.on!, { rows } = b.read<Matched>();
  const [types, people] = [new Map((await kinds(db)).map((t) => [t.id, t.name])), new Map((await db.employee.findMany({ where: { number: { in: rows.map((r) => r.number) } }, select: { id: true, number: true, name: true } })).map((p) => [p.number.toLowerCase(), p]))];
  const leave = await leaveOf(db, [...people.values()].map((p) => p.id), v.today);
  const times = new Map<string, number>();
  for (const r of rows) times.set(r.number.toLowerCase(), (times.get(r.number.toLowerCase()) ?? 0) + 1);
  const entries = new Map<string, Entry[]>();
  const lines = rows.map((r): Line => {
    const p = people.get(r.number.toLowerCase()), line: Line = { row: r.row, number: r.number, name: p?.name ?? "", why: null, cells: [], employeeId: p?.id };
    const no = (why: string): Line => ({ ...line, why, cells: [] });
    if (!r.number) return no("No employee number.");
    if (!p) return no("No employee has this number.");
    if (times.get(r.number.toLowerCase())! > 1) return no("This number is in the file more than once.");
    if (v.selves.includes(p.id)) return no("This is you. Someone else has to bring in your balance.");
    const l = leave.get(p.id)!, policy = on < l.person.joinedOn ? null : policyOn(l.person, on), y = yearOf(leaveYears(l.person, on), on);
    if (!policy || !y) return no(`This person has no leave policy on ${showDay(on)}.`);
    const mine: Entry[] = [];
    // An opening balance stands in for what was given before it, so what is there now is counted as if there were one, of nothing.
    const so = balanceOn(l.person, [...l.entries, ...Object.keys(r.cells).map((typeId): Entry => ({ typeId, year: y.from, amount: 0, kind: "OPENING", on, lapsesOn: null, key: null }))], on);
    for (const [typeId, text] of Object.entries(r.cells)) {
      if (EMPTY.test(text)) continue;
      const name = types.get(typeId) ?? "a kind of leave that is gone";
      if (!/^-?\d{1,3}(\.\d{1,2})?$/.test(text)) return no(`This is not a number of days for ${name}.`);
      if (!types.has(typeId) || !ruleOn(policy, typeId, on)) return no(`This person’s policy has no ${name}.`);
      if (l.entries.some((e) => e.typeId === typeId && e.kind === "OPENING")) return no(`This person already has an opening balance for ${name}. Undo that import first.`);
      if (l.entries.some((e) => e.typeId === typeId && e.year > y.from)) return no(`This person’s ${name} has already moved on to a later year.`);
      const file = Math.round(Number(text) * 100), was = so.get(typeId) ?? 0;
      line.cells.push({ typeId, file, was });
      mine.push({ typeId, year: y.from, amount: file - was, kind: "OPENING", on, lapsesOn: null, key: null });
    }
    if (!mine.length) return no("Nothing to bring in.");
    entries.set(p.id, mine);
    return line;
  });
  const totals = b.state.types!.map((typeId): Total => {
    const cells = lines.flatMap((l) => l.cells.filter((c) => c.typeId === typeId));
    return { typeId, name: types.get(typeId) ?? "", people: cells.length, file: cells.reduce((n, c) => n + c.file, 0), here: 0 };
  }).sort((a, c) => a.name.localeCompare(c.name));
  const digest = createHash("sha256").update(JSON.stringify([v.today, on, lines, [...entries]])).digest("hex");
  return { on, lines, totals, entries, digest };
}

export async function previewOpening(v: Viewer, id: string) {
  const { entries: _, ...p } = await planned(v, await at(id, ["PREVIEW"]), prisma);
  return p;
}

/** Saves what the preview showed, all of it or nothing, and compares the totals with the file's (AC-A7). */
export async function confirmOpening(v: Viewer, actor: Actor, id: string, digest: string): Promise<void> {
  const ids = [...(await planned(v, await at(id, ["PREVIEW"]), prisma)).entries.keys()];
  if (!ids.length) throw new Refused("There is nothing to bring in. Every row has a problem.");
  await leaveWrite(ids, async (tx) => {
    const b = await at(id, ["PREVIEW"], tx), p = await planned(v, b, tx);
    if (p.digest !== digest) throw new Refused("Something has changed since this preview. Look at it again, then confirm.");
    for (const [employeeId, mine] of p.entries) await writeEntries(tx, employeeId, mine, { importId: id, createdById: actor.id });
    const now = new Map([...(await leaveOf(tx, ids, v.today))].map(([who, l]) => [who, balanceOn(l.person, l.entries, p.on)]));
    const cells = p.lines.flatMap((l) => l.cells.map((c) => ({ ...c, id: l.employeeId! })));
    const totals = p.totals.map((t) => ({
      ...t,
      here: cells.filter((c) => c.typeId === t.typeId).reduce((n, c) => n + (now.get(c.id)!.get(t.typeId) ?? 0), 0),
    }));
    if (totals.some((t) => t.here !== t.file)) throw new Refused("The totals here don’t match the file, so nothing was saved.");
    const state: State = { ...b.state, people: ids.length, totals, skipped: p.lines.filter((l) => l.why).map((l) => ({ row: l.row, number: l.number, why: l.why! })) };
    await move(tx, id, "PREVIEW", { status: "DONE", file: null, state: json(state) });
    await log(tx, actor, "confirm", id, { people: ids.length, on: p.on });
  });
}

export async function cancelOpening(actor: Actor, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const b = await at(id, ["MATCH", "PREVIEW"], tx);
    await tx.importBatch.delete({ where: { id: b.id }, select: { id: true } });
    await log(tx, actor, "cancel", id, {});
  });
}

/** Takes the balances out again, until someone has used them or HR changed something on top. */
export async function undoOpening(v: Viewer, actor: Actor, id: string): Promise<void> {
  await at(id, ["DONE"]);
  const ids = [...new Set((await prisma.leaveEntry.findMany({ where: { importId: id }, select: { employeeId: true } })).map((e) => e.employeeId))];
  await leaveWrite(ids, async (tx) => {
    const b = await at(id, ["DONE"], tx);
    const rows = await tx.leaveEntry.findMany({ where: { importId: id }, select: { employeeId: true, typeId: true, createdAt: true } });
    if (rows.some((r) => v.selves.includes(r.employeeId))) throw new Refused("This import set your own balance, so someone else has to undo it.");
    const key = (e: { employeeId: string; typeId: string }) => `${e.employeeId} ${e.typeId}`, since = new Map(rows.map((r) => [key(r), r.createdAt]));
    const later = await tx.leaveEntry.findMany({ where: { employeeId: { in: ids }, importId: null, OR: [{ requestId: { not: null } }, { createdById: { not: null } }] }, select: { employeeId: true, typeId: true, amount: true, createdAt: true, requestId: true } });
    // Leave that was taken and wholly given back leaves nothing behind.
    const used = [...Map.groupBy(later.filter((e) => e.createdAt > (since.get(key(e)) ?? e.createdAt)), (e) => `${key(e)} ${e.requestId}`).values()].filter((same) => !same[0].requestId || same.reduce((n, e) => n + e.amount, 0) !== 0);
    if (used.length) throw new Refused(`This import can no longer be undone: ${new Set(used.map((u) => u[0].employeeId)).size === 1 ? "one person has" : "people have"} used these days, or HR changed them.`, [...new Set(used.map((u) => u[0].employeeId))]);
    await tx.leaveEntry.deleteMany({ where: { importId: id } });
    await move(tx, id, "DONE", { status: "UNDONE", state: json({ ...b.state, skipped: undefined, totals: undefined }) });
    await log(tx, actor, "undo", id, { people: ids.length });
  });
}
