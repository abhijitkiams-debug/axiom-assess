/**
 * One import from upload to check sheet (hrms-foundation, DESIGN-PART-B section 5): MATCH, WORDS, PREVIEW, DONE, and maybe UNDONE.
 * import-read.ts reads the file and import-plan.ts decides what it would do; this keeps the steps and saves the plan, all of it or none.
 * Who may call these is decided by src/lib/people/access.ts, before.
 */
import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { companyId, prisma } from "../db";
import { open, seal } from "../secrets";
import { readGrid, SheetError, type Sheets } from "../sheets";
import { notUnder, type Viewer } from "./access";
import { checkAdmins, checkAll, checkEmails, followDetails, peopleWrite, Refused, type Actor } from "./changes";
import { KINDS, STATUS_LABEL, toDay, TYPE_LABEL, type Field, type Kind } from "./fields";
import { dayOrder, findHeadings, headingKeys, isSensitive, isValue, KEY_LABEL, matchColumns, parseDay, PRIVATE_KEYS, suggestColumns, TARGETS, type FileKind, type Key, type Match, type Order, type Rec, type Target } from "./import-read";
import { listWords, makePlan, type After, type Here, type Item, type Payload, type Period, type Plan, type Result, type Row, type Vals, type Words } from "./import-plan";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
export type ImportStatus = "MATCH" | "WORDS" | "PREVIEW" | "DONE" | "UNDONE";
type State = { kind: FileKind; name: string; skipped?: string[]; words?: Words; result?: Result; doneAt?: string; checked?: { by: string; at: string } };
type Rules = { columns?: Record<string, string>; words?: Words };

const MAX_ROWS = 5_000;
const MAX_OWN_ROWS = 20_000; // our own export has every past change
const KEEP_DAYS = 7;
const SLOW = 120_000;
const UNFINISHED: ImportStatus[] = ["MATCH", "WORDS", "PREVIEW"];

const json = (x: unknown) => x as Prisma.InputJsonObject;
const sealed = (x: unknown, purpose: string) => Buffer.from(seal(x, purpose));
const unseal = <T>(b: Uint8Array, purpose: string) => open<T>(Buffer.from(b).toString(), purpose);
const log = (db: Db, actor: Actor, action: string, id: string, meta: object) =>
  db.auditLog.create({ data: { actorId: actor.id, action: `employee.import.${action}`, entity: "import", entityId: id, meta: json(meta) } });

/* ------------------------------ The steps ------------------------------ */

/** These have steps of their own: ../leave/opening.ts, ../attendance/device.ts, ../desks/asset-import.ts and ../field/import.ts. */
const APART = ["LEAVE", "MARKS", "ASSETS", "MANDATES", "CANDIDATES"];
export async function loadImport(id: string, db: Db = prisma) {
  if (!isId(id)) return null;
  const b = await db.importBatch.findUnique({ where: { id }, select: { id: true, status: true, state: true, createdById: true, createdAt: true } });
  return b && !APART.includes((b.state as { kind?: string }).kind ?? "") ? { ...b, status: b.status as ImportStatus, state: b.state as unknown as State } : null;
}
export const listImports = async () =>
  (await prisma.importBatch.findMany({ where: { NOT: APART.map((equals) => ({ state: { path: ["kind"], equals } })) }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, status: true, state: true, createdById: true, createdAt: true } })).map((b) => ({ ...b, status: b.status as ImportStatus, state: b.state as unknown as State }));

const OVER = "This import has moved on. Reload the page.";
async function at(id: string, steps: ImportStatus[], db: Db = prisma) {
  const b = await loadImport(id, db);
  if (!b || !steps.includes(b.status)) throw new Refused(OVER);
  return b;
}
async function fileOf<T>(id: string, db: Db = prisma): Promise<T> {
  const b = await db.importBatch.findUniqueOrThrow({ where: { id }, select: { file: true } });
  if (!b.file) throw new Refused(OVER);
  return unseal<T>(b.file, `import:${id}`);
}
async function move(id: string, from: ImportStatus[], data: Prisma.ImportBatchUpdateManyMutationInput, db: Db = prisma) {
  if (!(await db.importBatch.updateMany({ where: { id, status: { in: from } }, data })).count) throw new Refused(OVER);
}

