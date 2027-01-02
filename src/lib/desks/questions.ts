/**
 * Questions for a desk (run-the-day FR-C2 to FR-C9, D8; ADR-011). `readable` is the one place that decides who at a desk may read a question; whoever
 * asked it reads it as the person who asked, never as the desk, whatever else they are. Every word is sealed, and no log entry holds one.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import type { Checked, FileType } from "../offers/files";
import { PAGE, type Viewer } from "../people/access";
import { Refused, Stale, type Tx } from "../people/changes";
import { addDays, toDay, type Day } from "../people/fields";
import { openBytes, sealBytes } from "../secrets";
import { writeBook } from "../sheets";
import { isUniqueViolation } from "../students";
import { placeDays } from "../time/place";
import { closing, dueDay, waitsOf, type Clock } from "./clock";
import { maySetUp } from "./desks";
import { getHelp } from "./help-setup";

type Db = Tx | typeof prisma;
export type State = "OPEN" | "WAITING" | "CLOSED";
export type Step = "ASKED" | "SAID" | "CLOSED" | "REOPENED" | "REPLY" | "WAIT" | "ANSWER" | "NOTE" | "HANDED";
export const MOST_FILES = 5;
const MOST_IN_ALL = 20, REOPEN_DAYS = 7, FIGURE_DAYS = 90;

const gone = () => new Refused("That question was not found. Reload the page.");
const seal = (words: string, purpose: string) => new Uint8Array(sealBytes(Buffer.from(words), purpose));
const open = (sealed: Uint8Array, purpose: string) => openBytes(sealed, purpose).toString();
const FOR = { subject: (id: string) => `help-subject:${id}`, entry: (id: string) => `help-entry:${id}`, file: (id: string) => `help-file:${id}`, name: (id: string) => `help-file-name:${id}` };

const Q = {
  id: true, askerId: true, kindId: true, answererId: true, private: true, state: true, askedOn: true, days: true, seen: true, closedOn: true, late: true,
  asker: { select: { name: true, number: true } }, answerer: { select: { name: true } }, kind: { select: { name: true, deskId: true, desk: { select: { name: true, locationId: true } } } },
} satisfies Prisma.HelpQuestionSelect;
type Row = Prisma.HelpQuestionGetPayload<{ select: typeof Q }>;

/** `asker`: it was the person who asked. Neither who asked a private question nor any of its words is in `meta`. */
const log = (db: Db, v: Viewer, what: string, q: { id: string; askerId: string; private: boolean; kindId: string; deskId: string }, meta: Prisma.InputJsonObject = {}) =>
  db.auditLog.create({ data: { actorId: v.userId, action: `question.${what}`, entity: "question", entityId: q.id,
    meta: { private: q.private, asker: q.askerId === v.employeeId, kindId: q.kindId, deskId: q.deskId, ...(!q.private && { employeeId: q.askerId }), ...meta } } });
const logged = (q: Row) => ({ ...q, deskId: q.kind.deskId });

/* ------------------------------ Who is at a desk, and who gets it ------------------------------ */

type Member = { deskId: string; id: string; name: string; lead: boolean; away: boolean };
/** Those who count: they work here and can sign in. `away`: on leave the whole of today. */
const membersOf = (db: Db, today: Day, deskIds: string[]) => db.$queryRaw<Member[]>`
  SELECT m."deskId", t."id", t."name", m."lead", (SELECT count(*) FROM "LeaveDay" l JOIN "LeaveRequest" r ON r."id" = l."requestId" WHERE l."employeeId" = t."id" AND l."day" = ${today}::date AND r."state" = 'APPROVED') >= 2 AS away
  FROM "DeskMember" m JOIN employees_as_of(${today}::date) t ON t."id" = m."employeeId" JOIN "User" u ON u."id" = t."userId"
  WHERE m."deskId" = ANY(${deskIds}) AND t."status" IN ('active', 'notice') AND u."active" ORDER BY t."name", t."id"`;

/** Whoever is named for the kind, else the lead, else anyone there; a private one only ever the first two. Someone away gets it only when all are. */
function route(at: Member[], firstId: string | null, askerId: string, priv: boolean): Member | null {
  const may = at.filter((m) => m.id !== askerId), lead = may.find((m) => m.lead), first = may.find((m) => m.id === firstId);
  const line = [first, lead, ...(priv ? [] : may)].filter((m) => !!m);
  return line.find((m) => !m.away) ?? lead ?? line[0] ?? null;
}

