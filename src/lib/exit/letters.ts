/**
 * Letters for people who are confirmed or leave (time-and-exit FR-B3, FR-B12), or need one for something else (run-the-day FR-A7). Sealed like every other document. HR makes one, reads it, then
 * releases it; until then only HR sees it. A manager never does. A leaving letter counts only while its exit stands.
 */
import { createHash, randomUUID } from "node:crypto";
import { isId } from "../access";
import { prisma } from "../db";
import { why } from "../leave/entries";
import type { Checked, FileType } from "../offers/files";
import type { Purpose } from "../offers/letter";
import { readsLetter } from "../offers/reach";
import { needKey, recordLetter, recordTerms, type FromTemplate, type RecordTerms } from "../offers/offers";
import { personOn, type Person, type Viewer } from "../people/access";
import { log, peopleWrite, Refused, type Tx } from "../people/changes";
import { isDay, showDay, toDay, type Day } from "../people/fields";
import { NOT_OUR_LETTER, offRole } from "../people/ours";
import { openBytes, sealBytes } from "../secrets";
import { change, did, findExit, itemsOf, theirs, waitFor } from "./exits";
import { probationOf } from "./probation";

export type ForPeople = Exclude<Purpose, "OFFER">;
const MOST = 100;
/** Kept for one person: letters made here and documents HR added. */
export const roomFor = async (tx: Tx, employeeId: string) => { if ((await tx.employeeFile.count({ where: { employeeId } })) >= MOST) throw new Refused(`Keep it to ${MOST} letters and documents a person.`); };
/** Who a letter is for, when nobody says. */
export const ANYONE = "whom it may concern";
export const sealFor = (id: string) => `employee-file:${id}`;
const actor = (v: Viewer) => ({ id: v.userId, today: v.today });
const worksHere = (p: Person) => p.status === "active" || p.status === "notice";
const gone = () => new Refused("That letter was not found. Reload the page.");
/** What the person may open: released, and for a leaving letter, still true. */
const forThem = { releasedAt: { not: null }, OR: [{ exitId: null }, { exit: { state: "CONFIRMED" } }] };