/** Reads the file and keeps it sealed. Our own export needs no matching and goes straight to the preview. */
export async function startImport(actor: Actor, file: Buffer | File, name: string, kind: FileKind): Promise<string> {
  const sheets = await readGrid(file, name, { maxRows: MAX_OWN_ROWS });
  const own = ownExport(sheets);
  if (sheets.some((s) => s.rows.length > (own && s.name !== OWN.people ? MAX_OWN_ROWS : MAX_ROWS + 1))) throw new SheetError(`Too many rows (maximum ${MAX_ROWS}). Split the file and import the parts one after another.`);
  const id = randomUUID();
  const state: State = { kind: own ? "PEOPLE" : kind, name: name.slice(0, 120), ...(own ? { skipped: [], words: {} } : {}) };
  await prisma.$transaction(async (tx) => {
    await tx.importBatch.create({ data: { id, status: own ? "PREVIEW" : "MATCH", file: sealed(own ?? sheets, `import:${id}`), state: json(state), createdById: actor.id }, select: { id: true } });
    await log(tx, actor, "start", id, { kind: state.kind });
  });
  return id;
}

const rulesOf = async (kind: FileKind) => ((await prisma.importMapping.findFirst({ where: { name: kind } }))?.rules ?? {}) as Rules;
async function remember(kind: FileKind, change: Rules) {
  const was = await rulesOf(kind);
  const words = { ...was.words };
  for (const [f, w] of Object.entries(change.words ?? {}) as [Field, Record<string, string>][]) words[f] = Object.fromEntries(Object.entries({ ...words[f], ...w }).filter(([, choice]) => choice)); // "" is for one file only
  const rules = json({ columns: { ...was.columns, ...change.columns }, words });
  await prisma.importMapping.upsert({ where: { companyId_name: { companyId: companyId(), name: kind } }, create: { name: kind, rules }, update: { rules }, select: { id: true } });
}

/** What HR sees to match columns: headings, a few values of each, and what we suggest. Values of pay, bank and ID columns are left out. */
export async function matchView(id: string, choice?: { sheet: number; row: number }) {
  const { state } = await at(id, ["MATCH"]);
  const sheets = await fileOf<Sheets>(id);
  const found = findHeadings(sheets, state.kind);
  const sheet = choice && sheets[choice.sheet] ? choice.sheet : found.sheet;
  const rows = sheets[sheet].rows;
  const row = choice && rows.some((r) => r.row === choice.row) ? choice.row : sheet === found.sheet ? found.row : rows[0].row;
  const headings = rows.find((r) => r.row === row)!.cells;
  const data = rows.filter((r) => r.row > row).map((r) => r.cells);
  const columns = suggestColumns(headings, state.kind, (await rulesOf(state.kind)).columns, data);
  return {
    kind: state.kind, sheet, row, headings, columns, rows: data.length,
    sheets: sheets.map((s) => ({ name: s.name, first: s.rows.slice(0, 20).map((r) => ({ row: r.row, text: r.cells.filter((c, i) => c && !isSensitive(headings[i] ?? "")).slice(0, 4).join(" · ").slice(0, 80) })) })),
    sensitive: headings.map(isSensitive),
    samples: headings.map((h, i) => (isSensitive(h) ? [] : [...new Set(data.map((r) => (r[i] ?? "").slice(0, 60)).filter(Boolean))].slice(0, 3))),
    order: dayOrder(columns.flatMap((t, i) => (t && ["joinedOn", "noticeFrom", "lastDay", "birthDate", "startsOn"].includes(t) ? data.map((r) => r[i] ?? "") : []))),
  };
}

/** Keeps the matched columns and lets go of the rest of the file, for good (FR-B21). */
export async function matchImport(actor: Actor, id: string, x: { sheet: number; row: number; columns: (Target | null)[]; order: Order | null; same: Match["same"] }) {
  const { state } = await at(id, ["MATCH"]);
  const rows = (await fileOf<Sheets>(id))[x.sheet]?.rows;
  const headings = rows?.find((r) => r.row === x.row)?.cells;
  if (!headings) throw new Refused(OVER);
  const columns = headings.map((_, i) => TARGETS[state.kind].find((t) => t === x.columns[i]) ?? null);
  const { rows: recs, skipped } = matchColumns(rows, x.row, { kind: state.kind, columns, order: x.order, same: x.same, today: actor.today });
  const people = state.kind === "PEOPLE";
  const payload: Payload = { own: false, people: people ? recs : [], history: people ? [] : recs, earlier: [], structure: [] };
  await move(id, ["MATCH"], { status: "WORDS", file: sealed(payload, `import:${id}`), state: json({ ...state, skipped }) });
  await remember(state.kind, { columns: Object.fromEntries(headingKeys(headings).map((k, i) => [k, columns[i] ?? ""]).filter(([k]) => !isValue(k))) });
}

