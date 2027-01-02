/** People with experience whom HR added and who have no job here yet (experienced-candidates, ADR-017). Who may see or change them is asked before: reach.ts, `allOpenings`. */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { sameText } from "../groups";
import { bringIn, detailsFrom, refuseUnagreed, resumeIn, type Resume } from "../openings/apply";
import { holdOpening } from "../openings/openings";
import { allOpenings } from "../openings/reach";
import { Refused, type Actor, type Tx } from "../people/changes";
import { toDay, type Day } from "../people/fields";
import { text } from "../people/form";
import type { ResumeKind } from "../resume";
import { openBytes, sealBytes } from "../secrets";
import type { SessionUser } from "../session";
import { isUniqueViolation } from "../students";
import { factsOf } from "./facts";
import { toldOf } from "./told";

export const CONSENT = "Someone in HR added these details, and confirmed that the person agreed to being considered for jobs here and to us keeping them. If they don’t join, it is all deleted: within 12 months of the job closing, or 12 months from that day if they have no job yet.";
const GONE = "This person is no longer here. They were given a job or deleted.";

/** Twelve months after they agreed. */
export function lastDayOf(agreed: Day): Date {
  const d = new Date(agreed);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  if (d.getUTCDate() !== Number(agreed.slice(8))) d.setUTCDate(0); // agreed on 29 February
  return d;
}

export const sealFile = ({ bytes, ...r }: Resume, id: string) => ({ ...r, data: new Uint8Array(sealBytes(bytes, `prospect-file:${id}`)) });
const unseal = ({ name, type, size, sha256, data }: { name: string; type: string; size: number; sha256: string; data: Uint8Array }, id: string): Resume => ({ name, type: type as ResumeKind, size, sha256, bytes: openBytes(data, `prospect-file:${id}`) });
const log = (tx: Tx, actor: Actor, action: string, id: string) => tx.auditLog.create({ data: { actorId: actor.id, action: `prospect.${action}`, entity: "prospect", entityId: id } });

/** Held until the write is saved: of two at once, the second sees what the first did. */
async function hold(tx: Tx, id: string) {
  if (!isId(id) || !(await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Prospect" WHERE "id" = ${id} FOR UPDATE`).length) throw new Refused(GONE);
  return tx.prospect.findUniqueOrThrow({ where: { id }, include: { file: true } });
}

export async function addProspect(actor: Actor & { today: Day }, f: FormData): Promise<string> {
  const id = randomUUID(), formKey = text(f, "key", 100) || null, data = detailsFrom(f);
  refuseUnagreed(f);
  const resume = await resumeIn(f);
  const sent = () => (formKey ? prisma.prospect.findFirst({ where: { formKey }, select: { id: true } }) : null);
  const before = await sent();
  if (before) return before.id;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.prospect.create({ data: { ...data, id, formKey, consentText: CONSENT, consentAt: new Date(), deleteOn: lastDayOf(actor.today), addedById: actor.id, ...(resume && { file: { create: sealFile(resume, id) } }) }, select: { id: true } });
      await log(tx, actor, "create", id);
    });
    return id;
  } catch (e) {
    const other = isUniqueViolation(e) && (await sent()); // the same form, pressed twice at once
    if (other) return other.id;
    throw e;
  }
}

export const prospectFor = async (id: string) => (isId(id) ? prisma.prospect.findUnique({ where: { id }, include: { file: { select: { name: true, size: true } } } }) : null);

/** What they agreed to, and the day they go, stay as they were. */
export async function changeProspect(actor: Actor, id: string, f: FormData): Promise<void> {
  const data = detailsFrom(f), resume = await resumeIn(f);
  await prisma.$transaction(async (tx) => {
    const was = await hold(tx, id), { notice, lastDay, ...profile } = (was.profile ?? {}) as Record<string, Prisma.JsonValue>;
    // Another notice than the one they gave: what they said about it no longer holds.
    await tx.prospect.update({ where: { id }, data: { ...data, ...(notice && data.noticeDays !== was.noticeDays && { profile }) }, select: { id: true } });
    if (resume) await tx.prospectFile.upsert({ where: { prospectId: id }, create: { prospectId: id, ...sealFile(resume, id) }, update: sealFile(resume, id), select: { prospectId: true } });
    await log(tx, actor, "change", id);
  });
}

export async function deleteProspect(actor: Actor, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await hold(tx, id);
    await tx.prospect.delete({ where: { id }, select: { id: true } });
    await log(tx, actor, "delete", id);
  });
}

/** Their resume, for whoever has all openings. Logged first: no entry, no file (BR-6). */
export async function openProspectFile(u: SessionUser, id: string): Promise<{ bytes: Uint8Array; type: ResumeKind; name: string } | null> {
  const file = allOpenings(u, "SEE") && isId(id) ? await prisma.prospectFile.findUnique({ where: { prospectId: id } }) : null;
  if (!file) return null;
  const { bytes, type, name } = unseal(file, id);
  await prisma.auditLog.create({ data: { actorId: u.id, action: "prospect.open", entity: "prospect", entityId: id } });
  return { bytes, type, name };
}

/** Into a job with everything they have, and out of here: both or neither (FR-6). From then on that job's rules count. */
export async function putInJob(actor: Actor, prospectId: string, openingId: string): Promise<string> {
  const id = randomUUID();
  await prisma.$transaction(async (tx) => {
    const o = await holdOpening(tx, openingId), p = await hold(tx, prospectId);
    if (p.email && (await tx.application.count({ where: { openingId, withdrawnAt: null, email: sameText(p.email) } }))) throw new Refused("Someone with this email is already in that job.");
    const { name, email, phone, link, note, source, consentAt, consentText } = p;
    await bringIn(tx, actor, o, { id, name, email, phone, link, note, source, ...factsOf(p), ...toldOf(p, id), statusHash: p.statusHash, consentAt, consentText }, p.file && unseal(p.file, p.id), { waited: p.id });
    await tx.prospect.delete({ where: { id: p.id }, select: { id: true } });
  });
  return id;
}

/** Hourly: whoever agreed 12 months ago and still has no job (BR-3). Safe to run twice. */
export async function purgeProspects(today: Day): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const gone = await tx.$queryRaw<{ id: string }[]>`DELETE FROM "Prospect" WHERE "deleteOn" <= ${toDay(new Date(today))}::date RETURNING "id"`;
    if (gone.length) await tx.auditLog.createMany({ data: gone.map(({ id }) => ({ action: "prospect.purge", entity: "prospect", entityId: id })) });
  });
}
