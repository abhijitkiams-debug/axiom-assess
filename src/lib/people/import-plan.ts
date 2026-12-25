/**
 * What an import would do (hrms-foundation, DESIGN-PART-B section 5, steps 3 to 6). Pure: the file and what is here go in, a plan comes out.
 * The preview shows the plan and confirming carries out the same plan, so what HR saw is what is saved.
 * It works out how everyone would stand afterwards, checks the rules on that, takes out the rows that break one, and looks again.
 */
import { z } from "zod";
import { ALWAYS, FIELD_LABEL, FIELDS, isDay, isKind, KINDS, NUMBER_RULE, showDay, STATUS_LABEL, TYPE_LABEL, type Day, type EmploymentType, type Field, type Kind, type Status } from "./fields";
import { KEY_LABEL, NONE, PRIVATE_KEYS, quote, statusWord, typeWord, wordKey, type FileKind, type Key, type Rec } from "./import-read";

export type Vals = Partial<Record<Key, string | null>>;
export type Item = { id: string; kind: Kind; name: string; code: string | null; retiredOn: Day | null };
export type Period = { id?: string; joinedOn: Day; noticeFrom: Day | null; lastDay: Day | null; reason: string | null };
export type Row = { id?: string; field: Field; value: string | null; startsOn: Day; reason?: string; correctsId?: string; fresh?: boolean; line?: Line };
export type Here = {
  id: string; number: string; name: string; workEmail: string | null; version: number; knownFrom: Day | null; periods: Period[]; rows: Row[];
  priv: Partial<Record<(typeof PRIVATE_KEYS)[number], string | null>>; imported: Vals | null;
};
export type StructureRow = { kind: string; name: string; code: string; inside: string; retiredOn: string };
/** What is kept of the file after the columns are matched. `own`: our own export, which carries structure and history too. */
export type Payload = { own: boolean; people: Rec[]; history: Rec[]; earlier: Rec[]; structure: StructureRow[] };
/** The old system's words: an item's id, a type or a status, or "new" to create it. By field, then by wordKey. */
export type Words = Partial<Record<Field | "status", Record<string, string>>>;

export type Change = { id: string; label: string; from: string | null; to: string | null; ask: boolean };
export type Line = { source: "people" | "history"; row: number; number: string; name: string; state: "new" | "changed" | "same" | "problem"; why: string[]; notes: string[]; changes: Change[] };
export type Create = { id: string; kind: Kind; name: string; code: string | null; inside: string | null; retiredOn: Day | null };
/** Someone as they would stand afterwards. */
export type After = { id: string; here?: Here; line?: Line; number: string; name: string; workEmail: string | null; knownFrom: Day | null; periods: Period[]; rows: Row[]; priv: Here["priv"]; touched: boolean; remember?: Vals };
type Labels = (string | null)[];
export type Result = { counts: { created: number; changed: number; same: number; skipped: number }; totals: { name: string; rows: [string, number, number][] }[]; rows: { row?: number; number: string; name: string; why: string; file: Labels | null; here: Labels | null }[] };
export type Plan = { lines: Line[]; missing: { number: string; name: string; status: Status }[]; creates: Create[]; after: After[]; result: Result };

type Input = { kind: FileKind; payload: Payload; items: Item[]; people: Here[]; words: Words; take: Set<string>; selves: string[]; today: Day };

const later = (a: Day, b: Day | null) => (b && b > a ? b : a);
const low = (s: string) => s.trim().toLowerCase();
const isItem = (f: Field): f is Kind => isKind(f);
const last = (p: { periods: Period[] }) => p.periods[p.periods.length - 1];
/** Today, or the nearest day they work here: where a value without a date of its own is put. */
const startOf = (p: Period, today: Day) => (p.joinedOn >= today ? p.joinedOn : p.lastDay && p.lastDay < today ? p.lastDay : today);
const valueAt = (rows: Row[], field: Field, day: Day) => rows.findLast((r) => r.field === field && r.startsOn <= day)?.value ?? null;
const statusOf = (periods: Period[], today: Day): Status => {
  const p = periods.findLast((x) => x.joinedOn <= today) ?? periods[0];
  return p.joinedOn > today ? "joining" : p.lastDay && p.lastDay < today ? "left" : p.noticeFrom && p.noticeFrom <= today ? "notice" : "active";
};
const byDay = (a: Row, b: Row) => (a.startsOn < b.startsOn ? -1 : a.startsOn > b.startsOn ? 1 : 0);
const MAX: Partial<Record<Key, number>> = { number: 32, name: 120, workEmail: 200, leavingReason: 300, reason: 300, personalEmail: 200, phone: 40, address: 500, emergencyName: 120, emergencyPhone: 40 };