const itemsHere = async (db: Db = prisma): Promise<Item[]> =>
  (await db.orgItem.findMany({ orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, kind: true, name: true, code: true, retiredOn: true } })).map((i) => ({ ...i, retiredOn: i.retiredOn && toDay(i.retiredOn) }));

/** Every word in the file for a list we keep, and what we take it to mean. */
export async function wordsView(id: string) {
  const { state } = await at(id, ["WORDS", "PREVIEW"]);
  return listWords(await fileOf<Payload>(id), await itemsHere(), state.words ?? (await rulesOf(state.kind)).words ?? {});
}

/** What HR chose for each word. "" takes a remembered choice back; "new" creates the item, and is never remembered. */
export async function saveWords(actor: Actor, id: string, words: Words) {
  const { state } = await at(id, ["WORDS", "PREVIEW"]);
  const saved = (await rulesOf(state.kind)).words ?? {};
  const [all, keep]: [Words, Words] = [{ ...saved }, {}];
  const items = await itemsHere();
  const real = (field: Field | "status", c: string) =>
    c === "" || (field === "status" ? Object.hasOwn(STATUS_LABEL, c) : field === "EMPLOYMENT_TYPE" ? Object.hasOwn(TYPE_LABEL, c) : c === "new" || items.some((i) => i.id === c && i.kind === field));
  for (const { field, word, value } of listWords(await fileOf<Payload>(id), items, {})) {
    const key = word.trim().toLowerCase();
    const choice = Object.hasOwn(words[field] ?? {}, key) ? words[field]![key] : undefined;
    if (typeof choice !== "string" || !real(field, choice)) continue;
    // A word nobody knows yet stays open, so that it is found once it is set up here. "" is for one we know and HR skips.
    const { [key]: _, ...others } = all[field] ?? {};
    all[field] = choice || value ? { ...others, [key]: choice } : others;
    if (choice !== "new") keep[field] = { ...keep[field], [key]: choice };
  }
  await move(id, ["WORDS", "PREVIEW"], { status: "PREVIEW", state: json({ ...state, words: all }) });
  await remember(state.kind, { words: keep });
}

/* ------------------------------ Preview ------------------------------ */

const day = (d: Date | null) => d && toDay(d);
const openImported = (id: string, token: string | null) => (token ? open<Vals>(token, `imported:${id}`) : null);

async function peopleHere(db: Db): Promise<(Here & { token: string | null })[]> {
  const all = await db.employee.findMany({
    orderBy: { number: "asc" },
    select: {
      id: true, number: true, name: true, workEmail: true, version: true, knownFrom: true, imported: true,
      periods: { orderBy: { joinedOn: "asc" }, select: { id: true, joinedOn: true, noticeFrom: true, lastDay: true, reason: true } },
      changes: { where: { current: true }, orderBy: { startsOn: "asc" }, select: { id: true, field: true, itemId: true, managerId: true, employmentType: true, startsOn: true } },
      private: { omit: { employeeId: true, updatedAt: true, companyId: true, more: true } },
    },
  });
  return all.map(({ imported, changes, private: priv, ...p }) => ({
    ...p, token: imported, imported: openImported(p.id, imported), knownFrom: day(p.knownFrom),
    periods: p.periods.map((x) => ({ ...x, joinedOn: toDay(x.joinedOn), noticeFrom: day(x.noticeFrom), lastDay: day(x.lastDay) })),
    rows: changes.map((c) => ({ id: c.id, field: c.field, value: c.itemId ?? c.managerId ?? c.employmentType, startsOn: toDay(c.startsOn) })),
    priv: priv ? { ...priv, birthDate: day(priv.birthDate) } : {},
  }));
}

/** What the file would do to the records as they are now, and a fingerprint of it. */
async function planner(v: Viewer, id: string, state: State, db: Db) {
  const [payload, items, people] = [await fileOf<Payload>(id, db), await itemsHere(db), await peopleHere(db)];
  const plan = (take: string[]) => makePlan({ kind: state.kind, payload, items, people, words: state.words ?? {}, take: new Set(take), selves: v.selves, today: v.today });
  const first = plan([]);
  const digest = createHash("sha256").update(JSON.stringify([v.today, first.lines, first.missing, first.creates])).digest("hex");
  return { first, plan, digest, tokens: new Map(people.map((p) => [p.id, p.token])) };
}