/** The caller has checked who asks: `mine` for the person, all of them for HR. */
export const lettersOf = (employeeId: string, mine: boolean, exitId?: string) => prisma.employeeFile.findMany({
  where: { employeeId, ...(mine && forThem), ...(exitId && { exitId }) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  select: { id: true, name: true, number: true, purpose: true, size: true, createdAt: true, releasedAt: true, exitId: true, added: true, datedOn: true, promotedOn: true, exit: { select: { state: true } } },
});

/** The next number of the year. Taken on its own, so two letters made at once never share one; a letter that isn't kept leaves a gap. */
async function nextNumber(today: Day): Promise<string> {
  const year = Number(today.slice(0, 4));
  const [{ last }] = await prisma.$queryRaw<{ last: number }[]>`
    INSERT INTO "LetterCount" ("year", "last") VALUES (${year}, 1) ON CONFLICT ("companyId", "year") DO UPDATE SET "last" = "LetterCount"."last" + 1 RETURNING "last"`;
  return `${year}-${String(last).padStart(5, "0")}`;
}
const recordNow = async (p: Person, promotion?: RecordTerms) => { const t = (await recordTerms([p])).get(p.id); return createHash("sha256").update(JSON.stringify(promotion ? [t, promotion] : t)).digest("hex"); };
/** What a promotion moved, from what to what; null when nothing that counts on that day is marked as one. */
async function promotionOn(employeeId: string, day: Day): Promise<RecordTerms | null> {
  const on = new Date(day), item = { item: { select: { name: true } } };
  const rows = await prisma.employmentChange.findMany({ where: { employeeId, startsOn: on, current: true, promotion: true }, orderBy: { field: "asc" }, select: { field: true, ...item } });
  const terms: RecordTerms = { "promotion date": showDay(day) };
  for (const { field, item: now } of rows) {
    const was = await prisma.employmentChange.findFirst({ where: { employeeId, field, current: true, startsOn: { lt: on } }, orderBy: { startsOn: "desc" }, select: item });
    const what = field === "GRADE" ? "grade" : "designation";
    terms[`old ${what}`] = was?.item?.name;
    terms[`new ${what}`] = now?.name;
  }
  return rows.length ? terms : null;
}
/** Made in the last day, or not released yet: the same letter again would be one too many. */
export const already = () => ({ OR: [{ releasedAt: null }, { createdAt: { gte: new Date(Date.now() - 86_400_000) } }] });
export const HAS_ONE = "Has this one already.";

/**
 * Makes a letter, or stores one that was uploaded. One with the same name that isn't released yet is replaced.
 * `askId`: the request it answers. `once`: refused when they have this one already. `promotedOn`: which promotion a promotion letter is about.
 */
export async function makeLetterFor(v: Viewer, employeeId: string, purpose: ForPeople, x: FromTemplate | { file: Checked }, more: { forWhom?: string | null; askId?: string; once?: boolean; promotedOn?: Day } = {}): Promise<string> {
  const p = await theirs(v, employeeId);
  if (!p) throw new Refused("Employee not found.");
  if (!worksHere(p) && (purpose === "GENERAL" || purpose === "PROMOTION")) throw new Refused("They don't work here today.");
  needKey();
  const exit = purpose === "LEAVING" ? await prisma.exit.findFirst({ where: { state: "CONFIRMED", period: { employeeId } }, orderBy: { createdAt: "desc" }, select: { id: true } }) : null;
  const held = exit && (await findExit(v, exit.id))?.exit;
  if (purpose === "LEAVING" && !held?.lastDay) throw new Refused("Confirm the last day first.");
  if (purpose === "CONFIRMATION" && (await probationOf(employeeId))?.decision !== "CONFIRMED") throw new Refused("Confirm them first.");
  const promotedOn = purpose === "PROMOTION" && isDay(more.promotedOn) ? more.promotedOn : null, promotion = promotedOn && (await promotionOn(employeeId, promotedOn));
  if (purpose === "PROMOTION" && !promotion) throw new Refused("That change isn’t marked as a promotion. Reload the page.");
  // The time here the letter is about: the one that ended, for a leaving letter.
  if ((await offRole([held?.lastDay ? await personOn(employeeId, held.lastDay) : p])).size) throw new Refused(NOT_OUR_LETTER);
  let f: Checked, number = "", madeFrom: string | null = null;
  const take = async () => (number = await nextNumber(v.today));
  // As they were on their last day: a move planned for later never happened. Or as they are from the promotion on.
  const about = held?.lastDay ?? promotedOn, at = about ? await personOn(employeeId, about) : p;
  if ("file" in x) { f = x.file; await take(); } // on record only: Axiom doesn't change a file someone else made
  else {
    const t = await prisma.letterTemplate.findUnique({ where: { id: x.templateId }, select: { name: true } });
    f = await recordLetter(x, at, v.today, `${t?.name ?? "Letter"} ${p.name}`, purpose, held?.lastDay ? { "last day": showDay(held.lastDay) } : promotion || { "for whom": more.forWhom || ANYONE }, take);
    if (!held) madeFrom = await recordNow(at, promotion || undefined);
  }
  if (promotion) madeFrom = await recordNow(at, promotion); // an uploaded one too: it is about this promotion
  const id = randomUUID(), exitId = held?.id ?? null;
  const save = async (tx: Tx) => {
    if (more.once && (await tx.employeeFile.count({ where: { employeeId, purpose, name: f.name, ...already() } }))) throw new Refused(HAS_ONE);
    const ask = more.askId ? await tx.letterRequest.findUnique({ where: { id: more.askId }, select: { state: true, fileId: true } }) : null;
    if (more.askId && ask?.state !== "WAITING") throw new Refused("That request was answered or taken back. Reload the page.");
    // The draft for a request says whom it is for. Another one in its place would leave that request open for good.
    if ((await tx.letterRequest.count({ where: { state: "WAITING", id: more.askId && { not: more.askId }, file: { employeeId, purpose, name: f.name, releasedAt: null } } }))) throw new Refused("They asked for this one, and a letter for it is waiting. Release that one under Letters.");
    await tx.employeeFile.deleteMany({ where: { releasedAt: null, OR: [{ employeeId, exitId, purpose, name: f.name, added: false, promotedOn: promotedOn && new Date(promotedOn) }, ...(ask?.fileId ? [{ id: ask.fileId }] : [])] } });
    await roomFor(tx, employeeId);
    await tx.employeeFile.create({ data: { id, employeeId, exitId, purpose, number, madeFrom, promotedOn: promotedOn && new Date(promotedOn), name: f.name, type: f.type, size: f.size, sha256: f.sha256, data: new Uint8Array(sealBytes(f.bytes, sealFor(id))), createdById: v.userId }, select: { id: true } });
    if (more.askId) await tx.letterRequest.update({ where: { id: more.askId }, data: { fileId: id }, select: { id: true } });
    if (exitId) await did(tx, v, employeeId, exitId, "letter made", { file: f.name });
    else await log(tx, actor(v), "letter.make", employeeId, { file: id, name: f.name, number });
  };
  // Held with its exit, so a letter can't be made for one that was just cancelled, or with a day that just changed.
  if (exitId) await change(v, exitId, async (tx, e) => { if (e.lastDay !== held!.lastDay) throw new Refused("The last day just changed. Make the letter again."); await save(tx); }, true);
  else await peopleWrite(save);
  return id;
}

/** The letter, logged before it is handed over; null to anyone it isn't for. */
export async function openEmployeeFile(v: Viewer, id: string) {
  const f = isId(id) ? await prisma.employeeFile.findUnique({ where: { id }, select: { employeeId: true, name: true, type: true, purpose: true } }) : null;
  if (!f) return null;
  const own = f.employeeId === v.employeeId && (await prisma.employeeFile.count({ where: { id, ...forThem } })) > 0;
  if (!own && (!(await theirs(v, f.employeeId)) || (v.staff && !readsLetter(v.staff, f.purpose)))) return null;
  const { data } = await prisma.employeeFile.findUniqueOrThrow({ where: { id }, select: { data: true } });
  const bytes = openBytes(data, sealFor(id));
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "employee.letter.open", entity: "employee", entityId: f.employeeId, meta: { file: id } } });
  return { bytes, type: f.type as FileType, name: f.name };
}