/** Finds the item a word means: what HR chose, else the same name or code. "new" is an item still to be created. */
function finder(items: Item[], words: Words) {
  const [byId, byWord] = [new Map(items.map((i) => [i.id, i])), new Map<string, Item>()];
  for (const i of items) if (i.code) byWord.set(`${i.kind} ${wordKey(i.code)}`, i);
  for (const i of items) byWord.set(`${i.kind} ${wordKey(i.name)}`, i);
  return (kind: Kind, word: string): Item | "new" | null => {
    const chosen = words[kind]?.[wordKey(word)];
    if (chosen === "") return null; // HR chose to skip it
    const item = chosen ? byId.get(chosen) : undefined;
    return (item?.kind === kind ? item : undefined) ?? byWord.get(`${kind} ${wordKey(word)}`) ?? (chosen === "new" && word.length <= 80 ? "new" : null);
  };
}
const typeOf = (words: Words, w: string) => { const c = words.EMPLOYMENT_TYPE?.[wordKey(w)]; return c === "" ? null : c && c in TYPE_LABEL ? (c as EmploymentType) : typeWord(w); };
const stateOf = (words: Words, w: string) => { const c = words.status?.[wordKey(w)]; return c === "" ? null : c && c in STATUS_LABEL ? (c as Status) : statusWord(w); };

export type Word = { field: Kind | "EMPLOYMENT_TYPE" | "status"; word: string; count: number; value: string | null };
/** Every different word in the file for a list we keep, with what we take it to mean. */
export function listWords(payload: Payload, items: Item[], words: Words): Word[] {
  const find = finder(items, words);
  const out = new Map<string, Word>();
  for (const field of [...KINDS, "EMPLOYMENT_TYPE", "status"] as const) for (const { cells } of [...payload.people, ...payload.history]) {
    const word = cells[field]?.replace(/\s+/g, " ");
    if (!word || NONE.test(word)) continue;
    const key = `${field} ${wordKey(word)}`;
    const seen = out.get(key);
    if (seen) { seen.count++; continue; }
    const hit = field === "EMPLOYMENT_TYPE" ? typeOf(words, word) : field === "status" ? stateOf(words, word) : find(field, word);
    out.set(key, { field, word, count: 1, value: typeof hit === "object" && hit ? hit.id : hit });
  }
  return [...out.values()];
}