export async function previewImport(v: Viewer, id: string) {
  const { state } = await at(id, ["PREVIEW"]);
  const { first: p, digest } = await planner(v, id, state, prisma);
  return { digest, lines: p.lines, missing: p.missing, creates: p.creates.map((c) => ({ kind: c.kind, name: c.name })), skipped: state.skipped ?? [] };
}

/* ------------------------------ Confirm ------------------------------ */

type Before = Pick<Here, "version" | "name" | "workEmail" | "knownFrom" | "priv"> & { id: string; hadPriv: boolean; periods: Period[] };
/** What undoing needs. `versions`: the records as the import left them. */
type Undo = {
  versions: [string, number][]; created: string[]; items: string[]; rows: string[]; corrected: string[]; periods: string[];
  before: Before[]; remembered: { id: string; was: string | null; now: string }[];
};

const chunks = <T>(all: T[], n = 1_000) => Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.slice(i * n, (i + 1) * n));
const date = (d: string | null | undefined) => (d ? new Date(d) : null);
const periodData = (p: Period) => ({ joinedOn: new Date(p.joinedOn), noticeFrom: date(p.noticeFrom), lastDay: date(p.lastDay), reason: p.reason });
const privData = (p: Here["priv"]) => ({ ...Object.fromEntries(PRIVATE_KEYS.map((k) => [k, p[k] ?? null])), birthDate: date(p.birthDate) });

/** Saves what the preview showed. `take`: the changes made in both places where HR chose the file's value. */
export function confirmImport(v: Viewer, actor: Actor, id: string, x: { digest: string; take: string[] }): Promise<void> {
  return peopleWrite(async (tx) => {
    const { state } = await at(id, ["PREVIEW"], tx);
    const { first, plan, digest, tokens } = await planner(v, id, state, tx);
    if (digest !== x.digest) throw new Refused("Something has changed since this preview, here or in the matches. Look at it again, then confirm.");
    if (first.lines.every((l) => l.state === "problem")) throw new Refused("Every row has a problem, so there is nothing to import.");
    const p = x.take.length ? plan(x.take) : first;
    const problem = p.lines.find((l, i) => l.state === "problem" && first.lines[i].state !== "problem");
    if (problem) throw new Refused(`Row ${problem.row} cannot take the file’s value: ${problem.why.join(" ")}`);
    for (const r of p.after.flatMap((a) => (a.touched ? a.rows : []))) if (r.fresh && r.field === "MANAGER") notUnder(v, r.value);
    // Nor does it end anybody's work: a resignation waits for HR's answer (ADR-016, D2).
    const ends = (x: Period) => `${x.noticeFrom} ${x.lastDay}`;
    const ended = v.staff ? p.after.filter((a) => a.touched && a.here?.periods.some((was, i) => ends(was) !== ends(a.periods[i]))).map((a) => a.id) : [];
    if (ended.length) throw new Refused("A file can’t change when someone who is already here leaves. Do that under Exits, or ask HR or a Company Admin:", ended);
    const undo = await save(tx, actor, id, p, tokens);
    await move(id, ["PREVIEW"], { status: "DONE", file: null, undo: sealed(undo, `undo:${id}`), state: json({ ...state, result: p.result, doneAt: new Date().toISOString() }) }, tx);
    await log(tx, actor, "confirm", id, p.result.counts);
  }, SLOW);
}

