/** Kinds of question a desk answers, who to contact about harassment, and how long questions are kept (run-the-day FR-C1, FR-C9, D9). */
import { prisma } from "../db";
import type { Viewer } from "../people/access";
import { Refused } from "../people/changes";
import { dbStore } from "../settings";
import { named } from "../time/setup";
import { change, log, same } from "./desks";

export type HelpKindInput = { deskId: string; name: string; days: number; firstId: string | null; private: boolean };
const gone = () => new Refused("That kind was not found. Reload the page.");
/** A complaint must never land with the wrong people, so no desk takes them (D9). */
const HARASSMENT = /harr?ass|\bposh\b|sexual|molest/i;

/** A kind stays at the desk it was made for: its questions are that desk's. Saving one that was taken off offers it again. */
export const saveHelpKind = (v: Viewer, id: string | null, x: HelpKindInput): Promise<string> => change(v, async (tx) => {
  const name = named(x.name), was = id === null ? null : await tx.helpKind.findUnique({ where: { id }, select: { deskId: true, name: true, days: true, firstId: true, private: true } });
  if (id !== null && !was) throw gone();
  const deskId = was?.deskId ?? x.deskId;
  if (!(await tx.desk.count({ where: { id: deskId } }))) throw new Refused("That desk was not found. Reload the page.");
  if (HARASSMENT.test(name)) throw new Refused("Harassment is not a question for a desk. Name who to contact in Settings; the Help page shows it to everyone.");
  if (await tx.helpKind.findFirst({ where: { ...same(name, id), deskId }, select: { id: true } })) throw new Refused("This desk already has a kind with this name.");
  if (!Number.isInteger(x.days) || x.days < 1 || x.days > 30) throw new Refused("Enter the working days to answer, from 1 to 30.");
  if (x.firstId && !(await tx.deskMember.count({ where: { deskId, employeeId: x.firstId } }))) throw new Refused("Choose someone who is on this desk.");
  const data = { name, days: x.days, firstId: x.firstId, private: x.private };
  const k = was ? await tx.helpKind.update({ where: { id: id! }, data: { ...data, offered: true }, select: { id: true } }) : await tx.helpKind.create({ data: { ...data, deskId }, select: { id: true } });
  await log(tx, v, "help", deskId, { kindId: k.id, from: was && { name: was.name, days: was.days, firstId: was.firstId, private: was.private }, to: data });
  return k.id;
});

/** One nobody has used goes. One with questions can't be asked any more; those it has are answered as before. */
export const removeHelpKind = (v: Viewer, id: string): Promise<void> => change(v, async (tx) => {
  const k = await tx.helpKind.findUnique({ where: { id }, select: { deskId: true, name: true, _count: { select: { questions: true } } } });
  if (!k) throw gone();
  if (k._count.questions) await tx.helpKind.update({ where: { id }, data: { offered: false }, select: { id: true } });
  else await tx.helpKind.delete({ where: { id }, select: { id: true } });
  await log(tx, v, "help.remove", k.deskId, { kindId: id, name: k.name, kept: k._count.questions > 0 });
});

export const KEEP_MONTHS = [6, 12, 24, 36, 60];
export type Help = { contact: string; months: number };
const KEY = "helpdesk";
/** `contact`: who to contact about harassment, as Help shows it. `months`: how long closed questions are kept. */
export async function getHelp(): Promise<Help> {
  const v = (await dbStore.get(KEY)) as Partial<Help> | null;
  return { contact: v?.contact ?? "", months: v?.months ?? 24 };
}
/** The caller checks that it is Company Admin. */
export async function setHelp(actor: { id: string }, x: Help): Promise<void> {
  const contact = x.contact.trim();
  if (contact.length > 500) throw new Refused("Use up to 500 characters for who to contact.");
  if (!KEEP_MONTHS.includes(x.months)) throw new Refused("Choose how long from the list.");
  await dbStore.set(KEY, { contact, months: x.months });
  await prisma.auditLog.create({ data: { actorId: actor.id, action: "update", entity: "settings", entityId: KEY, meta: { contact, months: x.months } } });
}