/** The desks the viewer is on, and those they lead. */
async function mine(v: Viewer, db: Db = prisma) {
  const on = v.employed ? await db.deskMember.findMany({ where: { employeeId: v.employeeId! }, select: { deskId: true, lead: true } }) : [];
  return { all: on.map((m) => m.deskId), led: on.filter((m) => m.lead).map((m) => m.deskId) };
}
type Mine = Awaited<ReturnType<typeof mine>>;

/** Questions the viewer reads for a desk: ordinary ones of their desks, or of all for Admin and HR for everyone; private ones they answer, or whose desk they lead. */
const readable = (v: Viewer, m: Mine): Prisma.HelpQuestionWhereInput => ({
  askerId: { notIn: v.selves },
  OR: [
    { private: false, ...(!maySetUp(v) && { kind: { deskId: { in: m.all } } }) },
    { private: true, kind: { deskId: { in: m.led } } },
    { private: true, answererId: v.employeeId ?? "", kind: { deskId: { in: m.all } } },
  ],
});

type Found = { q: Row; as: "asker" | "desk"; sees: (e: { step: string; deskId: string | null }) => boolean };
/** The question as the viewer may read it; null when it isn't there for them. A note is only for the desk that wrote it. */
async function find(v: Viewer, id: string, db: Db = prisma): Promise<Found | null> {
  if (!isId(id)) return null;
  const own = v.employeeId ? await db.helpQuestion.findFirst({ where: { id, askerId: v.employeeId }, select: Q }) : null;
  if (own) return { q: own, as: "asker", sees: (e) => e.step !== "NOTE" };
  const m = await mine(v, db), q = await db.helpQuestion.findFirst({ where: { id, ...readable(v, m) }, select: Q });
  return q && { q, as: "desk", sees: (e) => e.step !== "NOTE" || m.all.includes(e.deskId!) || (maySetUp(v) && !q.private) };
}

/* ------------------------------ The clock ------------------------------ */

type Timed = Pick<Row, "id" | "askedOn" | "days" | "kind">;
/** What the clock needs for each of these, in two queries and one more for each place. */
async function clocks(today: Day, qs: Timed[], db: Db = prisma): Promise<Map<string, Clock>> {
  if (!qs.length) return new Map();
  const from = new Map<string | null, Day>();
  for (const q of qs) { const at = q.kind.desk.locationId, on = toDay(q.askedOn); if (on < (from.get(at) ?? "9")) from.set(at, on); }
  const [steps, places] = await Promise.all([
    db.$queryRaw<{ questionId: string; step: string; on: Day }[]>`SELECT "questionId", "step", "on"::text AS "on" FROM "HelpEntry" WHERE "questionId" = ANY(${qs.map((q) => q.id)}) AND "step" IN ('WAIT', 'SAID', 'REPLY', 'ANSWER', 'CLOSED') ORDER BY "questionId", "seq"`,
    Promise.all([...from].map(async ([at, on]) => [at, await placeDays(at, on, addDays(today, 90))] as const)),
  ]);
  const said = Map.groupBy(steps, (s) => s.questionId), days = new Map(places);
  return new Map(qs.map((q) => [q.id, { asked: toDay(q.askedOn), n: q.days, days: days.get(q.kind.desk.locationId)!, waits: waitsOf(said.get(q.id) ?? []) }]));
}
const dueOf = (c: Clock, today: Day) => { const due = dueDay(c); return { due, late: due !== null && due < today }; };

/* ------------------------------ Asking ------------------------------ */

export type Ask = { kindId: string; subject: string; text: string; private: boolean; formKey: string };
type Goes = { name: string; away: boolean } | null;
/** `ordinary`, `priv`: who would get it today; null when nobody there may read it. `readers`: everyone who can read a private one. */
export type AskChoice = { id: string; name: string; days: number; private: boolean; desk: string; ordinary: Goes; priv: Goes; readers: string[] };

const offered = (db: Db) => db.helpKind.findMany({ where: { offered: true }, orderBy: [{ desk: { name: "asc" } }, { name: "asc" }], select: { id: true, name: true, days: true, firstId: true, private: true, deskId: true, desk: { select: { name: true } } } });

