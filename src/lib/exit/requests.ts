/**
 * Letters people ask for, and one letter to several people (run-the-day FR-A7, FR-A8, FR-A10). The person asks; HR who look after them make the
 * letter, read it and release it, or say no with a reason. Making and releasing are in letters.ts, for every kind of letter.
 */
import { isId } from "../access";
import { prisma } from "../db";
import { why } from "../leave/entries";
import { checked, type Checked } from "../offers/files";
import { fill, knownBlanks } from "../offers/letter";
import { cleanTyped, recordTerms, type FromTemplate, type Typed } from "../offers/offers";
import { unprintable } from "../offers/pdf";
import { readsLetter } from "../offers/reach";
import { findPeople, inScope, mayManage, personOn, type Viewer } from "../people/access";
import { log, peopleWrite, Refused, type Tx } from "../people/changes";
import { showDay } from "../people/fields";
import { NOT_OUR_LETTER, offRole } from "../people/ours";
import { isUniqueViolation } from "../students";
import { theirs } from "./exits";
import { already, ANYONE, HAS_ONE, makeLetterFor, releaseLetter } from "./letters";

export const AT_ONCE = 200, STEP = 25;
const actor = (v: Viewer) => ({ id: v.userId, today: v.today });
const gone = () => new Refused("That request was not found. Reload the page.");
const over = () => new Refused("That request was answered or taken back. Reload the page.");
const forWhomFrom = (s: string) => { const w = s.trim().replace(/\s+/g, " "); if (w.length > 200) throw new Refused("Say who it is for in up to 200 characters."); return w || null; };

/* ------------------------------ Asking ------------------------------ */

/** What HR opened for asking. */
export const askable = () => prisma.letterTemplate.findMany({ where: { purpose: "GENERAL", askable: true, retired: false }, orderBy: { name: "asc" }, select: { id: true, name: true } });