/** One HR may still change: not released yet. */
async function draft(v: Viewer, id: string, fn: (tx: Tx, f: { employeeId: string; exitId: string | null; purpose: string; name: string; madeFrom: string | null; added: boolean; promotedOn: Date | null }) => Promise<unknown>) {
  const find = (db: Tx | typeof prisma) => db.employeeFile.findUnique({ where: { id }, select: { employeeId: true, exitId: true, purpose: true, name: true, madeFrom: true, added: true, promotedOn: true, releasedAt: true } });
  const was = isId(id) ? await find(prisma) : null;
  if (!was || !(await theirs(v, was.employeeId))) throw gone();
  await peopleWrite(async (tx) => {
    const f = await find(tx);
    if (!f) throw gone();
    if (f.releasedAt) throw new Refused("That letter is already released.");
    await fn(tx, f);
  });
}
export const removeDraft = (v: Viewer, id: string) => draft(v, id, async (tx, f) => {
  if (f.added) throw new Refused("Say why you take it off. Reload the page.");
  await tx.employeeFile.delete({ where: { id }, select: { id: true } });
  if (f.exitId) await did(tx, v, f.employeeId, f.exitId, "letter removed", { file: f.name });
  else await log(tx, actor(v), "letter.remove", f.employeeId, { file: id, name: f.name });
});
/** One letter that belongs to no exit. It says what the record says now, or it stays; and it answers the request it was made for. */
export const releaseLetter = (v: Viewer, id: string) => draft(v, id, async (tx, f) => {
  if (f.exitId) throw gone();
  const p = await personOn(f.employeeId, v.today);
  if (!worksHere(p) && (f.purpose === "GENERAL" || f.promotedOn)) throw new Refused(`“${f.name}”: they don't work here today. Remove it.`);
  if (f.promotedOn) {
    const day = toDay(f.promotedOn), promotion = await promotionOn(f.employeeId, day);
    if (!promotion || f.madeFrom !== (await recordNow(await personOn(f.employeeId, day), promotion))) throw new Refused(`“${f.name}”: the promotion has changed since this letter was made. Make it again, or remove it.`);
  } else if (f.madeFrom && f.madeFrom !== (await recordNow(p))) throw new Refused(`“${f.name}”: their record has changed since this letter was made. Make it again, or remove it.`);
  await tx.employeeFile.update({ where: { id }, data: { releasedAt: new Date() }, select: { id: true } });
  await tx.letterRequest.updateMany({ where: { fileId: id, state: "WAITING" }, data: { state: "DONE", answeredById: v.userId, answeredAt: new Date() } });
  await log(tx, actor(v), "letter.release", f.employeeId, { file: id, name: f.name });
});

/** All of an exit's letters at once: when what they wait for is done, or earlier with a reason. */
export const releaseLetters = (v: Viewer, exitId: string, reason: string) => change(v, exitId, async (tx, e) => {
  if (e.state !== "CONFIRMED") throw new Refused("Confirm the last day first.");
  const tasks = await tx.exitTask.findMany({ where: { exitId, needed: true, doneAt: null }, orderBy: [{ days: "asc" }, { id: "asc" }], select: { name: true } });
  const open = waitFor(tasks.map((t) => ({ ...t, needed: true, done: false })), await itemsOf(e, tx));
  const said = open.length ? why(reason, `Still open: ${open.join(", ")}. Say why the letters go out before that.`) : null;
  const moved = await tx.auditLog.findFirst({
    where: { action: "employee.exit", entityId: e.employeeId, AND: [{ meta: { path: ["exitId"], equals: exitId } }, { meta: { path: ["did"], equals: "dates changed" } }] }, orderBy: { createdAt: "desc" }, select: { createdAt: true },
  });
  const old = moved && (await tx.employeeFile.findFirst({ where: { exitId, releasedAt: null, createdAt: { lt: moved.createdAt } }, select: { name: true } }));
  if (old) throw new Refused(`“${old.name}” was made before the last day changed. Make it again, or remove it.`);
  const { count } = await tx.employeeFile.updateMany({ where: { exitId, releasedAt: null }, data: { releasedAt: new Date() } });
  if (!count) throw new Refused("There is no letter waiting to be released.");
  await tx.exit.update({ where: { id: exitId }, data: { lettersReleasedAt: new Date(), lettersReleasedById: v.userId, ...(said && { releaseWhy: said }) }, select: { id: true } });
  await did(tx, v, e.employeeId, exitId, "letters released", said ? { why: said } : {});
}, true);