/** What the person may ask, and who would get it. */
export async function askChoices(v: Viewer): Promise<AskChoice[]> {
  const kinds = v.employeeId ? await offered(prisma) : [], at = Map.groupBy(kinds.length ? await membersOf(prisma, v.today, [...new Set(kinds.map((k) => k.deskId))]) : [], (m) => m.deskId);
  const goes = (m: Member | null): Goes => m && { name: m.name, away: m.away };
  return kinds.map((k) => {
    const there = at.get(k.deskId) ?? [], priv = route(there, k.firstId, v.employeeId!, true), lead = there.find((m) => m.lead && m.id !== v.employeeId);
    return { id: k.id, name: k.name, days: k.days, private: k.private, desk: k.desk.name, ordinary: goes(route(there, k.firstId, v.employeeId!, false)), priv: goes(priv), readers: [...new Set([priv, lead].flatMap((m) => (m ? [m.name] : [])))] };
  });
}

const words = (s: string, most: number, ask: string) => { const t = s.replace(/\r\n/g, "\n").trim(); if (!t) throw new Refused(ask); if (t.length > most) throw new Refused(`That is too long. Use at most ${most.toLocaleString("en")} characters.`); return t; };
const TEXT = 5000;

/** One line of the question, with its files, all sealed. */
async function add(tx: Tx, v: Viewer, questionId: string, seq: number, step: Step, text: string, files: Checked[], to: { deskId?: string; toId?: string | null } = {}) {
  if (files.length > MOST_FILES) throw new Refused(`Add up to ${MOST_FILES} files at a time.`);
  // Those of notes are counted apart: the person would learn of them from a limit they can't explain.
  if (files.length && (await tx.helpFile.count({ where: { entry: { questionId, step: step === "NOTE" ? "NOTE" : { not: "NOTE" } } } })) + files.length > MOST_IN_ALL) throw new Refused(`A question can have up to ${MOST_IN_ALL} files.`);
  const id = randomUUID();
  await tx.helpEntry.create({ data: { id, questionId, seq, step, text: text ? seal(text, FOR.entry(id)) : null, ...to, on: new Date(v.today), createdById: v.userId }, select: { id: true } });
  if (files.length) await tx.helpFile.createMany({ data: files.map((f, n) => { const at = randomUUID(); return { id: at, entryId: id, n, name: seal(f.name, FOR.name(at)), type: f.type, size: f.size, data: new Uint8Array(sealBytes(f.bytes, FOR.file(at))) }; }) });
}
const write = <T>(fn: (tx: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 20_000, maxWait: 10_000 });

/** Returns the question. The same form sent twice is one question. */
export async function ask(v: Viewer, x: Ask, files: Checked[]): Promise<string> {
  const askerId = v.employeeId;
  if (!askerId) throw new Refused("Questions are asked from your own record.");
  const subject = words(x.subject, 150, "Say what it is about."), text = words(x.text, TEXT, "Write your question.");
  if (!isId(x.formKey)) throw new Refused("Reload the page and try again.");
  const before = () => prisma.helpQuestion.findUnique({ where: { askerId_formKey: { askerId, formKey: x.formKey } }, select: { id: true } });
  const was = await before();
  if (was) return was.id;
  try {
    return await write(async (tx) => {
      const k = (await offered(tx)).find((o) => o.id === x.kindId);
      if (!k) throw new Refused("Choose what it is about from the list.");
      const priv = x.private || k.private, to = route(await membersOf(tx, v.today, [k.deskId]), k.firstId, askerId, priv);
      if (priv && !to) throw new Refused("Nobody at this desk may read a private question from you. Choose another desk.");
      const id = randomUUID();
      await tx.helpQuestion.create({ data: { id, askerId, kindId: k.id, answererId: to?.id ?? null, private: priv, subject: seal(subject, FOR.subject(id)), askedOn: new Date(v.today), days: k.days, formKey: x.formKey }, select: { id: true } });
      await add(tx, v, id, 1, "ASKED", text, files);
      await log(tx, v, "ask", { id, askerId, private: priv, kindId: k.id, deskId: k.deskId }, { answererId: to?.id ?? null });
      return id;
    });
  } catch (e) {
    const twin = isUniqueViolation(e) ? await before() : null;
    if (twin) return twin.id;
    throw e;
  }
}

/* ------------------------------ Reading one ------------------------------ */

const reopenUntil = (q: Pick<Row, "closedOn">, today: Day): Day | null => { const until = q.closedOn && addDays(toDay(q.closedOn), REOPEN_DAYS); return until && until >= today ? until : null; };

