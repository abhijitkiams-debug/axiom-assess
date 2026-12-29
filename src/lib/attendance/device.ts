/**
 * Marks from an attendance device's file (time-and-exit FR-C5): upload, match the columns, look it over, confirm. The same steps, storage and
 * sealing as the other importers (people/import.ts, leave/opening.ts), as a kind of its own. A mark is known by its person and time, so the same
 * file twice adds nothing. Marks are never taken out again; a wrong one is put right by a correction. The caller checks that the viewer sees everyone.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { companyZone, type Viewer } from "../people/access";
import { Refused, type Actor, type Tx } from "../people/changes";
import type { Day } from "../people/fields";
import type { ImportStatus } from "../people/import";
import { dayOrder, isSensitive, parseDay, suggestColumns, type Order } from "../people/import-read";
import { open, seal } from "../secrets";
import { readGrid, SheetError, type SheetRow } from "../sheets";
import { timelines } from "../time/timeline";
import { byDay, instant, wallClock, type Way } from "./day";

/** at: date and time in one column. in, out: a column each. */
export const COLUMNS = { number: "Employee number", at: "Date and time", date: "Date", time: "Time", way: "In or Out", in: "Time in", out: "Time out" } as const;
export type Column = keyof typeof COLUMNS | "";
export type Left = { number: string; name: string; rows: number; why: string };
type Counted = { add: number; known: number; unsaid: number; from: Day | null; to: Day | null; left: Left[] };
type State = { kind: "MARKS"; name: string; people?: number } & Partial<Counted>;
type Read = { headings: string[]; rows: SheetRow[] };
/** `at`: seconds on the company's clock since 1970, or null when it can't be read. */
type Line = { number: string; at: number | null; way: Way };

const MAX_ROWS = 60_000; // a month of 1,000 people marking twice a day; the 5 MB limit comes soon after
const LEFT_KEPT = 500;
const OVER = "This import has moved on. Reload the page.";
const json = (x: unknown) => x as Prisma.InputJsonObject;
const sealed = (x: unknown, id: string) => Buffer.from(seal(x, `import:${id}`));
const log = (tx: Tx, actor: Actor, what: string, id: string, meta: object) => tx.auditLog.create({ data: { actorId: actor.id, action: `attendance.file.${what}`, entity: "import", entityId: id, meta: json(meta) } });

/* ------------------------------ Reading ------------------------------ */

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const WAYS = { IN: "in i checkin cin entry punchin clockin login", OUT: "out o checkout cout exit punchout clockout logout" };
/** Only what plainly says so. A device's own number for it is not guessed at: without a word, the first and last marks of the day count. */
const wayOf = (s: string): Way => (["IN", "OUT"] as const).find((w) => WAYS[w].split(" ").includes(squash(s))) ?? null;

/** Seconds after midnight. */
function parseTime(text: string): number | null {
  const s = text.trim().slice(0, 40);
  if (/^0?\.\d+$/.test(s)) return Math.round(Number(s) * 86_400); // a time Excel saved as its number
  const x = /^(\d{1,2})[:.](\d{2})(?:[:.](\d{2})(?:\.\d+)?)?\s*(?:([ap])\.?m\.?)?$/i.exec(s);
  if (!x) return null;
  const hour = Number(x[1]), half = x[4]?.toLowerCase();
  if (Number(x[2]) > 59 || Number(x[3] ?? 0) > 59 || (half ? hour < 1 || hour > 12 : hour > 23)) return null;
  return ((half ? (hour % 12) + (half === "p" ? 12 : 0) : hour) * 60 + Number(x[2])) * 60 + Number(x[3] ?? 0);
}
const seconds = (day: Day | null, time: number | null) => (day && time !== null ? Date.parse(day) / 1000 + time : null);
function parseAt(text: string, order: Order | null): number | null {
  const s = text.trim().slice(0, 60), number = /^(\d{5})(\.\d+)$/.exec(s);
  if (number) return seconds(parseDay(number[1], order), parseTime(number[2]));
  const x = /^(\S+(?: \S+){0,2}?)[T\s,]+(\d{1,2}[:.]\d{2}(?:[:.][\d.]+)?\s*(?:[ap]\.?m\.?)?)$/i.exec(s);
  return x ? seconds(parseDay(x[1], order), parseTime(x[2])) : null;
}