async function save(tx: Tx, actor: Actor, importId: string, p: Plan, tokens: Map<string, string | null>): Promise<Undo> {
  // The plan names what does not exist yet "new:…"; from here on everything has its own id.
  const people = p.after.filter((a) => a.touched);
  const ids = new Map([...p.creates.map((c) => c.id), ...people.filter((a) => !a.here).map((a) => a.id)].map((k) => [k, randomUUID() as string]));
  const real = (x: string) => ids.get(x) ?? x;
  const undo: Undo = { versions: [], created: [], items: [], rows: [], corrected: [], periods: [], before: [], remembered: [] };

  await tx.orgItem.createMany({ data: p.creates.map((c) => ({ id: real(c.id), kind: c.kind, name: c.name, code: c.code, retiredOn: date(c.retiredOn) })) });
  for (const c of p.creates) if (c.inside) await tx.orgItem.update({ where: { id: real(c.id) }, data: { parentId: real(c.inside) }, select: { id: true } });
  await tx.auditLog.createMany({ data: p.creates.map((c) => ({ actorId: actor.id, action: "structure.add", entity: "structure", entityId: real(c.id), meta: { kind: c.kind, name: c.name, import: importId } })) });
  undo.items = p.creates.map((c) => real(c.id));

  // What the file said, kept to compare the next file with.
  const imported = (a: After) => {
    if (!a.remember) return undefined;
    const now: Vals = { ...a.here?.imported, ...Object.fromEntries(Object.entries(a.remember).map(([k, x]) => [k, x && real(x)])) };
    return a.here && isDeepStrictEqual(now, a.here.imported) ? undefined : seal(now, `imported:${real(a.id)}`);
  };

  const created = people.filter((a) => !a.here);
  for (const some of chunks(created)) {
    await tx.employee.createMany({ data: some.map((a) => ({ id: real(a.id), number: a.number, name: a.name, workEmail: a.workEmail, knownFrom: date(a.knownFrom), importId, imported: imported(a) })) });
    await tx.employmentPeriod.createMany({ data: some.flatMap((a) => a.periods.map((x) => ({ employeeId: real(a.id), ...periodData(x) }))) });
    await tx.employeePrivate.createMany({ data: some.filter((a) => Object.values(a.priv).some(Boolean)).map((a) => ({ employeeId: real(a.id), ...privData(a.priv) })) });
  }
  undo.created = created.map((a) => real(a.id));
  undo.versions = created.map((a) => [real(a.id), 1]);

  for (const a of people) if (a.here) {
    const h = a.here;
    const { count } = await tx.employee.updateMany({ where: { id: a.id, version: h.version }, data: { name: a.name, workEmail: a.workEmail, knownFrom: date(a.knownFrom), version: { increment: 1 } } });
    if (!count) throw new Refused("Something has changed since this preview. Look at it again, then confirm.");
    undo.versions.push([a.id, h.version + 1]);
    undo.before.push({ id: a.id, version: h.version, name: h.name, workEmail: h.workEmail, knownFrom: h.knownFrom, priv: h.priv, hadPriv: Object.keys(h.priv).length > 0, periods: h.periods });
    for (const x of a.periods) {
      if (!x.id) {
        const id = randomUUID();
        await tx.employmentPeriod.create({ data: { id, employeeId: a.id, ...periodData(x) }, select: { id: true } });
        undo.periods.push(id);
      } else if (!isDeepStrictEqual(x, h.periods.find((y) => y.id === x.id))) await tx.employmentPeriod.update({ where: { id: x.id }, data: periodData(x), select: { id: true } });
    }
    if (!isDeepStrictEqual(a.priv, h.priv)) await tx.employeePrivate.upsert({ where: { employeeId: a.id }, create: { employeeId: a.id, ...privData(a.priv) }, update: privData(a.priv), select: { employeeId: true } });
  }
  for (const a of p.after) if (a.here) {
    const now = imported(a);
    if (!now) continue;
    await tx.employee.update({ where: { id: a.id }, data: { imported: now }, select: { id: true } });
    undo.remembered.push({ id: a.id, was: tokens.get(a.id) ?? null, now });
  }

  const rows = people.flatMap((a) => a.rows.filter((r) => r.fresh).map((r) => ({ id: randomUUID(), ...rowData(real(a.id), { ...r, value: r.value && real(r.value) }), createdById: actor.id })));
  for (const some of chunks(rows)) await tx.employmentChange.createMany({ data: some });
  undo.rows = rows.map((r) => r.id);
  undo.corrected = rows.flatMap((r) => r.correctsId ?? []);

  await followDetails(tx, people.map((a) => real(a.id)));
  await checkAll(tx, actor, people.map((a) => real(a.id)), actor.today);
  await checkAdmins(tx, actor, people.map((a) => real(a.id)));
  for (const some of chunks(people)) await tx.auditLog.createMany({ data: some.map((a) => ({ actorId: actor.id, action: "employee.import", entity: "employee", entityId: real(a.id), meta: json({ import: importId, number: a.number, ...(a.here ? changed(a, a.here) : { new: true }) }) })) });
  return undo;
}