export function makePlan({ kind, payload, items: ours, people, words, take, selves, today }: Input): Plan {
  /* ---------------- Structure: what is here, and what would be created ---------------- */
  const find = finder(ours, words);
  const items = new Map(ours.map((i) => [i.id, i]));
  const creates = new Map<string, Create>();
  const create = (k: Kind, name: string, x: Partial<Create> = {}) => {
    const id = `new:${k}:${wordKey(name)}`;
    if (!creates.has(id)) {
      const c = { id, kind: k, name: name.trim().replace(/\s+/g, " "), code: null, inside: null, retiredOn: null, ...x };
      creates.set(id, c);
      items.set(id, c);
    }
    return id;
  };
  const itemId = (k: Kind, word: string) => { const i = find(k, word); return i === "new" ? create(k, word) : i?.id ?? null; };
  for (const s of payload.structure) {
    if (!isKind(s.kind) || !s.name || s.name.length > 80 || typeof find(s.kind, s.name) === "object" && find(s.kind, s.name)) continue;
    create(s.kind, s.name, { code: s.code.slice(0, 20) || null, retiredOn: isDay(s.retiredOn) ? s.retiredOn : null, inside: s.kind === "DEPARTMENT" && s.inside ? s.inside : null });
  }
  for (const c of creates.values()) if (c.inside) c.inside = find("DEPARTMENT", c.inside) ? itemId("DEPARTMENT", c.inside) : creates.has(`new:DEPARTMENT:${wordKey(c.inside)}`) ? `new:DEPARTMENT:${wordKey(c.inside)}` : null;
  const known = (k: Kind, word: string) => itemId(k, word) ?? (creates.has(`new:${k}:${wordKey(word)}`) ? `new:${k}:${wordKey(word)}` : null);

  /* ---------------- Each row by itself ---------------- */
  type Read = { rec: Rec; line: Line; v: Vals; boss?: string };
  const fail = (line: Line, ...why: string[]) => { line.state = "problem"; line.why.push(...why); };
  function read(rec: Rec, source: Line["source"]): Read {
    const c = rec.cells;
    const line: Line = { source, row: rec.row, number: (c.number ?? "").slice(0, 40), name: (c.name ?? "").slice(0, 120), state: "same", why: [], notes: [], changes: [] };
    const v: Vals = {};
    let boss: string | undefined;
    if (rec.bad.length) fail(line, ...rec.bad);
    for (const [key, text] of Object.entries(c) as [Key, string][]) {
      if (text.length > (MAX[key] ?? 200)) { fail(line, `${KEY_LABEL[key]} is longer than ${MAX[key] ?? 200} characters.`); continue; }
      if (!text) { if (source === "people") v[key] = null; if (key === "MANAGER" && source === "people") boss = ""; continue; }
      if (source === "history" && NONE.test(text) && FIELDS.some((f) => f === key)) { if (key === "MANAGER") boss = ""; v[key] = null; continue; }
      if (key === "MANAGER") { boss = text; continue; }
      if (key === "EMPLOYMENT_TYPE" || key === "status" || isItem(key as Field)) {
        const hit = key === "EMPLOYMENT_TYPE" ? typeOf(words, text) : key === "status" ? stateOf(words, text) : known(key as Kind, text);
        if (hit) v[key] = hit;
        else fail(line, `${KEY_LABEL[key]} “${text}” is not ${key === "EMPLOYMENT_TYPE" || key === "status" ? "a word we know" : "set up here"}.`);
        continue;
      }
      v[key] = key === "workEmail" || key === "personalEmail" ? text.toLowerCase() : text;
      if ((key === "workEmail" || key === "personalEmail") && !z.string().email().safeParse(text).success) fail(line, `${KEY_LABEL[key]}${quote(key, text)} is not an email address.`);
    }
    if (!c.number) fail(line, "There is no employee number.");
    else if (!NUMBER_RULE.test(c.number)) fail(line, "An employee number may use letters, digits, spaces and . _ / -");
    if (source === "people") {
      if (!c.name) fail(line, "There is no name.");
      if (!c.joinedOn && !rec.bad.some((b) => b.startsWith(KEY_LABEL.joinedOn))) fail(line, "There is no joining date.");
      for (const f of ALWAYS) if (!c[f] && !(payload.own && !(f in c))) fail(line, `There is no ${FIELD_LABEL[f].toLowerCase()}.`);
      if (v.birthDate && v.birthDate >= today) fail(line, "The date of birth is not in the past.");
      const [j, n, l] = [v.joinedOn, v.noticeFrom, v.lastDay];
      if (j && ((n && n < j) || (l && l < j))) fail(line, `The ${l && l < j ? "last day" : "notice"} is before the joining date.`);
      else if (n && l && n > l) fail(line, "The notice starts after the last day.");
      if (j && v.status && !payload.own && !line.why.length) { // our own export says it in dates
        const by = statusOf([{ joinedOn: j, noticeFrom: n ?? null, lastDay: l ?? null, reason: null }], today);
        if (v.status === "left" && by !== "left") fail(line, `The file says they have left, but ${l ? `their last day is ${showDay(l)}` : "gives no last day"}.`);
        else if (v.status !== "left" && by === "left") fail(line, `The file says ${STATUS_LABEL[v.status as Status].toLowerCase()}, but their last day was ${showDay(l)}.`);
        else if (v.status === "notice" && !n && !l) fail(line, "The file says they are on notice, but gives no date.");
      }
    } else if (!c.startsOn && !rec.bad.length) fail(line, "There is no date.");
    else if (!FIELDS.some((f) => v[f] !== undefined) && boss === undefined && !line.why.length) fail(line, "This row says nothing that changed.");
    return { rec, line, v, boss };
  }
  const files = payload.people.map((r) => read(r, "people"));
  const past = payload.history.map((r) => read(r, "history"));
  const lines = [...files, ...past].map((r) => r.line);

  const hereBy = new Map(people.map((p) => [low(p.number), p]));
  const inFile = Map.groupBy(files.filter((r) => r.line.number), (r) => low(r.line.number));
  for (const same of inFile.values()) if (same.length > 1) for (const r of same) fail(r.line, `The same employee number is also in row ${same.filter((x) => x !== r).map((x) => x.line.row).join(", ")}.`);
  // Looks like one person with two numbers: said, never merged.
  const twin = (name?: string | null, born?: string | null) => (name && born ? `${wordKey(name)} ${born}` : null);
  const twins = Map.groupBy([...files.map((r) => ({ key: twin(r.v.name, r.v.birthDate), at: `row ${r.line.row}`, number: low(r.line.number) })), ...people.filter((p) => !inFile.has(low(p.number))).map((p) => ({ key: twin(p.name, p.priv.birthDate), at: `${p.number} here`, number: low(p.number) }))].filter((t) => t.key), (t) => t.key);
  for (const r of files) {
    const like = (twins.get(twin(r.v.name, r.v.birthDate)) ?? []).filter((t) => t.number !== low(r.line.number));
    if (like.length) r.line.notes.push(`Same name and date of birth as ${like.map((t) => t.at).join(", ")}. Is this one person?`);
  }
  const earlier = Map.groupBy(payload.earlier.filter((r) => r.cells.number && isDay(r.cells.joinedOn) && isDay(r.cells.lastDay) && !r.bad.length), (r) => low(r.cells.number!));
  const pastOf = Map.groupBy(past, (r) => low(r.line.number));

  /* ---------------- How everyone would stand afterwards ---------------- */
  type Wrong = Map<Line, Set<string>>;
  let after = new Map<string, After>();
  const say = (w: Wrong, line: Line | undefined, why: string) => { if (line) w.set(line, (w.get(line) ?? new Set()).add(why)); };

  const nameOf = (id: string | null) => { const p = id ? after.get(id) : null; return p ? `${p.number} · ${p.name}` : null; };
  const show = (key: Key, value: string | null | undefined): string | null =>
    !value ? null : key === "MANAGER" ? nameOf(value) : key === "EMPLOYMENT_TYPE" ? TYPE_LABEL[value as EmploymentType] : isItem(key as Field) ? items.get(value)?.name ?? null : isDay(value) ? showDay(value) : value;

  function setRow(p: After, r: { field: Field; value: string | null; startsOn: Day; reason: string; line: Line }) {
    const at = p.rows.findIndex((x) => x.field === r.field && x.startsOn === r.startsOn);
    const was = p.rows[at];
    if (was && was.value === r.value) return;
    if (!was && valueAt(p.rows, r.field, r.startsOn) === r.value && r.value === null) return;
    const row: Row = { ...r, fresh: true, correctsId: was ? (was.fresh ? was.correctsId : was.id) : undefined };
    if (was) p.rows[at] = row; else p.rows.push(row);
    p.rows.sort(byDay);
    p.touched = true;
  }

  function attempt(): Wrong {
    const wrong: Wrong = new Map();
    after = new Map(people.map((h) => [h.id, { id: h.id, here: h, number: h.number, name: h.name, workEmail: h.workEmail, knownFrom: h.knownFrom, periods: h.periods, rows: h.rows, priv: h.priv, touched: false }]));
    const good = files.filter((r) => r.line.state !== "problem");
    const idOf = (r: Read) => hereBy.get(low(r.line.number))?.id ?? `new:${r.line.row}`;
    for (const r of good) if (!hereBy.has(low(r.line.number))) {
      const id = idOf(r);
      const period: Period = { joinedOn: r.v.joinedOn!, noticeFrom: r.v.noticeFrom ?? null, lastDay: r.v.lastDay ?? null, reason: r.v.leavingReason ?? null };
      const before = (earlier.get(low(r.line.number)) ?? []).map(({ cells: c }): Period => ({ joinedOn: c.joinedOn!, noticeFrom: isDay(c.noticeFrom) ? c.noticeFrom : null, lastDay: c.lastDay!, reason: c.leavingReason || null }));
      after.set(id, { id, line: r.line, number: r.rec.cells.number!, name: r.v.name!, workEmail: r.v.workEmail ?? null, knownFrom: null, periods: [...before, period].sort((a, b) => (a.joinedOn < b.joinedOn ? -1 : 1)), rows: [], priv: {}, touched: true });
    }
    // Managers: by employee number or work email, also someone lower in the file.
    const [byNumber, byEmail] = [new Map<string, string>(), new Map<string, string>()];
    const skipped = new Map(files.filter((r) => r.line.state === "problem" && r.line.number).map((r) => [low(r.line.number), r.line.row]));
    for (const p of after.values()) { byNumber.set(low(p.number), p.id); if (p.workEmail && (!byEmail.has(p.workEmail) || statusOf(p.periods, today) !== "left")) byEmail.set(p.workEmail, p.id); }
    for (const r of good) if (r.v.workEmail) byEmail.set(r.v.workEmail, idOf(r));
    const bossOf = (r: Read): string | null => {
      const text = r.boss!;
      if (!text) return null;
      // "E-7", "Meera Rao (E-7)", "E-7 - Meera Rao", "Meera Rao E-7": the number is what counts, never the name.
      const tries = [text, /\(([^()]+)\)\s*$/.exec(text)?.[1] ?? "", ...text.split(/\s[-–·|:]\s/), text.split(/\s+/).filter((w) => /\d/.test(w)).at(-1) ?? ""].map(low).filter(Boolean);
      for (const t of tries) { const id = byNumber.get(t) ?? byEmail.get(t); if (id) return id; }
      const at = tries.map((t) => skipped.get(t)).find((x) => x !== undefined);
      say(wrong, r.line, at !== undefined ? `Their manager is in row ${at}, which has a problem.` : `Manager “${text}” is not here or in the file. Managers are found by employee number or work email.`);
      return null;
    };

    for (const r of good) {
      const { line } = r;
      const p = after.get(idOf(r))!;
      const v: Vals = { ...r.v };
      delete v.status; delete v.number; delete v.knownFrom;
      if (r.boss !== undefined) v.MANAGER = bossOf(r);
      line.changes = [];
      p.line = line;
      p.remember = v;
      const priv = Object.fromEntries(PRIVATE_KEYS.filter((k) => v[k] !== undefined).map((k) => [k, v[k]!]));
      if (!p.here) {
        line.state = "new";
        p.priv = priv;
        const own = payload.own && pastOf.has(low(line.number));
        const start = startOf(last(p), today);
        p.knownFrom = own ? (isDay(r.v.knownFrom) ? r.v.knownFrom : null) : start > last(p).joinedOn ? start : null;
        if (!own) for (const f of FIELDS) if (v[f]) setRow(p, { field: f, value: v[f]!, startsOn: start, reason: p.knownFrom ? "Moved in" : "Joined", line });
        continue;
      }
      merge(p, p.here, v, line, wrong);
      line.state = p.touched || line.changes.length ? "changed" : "same";
      if (p.touched && selves.includes(p.id)) say(wrong, line, "This is your own record. Someone else has to bring in this change.");
    }

    for (const r of past.filter((x) => x.line.state !== "problem")) {
      const { line } = r;
      line.state = "same";
      const p = after.get(byNumber.get(low(line.number)) ?? "");
      if (!p) { say(wrong, line, skipped.has(low(line.number)) ? "Their own row has a problem." : "Nobody here has this employee number."); continue; }
      line.name = p.name;
      if (selves.includes(p.id)) { say(wrong, line, "This is your own record. Someone else has to bring in this change."); continue; }
      if (p.here && p.rows === p.here.rows) p.rows = [...p.rows];
      if (r.boss !== undefined) r.v.MANAGER = bossOf(r);
      for (const f of FIELDS) {
        const value = r.v[f];
        if (value === undefined) continue;
        const at = p.rows.find((x) => x.field === f && x.startsOn === r.v.startsOn);
        if (at?.value === value) continue;
        if (at) { say(wrong, line, `${FIELD_LABEL[f]} is already recorded for ${showDay(at.startsOn)}, as ${show(f, at.value) ?? "none"}.`); continue; }
        p.rows.push({ field: f, value, startsOn: r.v.startsOn!, reason: r.v.reason || "From the old system", line, fresh: true });
        p.rows.sort(byDay);
        p.touched = true;
        line.state = "new";
      }
    }
    check(wrong);
    return wrong;
  }

  /** The file against what is here and what the file said last time. Asks only when both changed; what changed only here stays. */
  function merge(p: After, h: Here, v: Vals, line: Line, wrong: Wrong) {
    const was = last(h);
    const day = startOf(was, today);
    const now: Vals = { name: h.name, workEmail: h.workEmail, joinedOn: was.joinedOn, noticeFrom: was.noticeFrom, lastDay: was.lastDay, leavingReason: was.reason, ...Object.fromEntries(PRIVATE_KEYS.map((k) => [k, h.priv[k] ?? null])), ...Object.fromEntries(FIELDS.map((f) => [f, valueAt(h.rows, f, day)])) };
    const back = !!(v.joinedOn && was.lastDay && v.joinedOn > was.lastDay); // they left, and joined again
    const use: Vals = {};
    for (const key of Object.keys(v) as Key[]) {
      const [to, from] = [v[key] ?? null, now[key] ?? null];
      if (to === from || (back && (key === "noticeFrom" || key === "lastDay" || key === "leavingReason"))) continue;
      const before = h.imported && key in h.imported ? h.imported[key] ?? null : undefined;
      if (before === to || (before === undefined && to === null)) continue;
      const ask = before === undefined || before !== from;
      const change: Change = { id: `${h.id} ${key}`, label: back && key === "joinedOn" ? "Joined again" : KEY_LABEL[key], from: (PRIVATE_KEYS as readonly Key[]).includes(key) ? null : show(key, from), to: show(key, to), ask };
      line.changes.push(change);
      if (!ask || take.has(change.id)) use[key] = to;
    }
    const keys = Object.keys(use) as Key[];
    if (!keys.length) return;
    p.touched = true;
    if (use.name) p.name = use.name;
    if (use.workEmail !== undefined) p.workEmail = use.workEmail;
    p.priv = { ...h.priv, ...Object.fromEntries(PRIVATE_KEYS.filter((k) => use[k] !== undefined).map((k) => [k, use[k]!])) };
    p.rows = [...h.rows];
    let period: Period = { ...was };
    if (back && use.joinedOn) {
      period = { joinedOn: use.joinedOn, noticeFrom: v.noticeFrom ?? null, lastDay: v.lastDay ?? null, reason: v.leavingReason ?? null };
      p.periods = [...h.periods, period];
    } else {
      for (const [k, to] of [["joinedOn", "joinedOn"], ["noticeFrom", "noticeFrom"], ["lastDay", "lastDay"], ["leavingReason", "reason"]] as const) if (use[k] !== undefined) period[to] = use[k]!;
      p.periods = [...h.periods.slice(0, -1), period];
      const end = period.noticeFrom ?? period.lastDay;
      const before = h.periods.at(-2)?.lastDay;
      if ((end && end < period.joinedOn) || (period.lastDay && period.lastDay < (end ?? ""))) return say(wrong, line, "Their dates here and in the file don’t fit together. Correct them here first.");
      if (before && period.joinedOn <= before) return say(wrong, line, `They worked here before, until ${showDay(before)}. The joining date must be after that.`);
      // What was true on the first day we know of moves with that day.
      if (h.knownFrom && period.lastDay && period.lastDay < h.knownFrom) p.knownFrom = period.lastDay;
      const [a, b] = [later(was.joinedOn, h.knownFrom), later(period.joinedOn, p.knownFrom)];
      if (a !== b) for (const r of h.rows.filter((x) => x.startsOn === a)) {
        if (h.rows.some((x) => x.field === r.field && x.startsOn === b)) { say(wrong, line, `${FIELD_LABEL[r.field]} already changes on ${showDay(b)} here.`); continue; }
        p.rows = [...p.rows.filter((x) => x !== r), { field: r.field, value: r.value, startsOn: b, reason: "Dates corrected", line, fresh: true, correctsId: r.id }].sort(byDay);
      }
    }
    for (const f of FIELDS) if (use[f] !== undefined) setRow(p, { field: f, value: use[f]!, startsOn: startOf(period, today), reason: "From a newer file", line });
  }

  /** The rules that hold after every save (changes.ts checks them once more, in the database). Each break is said on the row that caused it. */
  function check(wrong: Wrong) {
    const all = [...after.values()];
    const touched = all.filter((p) => p.touched);
    const inside = (p: After, day: Day) => p.periods.some((x) => day >= x.joinedOn && (!x.lastDay || day <= x.lastDay));
    const parts = (p: After, field: Field) => { const rows = p.rows.filter((r) => r.field === field); return rows.map((r, i) => ({ r, a: r.startsOn, end: rows[i + 1]?.startsOn ?? null })); };
    for (const p of touched) {
      for (const r of p.rows) if (!inside(p, r.startsOn)) say(wrong, r.line ?? p.line, `${FIELD_LABEL[r.field]} changes on ${showDay(r.startsOn)}, but they did not work here then.`);
      for (const f of ALWAYS) {
        const rows = p.rows.filter((r) => r.field === f);
        const gap = rows.find((r) => !r.value) ?? p.periods.some((x) => !rows.some((r) => r.startsOn <= later(x.joinedOn, p.knownFrom)));
        if (gap) say(wrong, (typeof gap === "object" ? gap.line : undefined) ?? p.line, `There is no ${FIELD_LABEL[f].toLowerCase()} from the day they joined.`);
      }
      for (const f of KINDS) for (const { r, a, end } of parts(p, f)) {
        const item = r.value ? items.get(r.value) : null;
        if (item?.retiredOn && p.periods.some((x) => (!end || (end > today && x.joinedOn < end)) && (!x.lastDay || x.lastDay >= later(a, today)))) say(wrong, r.line ?? p.line, `${FIELD_LABEL[f]} “${item.name}” is retired here.`);
      }
    }
    // Two people who work here cannot share a work email.
    for (const [email, who] of Map.groupBy(all.filter((p) => p.workEmail && statusOf(p.periods, today) !== "left"), (p) => p.workEmail)) if (who.length > 1) {
      for (const p of who) if (p.touched) say(wrong, p.line, `${who.filter((x) => x !== p).map((x) => (x.line ? `Row ${x.line.row}` : `${x.number} here`)).join(", ")} has the same work email, ${email}.`);
    }
    // A manager works here for as long as anyone reports to them, from today on.
    for (const p of all) for (const { r, a, end } of parts(p, "MANAGER")) {
      const boss = r.value ? after.get(r.value) : null;
      if (!boss || (!p.touched && !boss.touched)) continue;
      if (boss === p) { say(wrong, r.line ?? p.line, "Nobody can report to themselves."); continue; }
      for (const x of p.periods) {
        const from = later(later(a, x.joinedOn), today);
        const until = [end && new Date(Date.parse(end) - 86_400_000).toISOString().slice(0, 10), x.lastDay].filter((d): d is Day => !!d).sort()[0] ?? null;
        if ((until && from > until) || boss.periods.some((b) => b.joinedOn <= from && (!b.lastDay || (until && b.lastDay >= until)))) continue;
        if (p.touched) say(wrong, r.line ?? p.line, `Their manager, ${boss.name} (${boss.number}), does not work here for all of that time.`);
        else say(wrong, boss.line, `${p.name} (${p.number}) still reports to them here. Give them a new manager first.`);
      }
    }
    // Nobody reports to themselves through others, on any date the file speaks of.
    const lineOf = new Map(all.map((p) => [p.id, p.rows.filter((r) => r.field === "MANAGER")]));
    const from = past.reduce((d, r) => (r.v.startsOn && r.v.startsOn < d ? r.v.startsOn : d), today);
    const days = new Set([from, ...[...lineOf.values()].flat().map((r) => r.startsOn).filter((d) => d > from)]);
    for (const day of days) {
      const done = new Set<string>();
      for (const p of touched) {
        const path: string[] = [];
        for (let at: string | null = p.id; at && !done.has(at); at = lineOf.get(at)?.findLast((r) => r.startsOn <= day)?.value ?? null) { done.add(at); path.push(at); if (path.length > after.size) break; }
        const back = lineOf.get(path[path.length - 1] ?? "")?.findLast((r) => r.startsOn <= day)?.value;
        const loop = back ? path.indexOf(back) : -1;
        if (loop >= 0) for (const id of path.slice(loop)) {
          const q = after.get(id)!;
          if (q.touched) say(wrong, lineOf.get(id)!.findLast((r) => r.startsOn <= day)?.line ?? q.line, "They would report to themselves, through the people they report to.");
        }
      }
    }
  }

  for (let wrong = attempt(); wrong.size; wrong = attempt()) for (const [line, why] of wrong) { line.changes = []; fail(line, ...why); }

  /* ---------------- The check sheet ---------------- */
  const NAMES = ["LEGAL_ENTITY", "DEPARTMENT", "LOCATION"] as const;
  const missing = kind === "PEOPLE" ? [...after.values()].filter((p) => p.here && !inFile.has(low(p.number))) : [];
  const labels = (p: After): Labels => [...NAMES.map((f) => items.get(valueAt(p.rows, f, later(p.periods[0].joinedOn, today)) ?? "")?.name ?? NOT_GIVEN), STATUS_LABEL[statusOf(p.periods, today)]];
  const rows: Result["rows"] = [];
  const pairs: [Labels | null, Labels | null][] = [];
  const counted = new Set<string>();
  const numbers = new Map([...after.values()].map((p) => [low(p.number), p]));
  if (kind === "PEOPLE") for (const r of files) {
    const p = numbers.get(low(r.line.number));
    const here = p && !counted.has(p.id) ? labels(p) : null;
    if (p) counted.add(p.id);
    const by = r.v.joinedOn ? STATUS_LABEL[statusOf([{ joinedOn: r.v.joinedOn, noticeFrom: r.v.noticeFrom ?? null, lastDay: r.v.lastDay ?? null, reason: null }], today)] : NOT_GIVEN;
    const file: Labels = [...NAMES.map((f) => (r.v[f] ? items.get(r.v[f]!)?.name : r.rec.cells[f]) || NOT_GIVEN), r.v.status ? STATUS_LABEL[r.v.status as Status] : by];
    pairs.push([file, here]);
    const differs = !here || file.some((x, i) => x !== here[i]);
    const why = r.line.state === "problem" ? `Skipped. ${r.line.why.join(" ")}`
      : r.line.state === "changed" ? `Changed or asked: ${r.line.changes.map((c) => c.label).join(", ")}.${differs ? " Where it differs, it was kept as it is here." : ""}`
      : differs ? (file.slice(0, 3).every((x, i) => x === here?.[i]) ? "By the dates in the file, their status here is another." : "Kept as it was changed here.") : null;
    if (why) rows.push({ row: r.line.row, number: r.line.number, name: r.line.name, why, file, here });
  } else rows.push(...past.filter((r) => r.line.state === "problem").map((r) => ({ row: r.line.row, number: r.line.number, name: r.line.name, why: `Skipped. ${r.line.why.join(" ")}`, file: null, here: null })));
  for (const p of missing) { pairs.push([null, labels(p)]); rows.push({ number: p.number, name: p.name, why: "Not in the file.", file: null, here: labels(p) }); }
  const totals = kind === "PEOPLE" ? [...NAMES.map((f) => FIELD_LABEL[f]), "Status"].map((name, i) => {
    const sum = new Map<string, [number, number]>();
    for (const pair of pairs) pair.forEach((side, at) => { const l = side?.[i]; if (l) { const n = sum.get(l) ?? [0, 0]; n[at]++; sum.set(l, n); } });
    return { name, rows: [...sum].sort(([a], [b]) => a.localeCompare(b)).map(([l, [f, h]]): [string, number, number] => [l, f, h]) };
  }) : [];
  const n = (s: Line["state"]) => lines.filter((l) => l.state === s).length;
  // Only what somebody is in, or what our own export brings along.
  const used = new Set([...after.values()].flatMap((p) => p.rows.map((r) => r.value)));
  const made = [...creates.values()].filter((c) => used.has(c.id) || payload.structure.length);
  return {
    lines, creates: made, after: [...after.values()], missing: missing.map((p) => ({ number: p.number, name: p.name, status: statusOf(p.periods, today) })),
    result: { counts: { created: n("new"), changed: n("changed"), same: n("same"), skipped: n("problem") }, totals, rows },
  };
}
const NOT_GIVEN = "Not given";