const HEADINGS = {
  number: "userid enrollno enrollmentno acno personid badgeno badgenumber pin id no",
  when: "date time datetime dateandtime punch punchtime punchdate punchdatetime checktime logtime logdate logdatetime timestamp eventtime eventdate recordtime attendancedate",
  way: "direction inout inoutmode state status punchstate punchtype type logtype eventtype mode",
  in: "in intime timein in1 firstin firstpunch checkin checkintime punchin punchintime clockin clockintime entrytime",
  out: "out outtime timeout out1 lastout lastpunch checkout checkouttime punchout punchouttime clockout clockouttime exittime",
};
/** By the headings, and for a date or time by what the column holds. */
function suggest(headings: string[], rows: SheetRow[]): Column[] {
  const out = headings.map((): Column => ""), used = new Set<Column>(), number = suggestColumns(headings, "PEOPLE").indexOf("number");
  const take = (i: number, c: Column) => { if (!used.has(c) && !out[i]) { used.add(c); out[i] = c; } };
  if (number >= 0) take(number, "number");
  headings.forEach((h, i) => {
    if (isSensitive(h)) return;
    const word = squash(h), has = (k: keyof typeof HEADINGS) => HEADINGS[k].split(" ").includes(word), values = rows.slice(0, 200).map((r) => r.cells[i] ?? "").filter(Boolean);
    if (has("number")) take(i, "number");
    else if (has("in")) take(i, "in");
    else if (has("out")) take(i, "out");
    else if (has("way") && values.some(wayOf)) take(i, "way");
    else if (has("when") && values.length) take(i, parseTime(values[0]) !== null ? "time" : (parseAt(values[0], "dmy") ?? parseAt(values[0], "mdy")) !== null ? "at" : "date");
  });
  return out;
}

/* ------------------------------ The steps ------------------------------ */

async function find(id: string, steps?: ImportStatus[], db: Tx | typeof prisma = prisma) {
  const b = isId(id) ? await db.importBatch.findUnique({ where: { id }, select: { id: true, status: true, state: true, file: true } }) : null;
  const state = b?.state as unknown as State | undefined;
  if (!b || state?.kind !== "MARKS") return null;
  if (steps && !steps.includes(b.status as ImportStatus)) throw new Refused(OVER);
  return { id: b.id, status: b.status as ImportStatus, state, read: <T>() => { if (!b.file) throw new Refused(OVER); return open<T>(Buffer.from(b.file).toString(), `import:${b.id}`); } };
}
async function at(id: string, steps: ImportStatus[], db: Tx | typeof prisma = prisma) {
  const b = await find(id, steps, db);
  if (!b) throw new Refused(OVER);
  return b;
}
async function move(tx: Tx, id: string, from: ImportStatus, data: Prisma.ImportBatchUpdateManyMutationInput) {
  if (!(await tx.importBatch.updateMany({ where: { id, status: from }, data })).count) throw new Refused(OVER);
}

export const listFiles = async () =>
  (await prisma.importBatch.findMany({ where: { state: { path: ["kind"], equals: "MARKS" } }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, status: true, state: true, createdAt: true } }))
    .map((b) => ({ ...b, status: b.status as ImportStatus, state: b.state as unknown as State }));

export async function startFile(actor: Actor, file: Buffer | File, name: string): Promise<string> {
  const sheets = await readGrid(file, name, { maxRows: MAX_ROWS });
  // Devices print a title above the table: the headings are the row that looks most like them.
  const [best] = sheets.flatMap(({ rows }) => rows.slice(0, 20).map((r, i) => ({ headings: r.cells, rows: rows.slice(i + 1), found: suggest(r.cells, rows.slice(i + 1, i + 50)).filter(Boolean).length }))).sort((a, b) => b.found - a.found);
  if (!best.rows.length) throw new SheetError("There are no marks in this file.");
  const read: Read = { headings: best.headings, rows: best.rows }, id = randomUUID();
  await prisma.$transaction(async (tx) => {
    await tx.importBatch.create({ data: { id, status: "MATCH", file: sealed(read, id), state: json({ kind: "MARKS", name: name.slice(0, 120) }), createdById: actor.id }, select: { id: true } });
    await log(tx, actor, "start", id, { rows: read.rows.length });
  }, { timeout: 20_000 });
  return id;
}