const rowData = (employeeId: string, r: Row) => ({
  employeeId, field: r.field, startsOn: new Date(r.startsOn), reason: r.reason ?? "", correctsId: r.correctsId,
  itemId: r.field === "MANAGER" || r.field === "EMPLOYMENT_TYPE" ? null : r.value, managerId: r.field === "MANAGER" ? r.value : null,
  employmentType: r.field === "EMPLOYMENT_TYPE" ? (r.value as "PERMANENT" | null) : null,
});
/** For the audit log: names and dates have no history of their own, so old and new are kept; private details by name only. */
function changed(a: After, h: Here) {
  const [now, was] = [a.periods[a.periods.length - 1], h.periods[h.periods.length - 1]];
  const pairs = [["name", h.name, a.name], ["workEmail", h.workEmail, a.workEmail], ["joinedOn", was.joinedOn, now.joinedOn], ["noticeFrom", was.noticeFrom, now.noticeFrom], ["lastDay", was.lastDay, now.lastDay]] as const;
  return {
    fields: [...new Set([...a.rows.filter((r) => r.fresh).map((r) => r.field as string), ...PRIVATE_KEYS.filter((k) => (a.priv[k] ?? null) !== (h.priv[k] ?? null))])],
    changed: Object.fromEntries(pairs.filter(([, x, y]) => x !== y).map(([k, x, y]) => [k, [x, y]])),
  };
}

/* ------------------------------ Undo, cancel, check, clear away ------------------------------ */