export async function askLetter(v: Viewer, templateId: string, forWhom: string): Promise<string> {
  if (!v.employeeId || !v.employed) throw new Refused("Your record was not found, or you don't work here today.");
  const employeeId = v.employeeId, who = forWhomFrom(forWhom), t = (await askable()).find((x) => x.id === templateId);
  if (!t) throw new Refused("Choose a letter from the list.");
  if ((await offRole([await personOn(employeeId, v.today)])).size) throw new Refused("You are on an agency’s payroll, so your letters come from the agency.");
  if ((await unprintable([who ?? ""]))[0]) throw new Refused("Axiom can't print some of that in a letter. Say who it is for in English letters.");
  try {
    return await prisma.$transaction(async (tx) => {
      const { id } = await tx.letterRequest.create({ data: { employeeId, templateId, forWhom: who }, select: { id: true } });
      await log(tx, actor(v), "letter.ask", employeeId, { request: id, template: t.name });
      return id;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused("You have already asked for this one. HR will answer here.");
    throw e;
  }
}

/** The person's own, newest first. */
export async function myAsks(v: Viewer) {
  const rows = v.employeeId ? await prisma.letterRequest.findMany({
    where: { employeeId: v.employeeId, state: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 20,
    select: { id: true, forWhom: true, state: true, answer: true, createdAt: true, template: { select: { name: true } } },
  }) : [];
  return rows.map(({ template, ...r }) => ({ ...r, template: template.name }));
}

type Waiting = { state: string; fileId: string | null; employeeId: string };
/** Ends a request that still waits; a letter HR made for it and didn't release goes with it. */
async function close(tx: Tx, v: Viewer, id: string, r: Waiting, data: { state: string; answer?: string; answeredById?: string; answeredAt?: Date }, what: string) {
  if (r.state !== "WAITING") throw over();
  if (r.fileId) await tx.employeeFile.deleteMany({ where: { id: r.fileId, releasedAt: null } });
  await tx.letterRequest.update({ where: { id }, data: { ...data, fileId: null }, select: { id: true } });
  await log(tx, actor(v), what, r.employeeId, { request: id });
}
export const cancelAsk = (v: Viewer, id: string) => peopleWrite(async (tx) => {
  const r = isId(id) && v.employeeId ? await tx.letterRequest.findFirst({ where: { id, employeeId: v.employeeId }, select: { state: true, fileId: true, employeeId: true } }) : null;
  if (!r) throw gone();
  await close(tx, v, id, r, { state: "CANCELLED" }, "letter.ask.cancel");
});

/* ------------------------------ Answering ------------------------------ */

/** What waits for this HR user: requests of people they look after, never their own (BR-1). */
export async function letterAsks(v: Viewer) {
  const rows = v.scope ? await prisma.letterRequest.findMany({
    where: { state: "WAITING" }, orderBy: { createdAt: "asc" },
    select: { id: true, employeeId: true, templateId: true, forWhom: true, createdAt: true, fileId: true, file: { select: { name: true, number: true } }, template: { select: { name: true } } },
  }) : [];
  const people = await lookedAfter(v, rows.map((r) => r.employeeId));
  return rows.flatMap(({ template, ...r }) => { const p = people.get(r.employeeId); return p && p.status !== "left" ? [{ ...r, template: template.name, name: p.name, number: p.number }] : []; });
}
const lookedAfter = async (v: Viewer, ids: string[]) => new Map((ids.length ? await findPeople(v, [...new Set(ids)], "full") : []).filter((p) => mayManage(v, p)).map((p) => [p.id, p]));

async function toAnswer(v: Viewer, id: string) {
  const r = isId(id) ? await prisma.letterRequest.findUnique({ where: { id }, select: { employeeId: true, forWhom: true, state: true } }) : null;
  if (!r || !(await theirs(v, r.employeeId))) throw gone();
  if (r.state !== "WAITING") throw over();
  return r;
}
/** The letter for a request, for HR to read. Releasing it (releaseLetter) is the yes. */
export async function makeAsked(v: Viewer, id: string, x: FromTemplate | { file: Checked }): Promise<string> {
  const r = await toAnswer(v, id);
  return makeLetterFor(v, r.employeeId, "GENERAL", x, { forWhom: r.forWhom, askId: id });
}
export async function declineAsk(v: Viewer, id: string, reason: string): Promise<void> {
  await toAnswer(v, id);
  const answer = why(reason, "Give a reason. They will read it.");
  await peopleWrite(async (tx) => {
    const r = await tx.letterRequest.findUnique({ where: { id }, select: { state: true, fileId: true, employeeId: true } });
    if (!r) throw gone();
    await close(tx, v, id, r, { state: "DECLINED", answer, answeredById: v.userId, answeredAt: new Date() }, "letter.ask.decline");
  });
}

/** Letters on request that were made and not released, newest first, of the people this HR user looks after. */
export async function letterDrafts(v: Viewer) {
  const rows = v.scope ? await prisma.employeeFile.findMany({ where: { purpose: "GENERAL", releasedAt: null }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: { id: true, name: true, number: true, employeeId: true, createdAt: true } }) : [];
  const names = await lookedAfter(v, rows.map((r) => r.employeeId));
  return rows.flatMap((r) => { const p = names.get(r.employeeId); return p ? [{ ...r, person: p.name }] : []; });
}
/** Each on its own, so one that can't go doesn't hold up the rest. */
export async function releaseMany(v: Viewer, ids: string[]): Promise<{ released: number; left: Left[] }> {
  if (ids.length > STEP) throw new Refused(`Send up to ${STEP} at a time.`);
  const left: Left[] = [];
  for (const id of ids) {
    try { await releaseLetter(v, id); } catch (e) {
      if (!(e instanceof Refused)) throw e;
      left.push({ id, name: "", why: e.message });
    }
  }
  return { released: ids.length - left.length, left };
}

/** Is this number ours? The letter it belongs to, within the people this HR user looks after. */
export async function findNumber(v: Viewer, number: string) {
  const f = v.scope && number.trim() ? await prisma.employeeFile.findFirst({ where: { number: number.trim() }, select: { id: true, name: true, purpose: true, number: true, employeeId: true, createdAt: true, releasedAt: true, exit: { select: { state: true } } } }) : null;
  const p = f && (await theirs(v, f.employeeId));
  return p ? { id: f.id, name: f.name, number: f.number!, person: p.name, employeeId: p.id, madeAt: f.createdAt, releasedAt: f.releasedAt, stands: !f.exit || f.exit.state === "CONFIRMED", opens: !v.staff || readsLetter(v.staff, f.purpose) } : null;
}

/* ------------------------------ Several at once ------------------------------ */

export type Many = { templateId: string; ids: string[]; typed: Typed; forWhom: string };
export type Left = { id: string; name: string; why: string };
/** Before anything is made: who gets it, who doesn't and why, and how the first one reads. People this HR user doesn't look after aren't named. */
export async function checkMany(v: Viewer, x: Many): Promise<{ ready: string[]; left: Left[]; sample: { name: string; text: string } | null }> {
  if (!v.scope) throw new Refused("That page was not found.");
  if (x.ids.length > AT_ONCE) throw new Refused(`Choose up to ${AT_ONCE} people at a time.`);
  const t = isId(x.templateId) ? await prisma.letterTemplate.findUnique({ where: { id: x.templateId }, select: { name: true, body: true, purpose: true, retired: true } }) : null;
  if (!t || t.purpose !== "GENERAL" || t.retired) throw new Refused("Choose a letter template from the list.");
  const known = knownBlanks("GENERAL"), typed = cleanTyped(x.typed), forWhom = forWhomFrom(x.forWhom) ?? ANYONE;
  const people = (await findPeople(v, x.ids.filter(isId), "full")).filter((p) => inScope(v.scope, p));
  const [terms, agency, have] = await Promise.all([
    recordTerms(people), offRole(people),
    prisma.employeeFile.findMany({ where: { employeeId: { in: people.map((p) => p.id) }, purpose: "GENERAL", ...already() }, select: { employeeId: true, name: true } }),
  ]);
  const made = people.map((p) => ({ p, ...fill(t.body, { ...terms.get(p.id), today: showDay(v.today), "for whom": forWhom, "letter number": `${v.today.slice(0, 4)}-00000` }, typed, known) }));
  const asks = made[0]?.empty.filter((k) => !known.includes(k)) ?? [];
  if (asks.length) throw new Refused(`The letter still needs: ${asks.join(", ")}.`);
  const odd = await unprintable(made.map((m) => m.text)), ready: typeof made = [], left: Left[] = [];
  made.forEach((m, i) => {
    const file = checked(new Uint8Array(), "pdf", `${t.name} ${m.p.name}`).name; // as makeLetterFor names it
    const no = v.selves.includes(m.p.id) ? "This is you."
      : m.p.status !== "active" && m.p.status !== "notice" ? "Doesn't work here today."
      : agency.has(m.p.id) ? NOT_OUR_LETTER
      : m.empty.length ? `No ${m.empty.join(", no ")} on record.`
      : have.some((f) => f.employeeId === m.p.id && f.name === file) ? HAS_ONE : odd[i];
    if (no) left.push({ id: m.p.id, name: m.p.name, why: no });
    else ready.push(m);
  });
  return { ready: ready.map((m) => m.p.id), left, sample: ready[0] ? { name: ready[0].p.name, text: ready[0].text } : null };
}

/** Makes them, for HR to read and release. The page sends a few at a time; pressing again makes only those still missing. */
export async function issueMany(v: Viewer, x: Many): Promise<{ made: string[]; left: Left[] }> {
  if (x.ids.length > STEP) throw new Refused(`Send up to ${STEP} at a time.`);
  const { ready, left } = await checkMany(v, x), made: string[] = [];
  const names = new Map((await findPeople(v, ready, "full")).map((p) => [p.id, p.name]));
  for (const id of ready) {
    try {
      made.push(await makeLetterFor(v, id, "GENERAL", { templateId: x.templateId, typed: x.typed }, { forWhom: forWhomFrom(x.forWhom), once: true }));
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      left.push({ id, name: names.get(id) ?? "", why: e.message });
    }
  }
  return { made, left };
}