/** An import at whatever step it is; null when there is none. */
export async function deviceView(id: string) {
  const b = await find(id);
  if (!b) return null;
  const read = b.status === "MATCH" ? b.read<Read>() : { headings: [], rows: [] };
  return {
    ...b.state, id, status: b.status, headings: read.headings, rows: read.rows.length, columns: suggest(read.headings, read.rows),
    samples: read.headings.map((h, i) => (isSensitive(h) ? [] : [...new Set(read.rows.slice(0, 1000).map((r) => (r.cells[i] ?? "").slice(0, 60)).filter(Boolean))].slice(0, 3))),
  };
}

const EMPTY = /^[-–.\s]*$/;
/** Keeps the numbers and times, and lets go of the rest of the file for good. `order`: how its dates are written, where they don't show it. */
export async function matchFile(actor: Actor, id: string, x: { columns: string[]; order: Order }): Promise<void> {
  const used = x.columns.filter(Boolean), has = (c: Column) => used.includes(c), apart = has("in") || has("out");
  if (!has("number")) throw new Refused("Choose the column with the employee number.");
  if (used.some((c) => !Object.hasOwn(COLUMNS, c)) || new Set(used).size < used.length) throw new Refused("Two columns are matched to the same thing.");
  if (!(has("at") || (has("date") && (has("time") || apart)))) throw new Refused("Choose the column with the date and the time, or one for each.");
  await prisma.$transaction(async (tx) => {
    const b = await at(id, ["MATCH"], tx), read = b.read<Read>();
    if (x.columns.some((c, i) => c && isSensitive(read.headings[i] ?? ""))) throw new Refused("A column with pay, bank or ID details can’t be brought in.");
    if (apart ? has("at") || has("time") || has("way") : has("at") && (has("date") || has("time"))) throw new Refused("Choose one way to read the time: one column, or one for the time in and one for the time out.");
    const cell = (r: SheetRow, c: Column) => { const i = x.columns.indexOf(c), s = i < 0 ? "" : (r.cells[i] ?? "").trim(); return EMPTY.test(s) ? "" : s; };
    const found = dayOrder(read.rows.map((r) => cell(r, has("date") ? "date" : "at"))), order = found === "dmy" || found === "mdy" ? found : x.order;
    const lines = read.rows.flatMap((r): Line[] => {
      const number = cell(r, "number"), day = parseDay(cell(r, "date"), order);
      const when = (c: Column) => parseAt(cell(r, c), order) ?? seconds(day, parseTime(cell(r, c)));
      if (!apart) { const c = has("at") ? "at" : "time"; return cell(r, c) ? [{ number, at: when(c), way: wayOf(cell(r, "way")) }] : []; }
      // Many devices write 00:00 for "no punch". Someone who does press at midnight gets a day to settle, not a wrong one.
      const said = (c: Column) => { const s = cell(r, c); return !!s && parseTime(s) !== 0; };
      const came = when("in"), out = when("out");
      if (said("in") && said("out") && came !== null && came === out) return [{ number, at: came, way: null }]; // one punch, in both columns
      const went = came !== null && out !== null && out < came ? out + 86_400 : out; // a night ends on the next day
      return [...(said("in") ? [{ number, at: came, way: "IN" as const }] : []), ...(said("out") ? [{ number, at: went, way: "OUT" as const }] : [])];
    });
    if (!lines.length) throw new Refused("There are no times in these columns.");
    await move(tx, id, "MATCH", { status: "PREVIEW", file: sealed(lines, id) });
  }, { timeout: 20_000 });
}