/** Puts everything back as it was, until someone has changed one of the records it touched (FR-B13). */
export function undoImport(v: Viewer, actor: Actor, id: string): Promise<void> {
  return peopleWrite(async (tx) => {
    const { state, createdById } = await at(id, ["DONE"], tx);
    // What others changed, such as who reports to whom, a company-made role doesn't bring back.
    if (v.staff && !(await tx.auditLog.count({ where: { action: "employee.import.confirm", entityId: id, actorId: actor.id } }))) throw new Refused("Somebody else brought this in, so they, HR or a Company Admin has to undo it.");
    const kept = await tx.importBatch.findUniqueOrThrow({ where: { id }, select: { undo: true } });
    const u = unseal<Undo>(kept.undo!, `undo:${id}`);
    // Nobody changes their own record (BR-5), except to take out again what they brought in themselves.
    if (u.versions.some(([x]) => v.selves.includes(x) && !(createdById === actor.id && u.created.includes(x)))) throw new Refused("This import changed your own record, so someone else has to undo it.");
    const now = new Map((await tx.employee.findMany({ where: { id: { in: u.versions.map(([x]) => x) } }, select: { id: true, version: true } })).map((e) => [e.id, e.version]));
    const moved = u.versions.filter(([x, version]) => now.get(x) !== version).map(([x]) => x);
    if (moved.length) throw new Refused(`This import can no longer be undone: ${moved.length === 1 ? "one record has" : `${moved.length} records have`} been changed since.`, moved);
    const leaning = await tx.employmentChange.findMany({ where: { managerId: { in: u.created }, employeeId: { notIn: u.created }, id: { notIn: u.rows } }, distinct: ["employeeId"], select: { employeeId: true } });
    if (leaning.length) throw new Refused("This import can no longer be undone: people have been changed since to report to someone it added.", leaning.map((r) => r.employeeId));
    if (await tx.offerVersion.count({ where: { managerId: { in: u.created } } })) throw new Refused("This import can no longer be undone: an offer names someone it added as the manager.");
    if (await tx.joiningTask.count({ where: { ownerId: { in: u.created } } })) throw new Refused("This import can no longer be undone: a joining task belongs to someone it added.");
    // A probation that started by itself goes with them; an exit, a letter, a view or a decision does not.
    const theirs = { OR: [{ employeeId: { in: u.created } }, { id: { in: u.periods } }] };
    if ((await tx.exit.count({ where: { period: theirs } })) || (await tx.employeeFile.count({ where: { employeeId: { in: u.created } } })) || (await tx.exitTask.count({ where: { ownerId: { in: u.created } } }))
      || (await tx.probation.count({ where: { period: theirs, OR: [{ viewById: { not: null } }, { decidedById: { not: null } }, { reason: { not: null } }] } }))) throw new Refused("This import can no longer be undone: someone it added has a probation or an exit that was worked on.");
    // What Axiom gave them by policy goes with them; what a person did does not.
    if ((await tx.leaveRequest.count({ where: { employeeId: { in: u.created } } })) || (await tx.leaveEntry.count({ where: { employeeId: { in: u.created }, OR: [{ createdById: { not: null } }, { importId: { not: null } }] } }))) throw new Refused("This import can no longer be undone: someone it added has leave recorded.");
    const marked = { where: { employeeId: { in: u.created } } };
    if ((await tx.mark.count(marked)) || (await tx.dayFix.count(marked)) || (await tx.sheetDay.count(marked)) || (await tx.rosterDay.count(marked)) || (await tx.overtime.count(marked))) throw new Refused("This import can no longer be undone: someone it added has attendance recorded.");
    if ((await tx.policyAcceptance.count({ where: { period: theirs } })) || (await tx.letterRequest.count(marked))) throw new Refused("This import can no longer be undone: someone it added has accepted a policy or asked for a letter.");
    if (await tx.assetEntry.count({ where: { holderId: { in: u.created } } })) throw new Refused("This import can no longer be undone: someone it added has or had an item.");
    if ((await tx.employeeProfile.count(marked)) || (await tx.employeeIdentity.count(marked))) throw new Refused("This import can no longer be undone: someone it added has filled in their profile or agreed to give papers.");
    const them = { in: u.created };
    if ((await tx.helpQuestion.count({ where: { OR: [{ askerId: them }, { answererId: them }] } })) || (await tx.helpEntry.count({ where: { toId: them } }))) throw new Refused("This import can no longer be undone: someone it added has a part in a question for a desk.");
    if (await tx.deskMember.count(marked)) throw new Refused("This import can no longer be undone: someone it added is on a desk.");

    // A corrected row cannot be switched on again, so it is written back as it was, after the ones it corrected itself.
    await tx.employmentChange.deleteMany({ where: { OR: [{ id: { in: u.rows } }, { employeeId: { in: u.created } }] } });
    const back = [];
    for (let next = u.corrected; next.length;) {
      const some = await tx.employmentChange.findMany({ where: { id: { in: next } } });
      back.unshift(...some);
      next = some.flatMap((r) => r.correctsId ?? []);
    }
    await tx.employmentChange.deleteMany({ where: { id: { in: back.map((r) => r.id) } } });
    for (const r of back) await tx.employmentChange.create({ data: { ...r, current: true }, select: { id: true } });

    await tx.employmentPeriod.deleteMany({ where: { id: { in: u.periods } } });
    for (const b of u.before) {
      await tx.employee.update({ where: { id: b.id }, data: { name: b.name, workEmail: b.workEmail, knownFrom: date(b.knownFrom), version: { increment: 1 } }, select: { id: true } });
      for (const x of b.periods) await tx.employmentPeriod.update({ where: { id: x.id }, data: periodData(x), select: { id: true } });
      if (b.hadPriv) await tx.employeePrivate.update({ where: { employeeId: b.id }, data: privData(b.priv), select: { employeeId: true } });
      else await tx.employeePrivate.deleteMany({ where: { employeeId: b.id } });
    }
    for (const r of u.remembered) await tx.employee.updateMany({ where: { id: r.id, imported: r.now }, data: { imported: r.was } });
    await tx.employee.deleteMany({ where: { id: { in: u.created } } });

    // What was right then may not be now: someone new has the old email, or the old manager reports to them.
    const restored = u.before.map((b) => b.id);
    await followDetails(tx, restored);
    try { await checkAll(tx, actor, restored, actor.today); await checkEmails(tx, actor, restored); await checkAdmins(tx, actor, restored); } catch (e) {
      throw e instanceof Refused ? new Refused(`This import can no longer be undone, because of changes made since. ${e.message}`, e.people) : e;
    }
    // These records are as the import before this one left them, so that one can still be undone.
    const was = new Map(u.before.map((b) => [b.id, b.version]));
    for (const b of await tx.importBatch.findMany({ where: { id: { not: id }, status: "DONE", undo: { not: null } }, select: { id: true, undo: true } })) {
      const other = unseal<Undo>(b.undo!, `undo:${b.id}`);
      const versions = other.versions.map(([x, version]): [string, number] => [x, was.get(x) === version ? now.get(x)! + 1 : version]);
      if (!isDeepStrictEqual(versions, other.versions)) await tx.importBatch.update({ where: { id: b.id }, data: { undo: sealed({ ...other, versions }, `undo:${b.id}`) }, select: { id: true } });
    }

    // Structure it added goes too, unless something uses it by now.
    const chosen = (await tx.employeeAccess.findMany({ select: { entityIds: true, locationIds: true } })).flatMap((a) => [...a.entityIds, ...a.locationIds]);
    while ((await tx.orgItem.deleteMany({ where: { id: { in: u.items, notIn: chosen }, changes: { none: {} }, children: { none: {} }, offerEntity: { none: {} }, offerLocation: { none: {} }, offerDepartment: { none: {} }, offerGrade: { none: {} }, offerDesignation: { none: {} }, offerCostCentre: { none: {} }, openingEntity: { none: {} }, openingLocation: { none: {} }, openingDepartment: { none: {} }, holidays: { none: {} }, sheets: { none: {} }, desks: { none: {} }, assets: { none: {} } } })).count);

    await tx.auditLog.createMany({ data: u.versions.map(([entityId]) => ({ actorId: actor.id, action: "employee.import.undone", entity: "employee", entityId, meta: { import: id } })) });
    await move(id, ["DONE"], { status: "UNDONE", undo: null, state: json(state) }, tx);
    await log(tx, actor, "undo", id, { people: u.versions.length });
  }, SLOW);
}