/** One question as the viewer may read it, or only as `only`. A desk opening a private one is logged first. `seq`: how many lines they can see, for saying something back. */
export async function questionFor(v: Viewer, id: string, only?: "asker" | "desk") {
  const f = await find(v, id);
  if (!f || (only && f.as !== only)) return null;
  const { q, as } = f;
  if (as === "desk" && q.private) await log(prisma, v, "open", logged(q));
  const [{ subject }, all, clock, at, asker] = await Promise.all([
    prisma.helpQuestion.findUniqueOrThrow({ where: { id }, select: { subject: true } }),
    prisma.helpEntry.findMany({ where: { questionId: id }, orderBy: { seq: "asc" }, include: { desk: { select: { name: true } }, to: { select: { name: true } }, files: { orderBy: { n: "asc" }, select: { id: true, name: true, size: true } } } }),
    clocks(v.today, [q]), membersOf(prisma, v.today, [q.kind.deskId]),
    as === "desk" ? prisma.$queryRaw<{ job: string | null; location: string | null; email: string | null }[]>`SELECT g."name" AS job, l."name" AS location, t."workEmail" AS email FROM employees_as_of(${v.today}::date) t
      LEFT JOIN "OrgItem" g ON g."id" = t."designationId" LEFT JOIN "OrgItem" l ON l."id" = t."locationId" WHERE t."id" = ${q.askerId}` : null,
  ]);
  const entries = all.filter(f.sees), seq = entries.length, last = entries.at(-1)!.seq, now = at.find((m) => m.id === q.answererId);
  const news = as === "asker" && last > q.seen;
  if (news) await prisma.helpQuestion.updateMany({ where: { id, seen: { lt: last } }, data: { seen: last } });
  const by = new Map((await prisma.user.findMany({ where: { id: { in: entries.map((e) => e.createdById) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const closed = q.state === "CLOSED";
  return {
    id, as, seq, news, subject: open(subject, FOR.subject(id)), kindId: q.kindId, kind: q.kind.name, deskId: q.kind.deskId, desk: q.kind.desk.name, private: q.private, state: q.state as State, days: q.days,
    askedOn: toDay(q.askedOn), closedOn: q.closedOn && toDay(q.closedOn), ...(closed ? { due: null, late: q.late! } : dueOf(clock.get(id)!, v.today)), reopenUntil: closed && as === "asker" ? reopenUntil(q, v.today) : null,
    asker: { id: q.askerId, ...q.asker, ...asker?.[0] }, answerer: q.answererId ? { id: q.answererId, name: q.answerer!.name } : null, answererAway: !now || now.away,
    readers: at.filter((m) => m.id !== q.askerId && (!q.private || m.lead || m.id === q.answererId)).map((m) => m.name),
    entries: entries.map((e, n) => ({
      seq: n + 1, step: e.step as Step, text: e.text && open(e.text, FOR.entry(e.id)), on: toDay(e.on), by: by.get(e.createdById) ?? null, mine: e.createdById === v.userId, desk: e.desk?.name ?? null, to: e.to?.name ?? null,
      files: e.files.map((x) => ({ id: x.id, name: open(x.name, FOR.name(x.id)), size: x.size })),
    })),
  };
}
export type QuestionView = NonNullable<Awaited<ReturnType<typeof questionFor>>>;

/** A file of a question, logged before it is handed over; null to anyone it isn't for. */
export async function openHelpFile(v: Viewer, id: string): Promise<{ bytes: Uint8Array; type: FileType; name: string } | null> {
  const x = isId(id) ? await prisma.helpFile.findUnique({ where: { id }, select: { entry: { select: { questionId: true, step: true, deskId: true } } } }) : null;
  const f = x && (await find(v, x.entry.questionId));
  if (!f || !f.sees(x.entry)) return null;
  const { data, name, type } = await prisma.helpFile.findUniqueOrThrow({ where: { id }, select: { data: true, name: true, type: true } });
  const bytes = openBytes(data, FOR.file(id));
  await log(prisma, v, "file", logged(f.q), { file: id });
  return { bytes, type: type as FileType, name: open(name, FOR.name(id)) };
}

/* ------------------------------ Saying something, handing on ------------------------------ */

/** The question, held until this is saved, so that two people can't answer it at once. `seq`: how many lines whoever writes has seen. Never the number of the last one: a gap would tell the person that there is a note. */
async function hold(tx: Tx, v: Viewer, id: string, seq: number) {
  if (isId(id)) await tx.$queryRaw`SELECT 1 AS one FROM "HelpQuestion" WHERE "id" = ${id} FOR UPDATE`;
  const f = await find(v, id, tx);
  if (!f) throw gone();
  const lines = await tx.helpEntry.findMany({ where: { questionId: id }, orderBy: { seq: "asc" }, select: { seq: true, step: true, deskId: true } });
  if (lines.filter(f.sees).length !== seq) throw new Stale("Something was added since you opened this question. Read it first.");
  return { ...f, next: lines.at(-1)!.seq + 1 };
}

/** `then`: WAIT stops the clock until the person says something; CLOSE closes it. What the person says on a closed one opens it again. */
export type Say = { text: string; note: boolean; then?: "WAIT" | "CLOSE"; seq: number };
const LOGGED: Record<Step, string> = { ASKED: "ask", SAID: "say", CLOSED: "close", REOPENED: "reopen", REPLY: "reply", WAIT: "wait", ANSWER: "answer", NOTE: "note", HANDED: "hand" };

export const say = (v: Viewer, id: string, x: Say, files: Checked[]): Promise<void> => write(async (tx) => {
  const { q, as, next } = await hold(tx, v, id, x.seq), closed = q.state === "CLOSED";
  if (as === "asker" && x.note) throw new Refused("Only the desk writes notes.");
  if (closed && (as === "desk" || x.then)) throw new Refused("This question is closed. Reload the page.");
  if (closed && !reopenUntil(q, v.today)) throw new Refused(`It was closed more than ${REOPEN_DAYS} days ago. Ask a new question.`);
  const step: Step = as === "asker" ? (closed ? "REOPENED" : x.then === "CLOSE" ? "CLOSED" : "SAID") : x.note ? "NOTE" : x.then === "WAIT" ? "WAIT" : x.then === "CLOSE" ? "ANSWER" : "REPLY";
  const text = step === "CLOSED" && !x.text.trim() ? "" : words(x.text, TEXT, closed ? "Say what is still open." : "Write what you want to say.");
  await add(tx, v, id, next, step, text, files, step === "NOTE" ? { deskId: q.kind.deskId } : {});

  let data: Prisma.HelpQuestionUncheckedUpdateInput = {};
  if (step === "SAID" || step === "REPLY") data = { state: "OPEN" }; // a reply that doesn't wait ends a wait: the desk goes on
  if (step === "WAIT") data = { state: "WAITING" };
  if (step === "CLOSED" || step === "ANSWER") {
    // Its own line is there already, and ends the wait today.
    data = { state: "CLOSED", closedOn: new Date(v.today), ...closing((await clocks(v.today, [q], tx)).get(id)!, v.today) };
  }
  if (step === "REOPENED") {
    const k = await tx.helpKind.findUniqueOrThrow({ where: { id: q.kindId }, select: { days: true, firstId: true } }), at = await membersOf(tx, v.today, [q.kind.deskId]);
    const to = at.find((m) => m.id === q.answererId && !m.away) ?? route(at, k.firstId, q.askerId, q.private);
    data = { state: "OPEN", closedOn: null, took: null, late: null, askedOn: new Date(v.today), days: k.days, answererId: to?.id ?? null };
  }
  if (as === "asker") data.seen = next;
  if (Object.keys(data).length) await tx.helpQuestion.update({ where: { id }, data, select: { id: true } });
  await log(tx, v, LOGGED[step], logged(q));
});

/** Where a question can go: someone else on its desk, or a kind somewhere that somebody may read it. */
export const handChoices = (v: Viewer, q: QuestionView) => choices(prisma, v.today, { ...q, askerId: q.asker.id, answererId: q.answerer?.id ?? null });
async function choices(db: Db, today: Day, q: { askerId: string; kindId: string; deskId: string; private: boolean; answererId: string | null }) {
  const kinds = await offered(db), at = Map.groupBy(await membersOf(db, today, [...new Set([q.deskId, ...kinds.map((k) => k.deskId)])]), (m) => m.deskId);
  return {
    people: (at.get(q.deskId) ?? []).filter((m) => m.id !== q.askerId && m.id !== q.answererId).map(({ id, name, away }) => ({ id, name, away })),
    kinds: kinds.filter((k) => k.id !== q.kindId).flatMap((k) => { const to = route(at.get(k.deskId) ?? [], k.firstId, q.askerId, q.private || k.private); return to ? [{ ...k, desk: k.desk.name, to }] : []; }),
  };
}

/** To a colleague, or to a kind of question, at this desk or another. The clock goes on; the new kind sets the days. A private one stays private. */
export const handOn = (v: Viewer, id: string, to: { employeeId: string } | { kindId: string }, why: string, seq: number): Promise<void> => write(async (tx) => {
  const { q, as, next } = await hold(tx, v, id, seq), deskId = q.kind.deskId;
  if (as !== "desk") throw gone();
  if (q.state === "CLOSED") throw new Refused("This question is closed. Reload the page.");
  const can = await choices(tx, v.today, { ...q, deskId });
  if ("employeeId" in to) {
    if (to.employeeId === q.askerId && (await tx.deskMember.count({ where: { deskId, employeeId: q.askerId } }))) throw new Refused("They asked it themselves. Choose someone else.");
    if (!can.people.some((p) => p.id === to.employeeId)) throw new Refused("Choose someone else who is on this desk.");
    await add(tx, v, id, next, "HANDED", why.trim() && words(why, 500, ""), [], { deskId, toId: to.employeeId });
    await tx.helpQuestion.update({ where: { id }, data: { answererId: to.employeeId }, select: { id: true } });
    return void (await log(tx, v, "hand", logged(q), { toId: to.employeeId }));
  }
  const k = can.kinds.find((x) => x.id === to.kindId);
  if (!k) throw new Refused("Choose where it goes from the list. There may be nobody there who may read it.");
  const said = words(why, 500, "Say why it goes there. The person sees it.");
  await add(tx, v, id, next, "HANDED", said, [], { deskId: k.deskId, toId: k.to.id });
  await tx.helpQuestion.update({ where: { id }, data: { kindId: k.id, days: k.days, answererId: k.to.id, private: q.private || k.private }, select: { id: true } });
  await log(tx, v, "hand", { ...logged(q), private: q.private || k.private }, { toKindId: k.id, toDeskId: k.deskId, toId: k.to.id });
});

/* ------------------------------ Lists and counts ------------------------------ */

const NEWS = ["REPLY", "WAIT", "ANSWER", "HANDED"];
/** What someone asked, open ones first. */
export async function myQuestions(v: Viewer, page: number) {
  const where = { askerId: v.employeeId ?? "" };
  const [rows, total] = await Promise.all([
    prisma.helpQuestion.findMany({ where, orderBy: [{ closedOn: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }, { id: "asc" }], take: PAGE, skip: (page - 1) * PAGE, select: { ...Q, subject: true, entries: { where: { step: { in: NEWS } }, orderBy: { seq: "desc" }, take: 1, select: { seq: true } } } }),
    prisma.helpQuestion.count({ where }),
  ]);
  const clock = await clocks(v.today, rows.filter((q) => q.state !== "CLOSED"));
  return { total, rows: rows.map((q) => ({
    id: q.id, subject: open(q.subject, FOR.subject(q.id)), kind: q.kind.name, desk: q.kind.desk.name, private: q.private, state: q.state as State, answerer: q.answerer?.name ?? null,
    askedOn: toDay(q.askedOn), closedOn: q.closedOn && toDay(q.closedOn), unread: (q.entries[0]?.seq ?? 0) > q.seen, ...(q.state === "CLOSED" ? { due: null, late: false } : dueOf(clock.get(q.id)!, v.today)),
  })) };
}

export const SHOWS = { mine: "With you", hand: "To hand on", late: "Late", open: "All open", waiting: "Waiting for them", closed: "Closed" } as const;
export type Show = keyof typeof SHOWS;
type Open = Row & { due: Day | null; late: boolean; away: boolean };

/** Every open question the viewer reads for a desk. shortcut: all of them each time, to work out what is late; past some thousands open at once, write the due day down. */
async function openOnes(v: Viewer, m: Mine, more: Prisma.HelpQuestionWhereInput = {}): Promise<Open[]> {
  const rows = await prisma.helpQuestion.findMany({ where: { AND: [readable(v, m), { state: { not: "CLOSED" } }, more] }, select: Q });
  const [clock, at] = await Promise.all([clocks(v.today, rows), rows.length ? membersOf(prisma, v.today, [...new Set(rows.map((q) => q.kind.deskId))]) : []]);
  const here = new Set(at.filter((x) => !x.away).map((x) => `${x.deskId} ${x.id}`));
  return rows.map((q) => ({ ...q, ...dueOf(clock.get(q.id)!, v.today), away: !here.has(`${q.kind.deskId} ${q.answererId}`) }));
}

export type DeskRow = { id: string; subject: string | null; private: boolean; kind: string; desk: string; asker: string; answerer: string | null; away: boolean; state: State; due: Day | null; late: boolean; askedOn: Day; closedOn: Day | null };
/** The desk's questions. A private one doesn't say what it is about: that is read, and logged, by opening it. */
export async function deskQuestions(v: Viewer, x: { show: Show; q: string; kindId?: string; page: number }): Promise<{ rows: DeskRow[]; total: number; counts: Record<Show, number> }> {
  const m = await mine(v), like = { contains: x.q.trim().replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
  const more: Prisma.HelpQuestionWhereInput = { ...(x.kindId && { kindId: x.kindId }), ...(x.q.trim() && { asker: { OR: [{ name: like }, { number: like }] } }) };
  const closedWhere = { AND: [readable(v, m), { state: "CLOSED" }, more] }, from = (x.page - 1) * PAGE;
  const [open_, closed] = await Promise.all([openOnes(v, m, more), prisma.helpQuestion.count({ where: closedWhere })]);
  const lists: Record<Exclude<Show, "closed">, Open[]> = {
    mine: open_.filter((q) => q.answererId !== null && q.answererId === v.employeeId), hand: open_.filter((q) => q.away), late: open_.filter((q) => q.late), open: open_, waiting: open_.filter((q) => q.state === "WAITING"),
  };
  const shown: Open[] = x.show === "closed"
    ? (await prisma.helpQuestion.findMany({ where: closedWhere, orderBy: [{ closedOn: "desc" }, { id: "asc" }], take: PAGE, skip: from, select: Q })).map((q) => ({ ...q, due: null, late: q.late!, away: false }))
    : lists[x.show].sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.askedOn.getTime() - b.askedOn.getTime() || a.id.localeCompare(b.id)).slice(from, from + PAGE);
  const about = new Map((await prisma.helpQuestion.findMany({ where: { id: { in: shown.filter((q) => !q.private).map((q) => q.id) } }, select: { id: true, subject: true } })).map((s) => [s.id, open(s.subject, FOR.subject(s.id))]));
  const counts = { ...Object.fromEntries(Object.entries(lists).map(([k, l]) => [k, l.length])), closed } as Record<Show, number>;
  return { total: counts[x.show], counts, rows: shown.map((q) => ({
    id: q.id, subject: about.get(q.id) ?? null, private: q.private, kind: q.kind.name, desk: q.kind.desk.name, asker: `${q.asker.name} (${q.asker.number})`, answerer: q.answerer?.name ?? null, away: q.away,
    state: q.state as State, due: q.due, late: q.late, askedOn: toDay(q.askedOn), closedOn: q.closedOn && toDay(q.closedOn),
  })) };
}

/** For the dashboard: every open question this viewer reads for a desk, never what it is about. */
export const openQuestions = async (v: Viewer) => (await openOnes(v, await mine(v))).map((q) => ({ id: q.id, askerId: q.askerId, private: q.private, kind: q.kind.name, desk: q.kind.desk.name, answerer: q.answerer?.name ?? null, askedOn: toDay(q.askedOn), due: q.due, late: q.late }));

/** What waits for someone on a desk: open with them, and for the lead also what is late or has nobody to answer it. Never what it is about. */
export async function helpWaits(v: Viewer) {
  const m = await mine(v);
  if (!m.all.length) return [];
  const more = { OR: [{ answererId: v.employeeId, state: "OPEN" }, { kind: { deskId: { in: m.led } } }] };
  return (await openOnes({ ...v, scope: null }, m, more)).filter((q) => (q.answererId === v.employeeId && q.state === "OPEN") || (m.led.includes(q.kind.deskId) && (q.late || q.away)))
    .map((q) => ({ id: q.id, asker: q.asker.name, kind: q.kind.name, desk: q.kind.desk.name, askedOn: toDay(q.askedOn), due: q.due, late: q.late }));
}
/** Someone's questions that have something from the desk they haven't read. */
export const unreadReplies = (employeeId: string) => prisma.$queryRaw<{ id: string; kind: string; desk: string; at: Date }[]>`
  SELECT q."id", k."name" AS kind, d."name" AS desk, min(e."createdAt") AS at FROM "HelpQuestion" q JOIN "HelpEntry" e ON e."questionId" = q."id" AND e."seq" > q."seen" AND e."step" = ANY(${NEWS})
    JOIN "HelpKind" k ON k."id" = q."kindId" JOIN "Desk" d ON d."id" = k."deskId" WHERE q."askerId" = ${employeeId} GROUP BY q."id", k."id", d."id"`;

/** For whoever sets desks up: how many private questions wait at each desk, and nothing else about them (D8). */
export const privateWaiting = async (v: Viewer) => (maySetUp(v) ? prisma.$queryRaw<{ desk: string; waiting: number }[]>`
  SELECT d."name" AS desk, count(*)::int AS waiting FROM "HelpQuestion" q JOIN "HelpKind" k ON k."id" = q."kindId" JOIN "Desk" d ON d."id" = k."deskId" WHERE q."private" AND q."state" <> 'CLOSED' GROUP BY d."id" ORDER BY d."name"` : []);

/** For the lead, the last 90 days of their desks by kind. `took`: working days on average. `late`: closed late, or open and late. Cleared questions no longer count. */
export async function figures(v: Viewer) {
  const { led } = await mine(v), since = addDays(v.today, -FIGURE_DAYS);
  if (!led.length) return [];
  const [kinds, late] = await Promise.all([
    prisma.$queryRaw<{ id: string; name: string; deskId: string; desk: string; came: number; closed: number; took: number | null; late: number }[]>`
      SELECT k."id", k."name", k."deskId", d."name" AS desk, count(q."id") FILTER (WHERE q."createdAt" >= ${since}::date)::int AS came, count(q."id") FILTER (WHERE q."closedOn" >= ${since}::date)::int AS closed,
        round(avg(q."took") FILTER (WHERE q."closedOn" >= ${since}::date), 1)::float AS took, count(q."id") FILTER (WHERE q."closedOn" >= ${since}::date AND q."late")::int AS late
      FROM "HelpKind" k JOIN "Desk" d ON d."id" = k."deskId" LEFT JOIN "HelpQuestion" q ON q."kindId" = k."id" WHERE k."deskId" = ANY(${led}) GROUP BY k."id", d."id" ORDER BY d."name", k."name"`,
    openOnes({ ...v, scope: null, selves: [] }, { all: led, led }),
  ]);
  return [...Map.groupBy(kinds, (k) => k.deskId).values()].map((ks) => ({ desk: ks[0].desk, kinds: ks.map((k) => ({ name: k.name, came: k.came, closed: k.closed, took: k.took, late: k.late + late.filter((q) => q.late && q.kindId === k.id).length })) }));
}

/** A line of the log that would tell who asked something private (D8): the page that shows the log leaves the name out. */
export const hidesAsker = (l: { action: string; meta: unknown }) => { const m = l.meta as { private?: boolean; asker?: boolean } | null; return l.action.startsWith("question.") && !!m?.private && !!m.asker; };

/** For whoever looks after everyone, as a spreadsheet: facts, no words, and nothing of a private one. Not in the download of everyone: 20,000 questions would make that too big to read back. */
export async function questionsBook(v: Viewer): Promise<Buffer> {
  if (!maySetUp(v)) throw gone();
  const rows = await prisma.helpQuestion.findMany({ where: { private: false }, orderBy: [{ asker: { number: "asc" } }, { createdAt: "asc" }], select: { ...Q, took: true } });
  const said: Record<State, string> = { OPEN: "Open", WAITING: "Waiting for them", CLOSED: "Closed" };
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "question.export", entity: "question", meta: { questions: rows.length } } });
  return writeBook([{
    name: "Ordinary questions", columns: ["Employee number", "Name", "Desk", "Kind", "Asked on", "State", "Closed on", "Working days", "In time", "Answered by"],
    rows: rows.map((q) => [q.asker.number, q.asker.name, q.kind.desk.name, q.kind.name, toDay(q.askedOn), said[q.state as State], q.closedOn ? toDay(q.closedOn) : "", q.took === null ? "" : String(q.took), q.late === null ? "" : q.late ? "No" : "Yes", q.answerer?.name ?? ""]),
  }]);
}

/** Deletes questions closed longer ago than the company keeps them, with every word and file. Returns how many. */
export async function purgeQuestions(today: Day): Promise<number> {
  const { months } = await getHelp();
  const count = await prisma.$executeRaw`DELETE FROM "HelpQuestion" WHERE "state" = 'CLOSED' AND "closedOn" < ${today}::date - make_interval(months => ${months}::int)`;
  if (count) await prisma.auditLog.create({ data: { action: "question.clear", entity: "question", meta: { questions: count } } });
  return count;
}