type New = { employeeId: string; at: Date; way: Way; key: string };
/** What it would add now. */
async function planned(v: Viewer, b: Awaited<ReturnType<typeof at>>, db: Tx | typeof prisma, now: Date) {
  const lines = b.read<Line[]>(), known = new Map((await db.employee.findMany({ where: { number: { in: [...new Set(lines.map((l) => l.number))], mode: "insensitive" } }, select: { id: true, number: true, name: true } })).map((p) => [p.number.toLowerCase(), p]));
  const ids = [...known.values()].map((p) => p.id), clockAt = wallClock(await companyZone(db)), nowAt = clockAt(now) * 60;
  const [{ people }, here] = await Promise.all([timelines(db, ids, v.today), db.mark.findMany({ where: { employeeId: { in: ids }, source: "FILE", at: { gte: new Date((lines.reduce((a, l) => Math.min(a, l.at ?? a), nowAt) - 86_400) * 1000) } }, select: { employeeId: true, key: true } })]);
  const done = new Set(here.map((m) => `${m.employeeId} ${m.key}`)), left = new Map<string, Left>();
  const leave = (number: string, why: string, name = "") => { const k = `${number} ${why}`; left.set(k, { number, name, why, rows: (left.get(k)?.rows ?? 0) + 1 }); };
  const out: Omit<Counted, "left"> & { marks: New[]; people: { id: string; number: string; name: string; marks: number }[] } = { add: 0, known: 0, unsaid: 0, from: null, to: null, marks: [], people: [] };
  for (const [number, mine] of Map.groupBy(lines, (l) => l.number.toLowerCase())) {
    const p = known.get(number);
    if (!p || v.selves.includes(p.id)) { for (const l of mine) leave(l.number, p ? "This is you. Someone else has to bring in your marks." : number ? "No employee has this number." : "No employee number.", p?.name); continue; }
    const good = mine.flatMap((l) => {
      if (l.at !== null && l.at <= nowAt + 300) return [{ at: Math.floor(l.at / 60), second: l.at, way: l.way }];
      leave(p.number, l.at === null ? "The date or time can’t be read." : "This is in the future.", p.name);
      return [];
    });
    const t = people.get(p.id)!, before = out.add;
    for (const [day, marks] of byDay(good, (x) => t.marksBy(x)?.shift ?? null)) for (const m of marks) {
      if (t.marksBy(day)?.way !== "FILE" || !t.here(day)) { leave(p.number, "Doesn’t mark with a device on that day.", p.name); continue; }
      const key = `file:${new Date(m.second * 1000).toISOString().slice(0, 19)}`;
      if (done.has(`${p.id} ${key}`)) { out.known++; continue; }
      done.add(`${p.id} ${key}`);
      out.marks.push({ employeeId: p.id, at: new Date(+instant(m.at, clockAt) + (m.second % 60) * 1000), way: m.way, key });
      out.add++;
      if (!m.way) out.unsaid++;
      if (!out.from || day < out.from) out.from = day;
      if (!out.to || day > out.to) out.to = day;
    }
    if (out.add > before) out.people.push({ ...p, marks: out.add - before });
  }
  out.people.sort((a, b) => a.name.localeCompare(b.name));
  const missed = [...left.values()].sort((a, b) => b.rows - a.rows || (a.number < b.number ? -1 : 1));
  return { ...out, left: missed, digest: createHash("sha256").update(JSON.stringify([out.marks, missed])).digest("hex") };
}

export async function previewFile(v: Viewer, id: string, now = new Date()) {
  const { marks: _, ...p } = await planned(v, await at(id, ["PREVIEW"]), prisma, now);
  return p;
}

/** Saves what the preview showed, all of it or nothing. */
export async function confirmFile(v: Viewer, actor: Actor, id: string, digest: string, now = new Date()): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const b = await at(id, ["PREVIEW"], tx), p = await planned(v, b, tx, now);
    if (p.digest !== digest) throw new Refused("Something has changed since this preview. Look at it again, then confirm.");
    if (!p.add) throw new Refused("There is nothing new in this file.");
    const state: State = { ...b.state, add: p.add, known: p.known, unsaid: p.unsaid, from: p.from, to: p.to, people: p.people.length, left: p.left.slice(0, LEFT_KEPT) };
    await move(tx, id, "PREVIEW", { status: "DONE", file: null, state: json(state) }); // first, so a second click finds it done
    await tx.mark.createMany({ data: p.marks.map((m) => ({ ...m, source: "FILE", receivedAt: now, importId: id })), skipDuplicates: true });
    await log(tx, actor, "confirm", id, { marks: p.add, people: p.people.length, from: p.from, to: p.to });
  }, { timeout: 60_000, maxWait: 10_000 });
}

export async function cancelFile(actor: Actor, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const b = await at(id, ["MATCH", "PREVIEW"], tx);
    await tx.importBatch.delete({ where: { id: b.id }, select: { id: true } });
    await log(tx, actor, "cancel", id, {});
  });
}