export async function cancelImport(actor: Actor, id: string) {
  await prisma.$transaction(async (tx) => {
    if (!(await tx.importBatch.deleteMany({ where: { id, status: { in: UNFINISHED } } })).count) throw new Refused(OVER);
    await log(tx, actor, "cancel", id, {});
  });
}

export async function markChecked(actor: Actor, id: string) {
  await prisma.$transaction(async (tx) => {
    const { state } = await at(id, ["DONE"], tx);
    await move(id, ["DONE"], { state: json({ ...state, checked: { by: actor.id, at: new Date().toISOString() } }) }, tx);
    await log(tx, actor, "checked", id, {});
  });
}

/** Files nobody confirmed or cancelled go after 7 days (FR-B21). Run hourly by retention-server.ts. */
export const purgeImports = (now = new Date()) => prisma.importBatch.deleteMany({ where: { status: { in: UNFINISHED }, createdAt: { lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) } } });

/* ------------------------------ Our own export (export.ts) ------------------------------ */

export const OWN = { people: "Employees", earlier: "Earlier employment", history: "Past changes", structure: "Structure" };
export const EARLIER_KEYS: Key[] = ["number", "joinedOn", "noticeFrom", "lastDay", "leavingReason"];
export const STRUCTURE_HEAD = ["Kind", "Name", "Code", "Inside", "Retired on"];

/** Our export says so by its sheets and headings. Null for any other file. */
function ownExport(sheets: Sheets): Payload | null {
  const rows = (name: string) => sheets.find((s) => s.name === name)?.rows ?? [];
  const head = rows(OWN.people)[0]?.cells ?? [];
  if (!head.includes(KEY_LABEL.knownFrom) || Object.values(OWN).some((n) => !rows(n).length)) return null;
  const targets = (cells: string[]) => cells.map((h) => (Object.keys(KEY_LABEL) as Target[]).find((k) => KEY_LABEL[k] === h) ?? null);
  const read = (name: string, kind: FileKind): Rec[] => {
    const all = rows(name);
    // The last-day column of a birth date never matters here: every date in our export is written in full.
    return all.length < 2 ? [] : matchColumns(all, all[0].row, { kind, columns: targets(all[0].cells), order: null, same: {}, today: toDay(new Date()) }).rows;
  };
  const [first, ...earlier] = rows(OWN.earlier);
  const keys = targets(first.cells) as (Key | null)[];
  const people = read(OWN.people, "PEOPLE");
  if (!people.length) throw new SheetError("There are no employees in this file.");
  return {
    own: true, people, history: read(OWN.history, "HISTORY"),
    earlier: earlier.map((r) => ({ row: r.row, bad: [], cells: Object.fromEntries(keys.flatMap((k, i) => (k ? [[k, k === "number" || k === "leavingReason" ? r.cells[i] ?? "" : parseDay(r.cells[i] ?? "", null) ?? ""]] : []))) })),
    structure: rows(OWN.structure).slice(1).map(({ cells: [label, name = "", code = "", inside = "", retiredOn = ""] }) => ({ kind: KINDS.find((k: Kind) => KEY_LABEL[k] === label) ?? "", name, code, inside, retiredOn })),
  };
}
