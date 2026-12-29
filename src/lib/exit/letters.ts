/**
 * Letters for people who are confirmed or leave (time-and-exit FR-B3, FR-B12). Sealed like every other document. HR makes one, reads it, then
 * releases it; until then only HR sees it. A manager never does. A leaving letter counts only while its exit stands.
 */
import { randomUUID } from "node:crypto";
import { isId } from "../access";
import { prisma } from "../db";
import { why } from "../leave/entries";
import type { Checked } from "../offers/files";
import type { Purpose } from "../offers/letter";
import { needKey, recordLetter, type FromTemplate } from "../offers/offers";
import { personOn, type Viewer } from "../people/access";
import { log, peopleWrite, Refused, type Tx } from "../people/changes";
import { showDay } from "../people/fields";
import { openBytes, sealBytes } from "../secrets";
import { change, did, findExit, theirs } from "./exits";
import { probationOf } from "./probation";

export type ForPeople = Exclude<Purpose, "OFFER">;
const MOST = 20;
const sealFor = (id: string) => `employee-file:${id}`;
const actor = (v: Viewer) => ({ id: v.userId, today: v.today });
const gone = () => new Refused("That letter was not found. Reload the page.");
/** What the person may open: released, and for a leaving letter, still true. */
const forThem = { releasedAt: { not: null }, OR: [{ exitId: null }, { exit: { state: "CONFIRMED" } }] };

/** The caller has checked who asks: `mine` for the person, all of them for HR. */
export const lettersOf = (employeeId: string, mine: boolean, exitId?: string) => prisma.employeeFile.findMany({
  where: { employeeId, ...(mine && forThem), ...(exitId && { exitId }) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  select: { id: true, name: true, purpose: true, size: true, createdAt: true, releasedAt: true, exitId: true },
});

/** Makes a letter, or stores one that was uploaded. One with the same name that isn't released yet is replaced. */
export async function makeLetterFor(v: Viewer, employeeId: string, purpose: ForPeople, x: FromTemplate | { file: Checked }): Promise<string> {
  const p = await theirs(v, employeeId);
  if (!p) throw new Refused("Employee not found.");
  needKey();
  const exit = purpose === "LEAVING" ? await prisma.exit.findFirst({ where: { state: "CONFIRMED", period: { employeeId } }, orderBy: { createdAt: "desc" }, select: { id: true } }) : null;
  const held = exit && (await findExit(v, exit.id))?.exit;
  if (purpose === "LEAVING" && !held?.lastDay) throw new Refused("Confirm the last day first.");
  if (purpose === "CONFIRMATION" && (await probationOf(employeeId))?.decision !== "CONFIRMED") throw new Refused("Confirm them first.");
  let f: Checked;
  if ("file" in x) f = x.file;
  else {
    const t = await prisma.letterTemplate.findUnique({ where: { id: x.templateId }, select: { name: true } });
    // As they were on their last day: a move planned for later never happened.
    const at = held?.lastDay ? await personOn(employeeId, held.lastDay) : p;
    f = await recordLetter(x, at, v.today, `${t?.name ?? "Letter"} ${p.name}`, purpose, held?.lastDay ? { "last day": showDay(held.lastDay) } : {});
  }
  const id = randomUUID(), exitId = held?.id ?? null;
  const save = async (tx: Tx) => {
    await tx.employeeFile.deleteMany({ where: { employeeId, exitId, purpose, name: f.name, releasedAt: null } });
    if ((await tx.employeeFile.count({ where: { employeeId } })) >= MOST) throw new Refused(`Keep it to ${MOST} letters a person.`);
    await tx.employeeFile.create({ data: { id, employeeId, exitId, purpose, name: f.name, type: f.type, size: f.size, sha256: f.sha256, data: new Uint8Array(sealBytes(f.bytes, sealFor(id))), createdById: v.userId }, select: { id: true } });
    if (exitId) await did(tx, v, employeeId, exitId, "letter made", { file: f.name });
    else await log(tx, actor(v), "letter.make", employeeId, { file: id, name: f.name });
  };
  // Held with its exit, so a letter can't be made for one that was just cancelled, or with a day that just changed.
  if (exitId) await change(v, exitId, async (tx, e) => { if (e.lastDay !== held!.lastDay) throw new Refused("The last day just changed. Make the letter again."); await save(tx); }, true);
  else await peopleWrite(save);
  return id;
}

/** The letter, logged before it is handed over; null to anyone it isn't for. */
export async function openEmployeeFile(v: Viewer, id: string) {
  const f = isId(id) ? await prisma.employeeFile.findUnique({ where: { id }, select: { employeeId: true, name: true } }) : null;
  if (!f) return null;
  const own = f.employeeId === v.employeeId && (await prisma.employeeFile.count({ where: { id, ...forThem } })) > 0;
  if (!own && !(await theirs(v, f.employeeId))) return null;
  const { data } = await prisma.employeeFile.findUniqueOrThrow({ where: { id }, select: { data: true } });
  const bytes = openBytes(data, sealFor(id));
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "employee.letter.open", entity: "employee", entityId: f.employeeId, meta: { file: id } } });
  return { bytes, type: "pdf" as const, name: f.name };
}

/** One HR may still change: not released yet. */
async function draft(v: Viewer, id: string, fn: (tx: Tx, f: { employeeId: string; exitId: string | null; purpose: string; name: string }) => Promise<unknown>) {
  const find = (db: Tx | typeof prisma) => db.employeeFile.findUnique({ where: { id }, select: { employeeId: true, exitId: true, purpose: true, name: true, releasedAt: true } });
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
  await tx.employeeFile.delete({ where: { id }, select: { id: true } });
  if (f.exitId) await did(tx, v, f.employeeId, f.exitId, "letter removed", { file: f.name });
  else await log(tx, actor(v), "letter.remove", f.employeeId, { file: id, name: f.name });
});
export const releaseConfirmation = (v: Viewer, id: string) => draft(v, id, async (tx, f) => {
  if (f.purpose !== "CONFIRMATION") throw gone();
  await tx.employeeFile.update({ where: { id }, data: { releasedAt: new Date() }, select: { id: true } });
  await log(tx, actor(v), "letter.release", f.employeeId, { file: id, name: f.name });
});

/** All of an exit's letters at once: when what they wait for is done, or earlier with a reason. */
export const releaseLetters = (v: Viewer, exitId: string, reason: string) => change(v, exitId, async (tx, e) => {
  if (e.state !== "CONFIRMED") throw new Refused("Confirm the last day first.");
  const open = await tx.exitTask.findMany({ where: { exitId, needed: true, doneAt: null }, orderBy: [{ days: "asc" }, { id: "asc" }], select: { name: true } });
  const said = open.length ? why(reason, `Still open: ${open.map((t) => t.name).join(", ")}. Say why the letters go out before that.`) : null;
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
