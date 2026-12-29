/** Letter templates (offer-and-join FR-A3a, FR-A3b). Who may change them is checked by the caller: only those who see every employee. */
import { prisma } from "../db";
import { Refused, type Actor } from "../people/changes";
import { isUniqueViolation } from "../students";
import { PURPOSES, type Purpose } from "./letter";
import { makeLetter, PdfError } from "./pdf";

const MAX_BODY = 20_000;

/** Those for one purpose, or for every one; retired ones only when asked for. */
export const listTemplates = async (purpose: Purpose | null = "OFFER", all = false) =>
  (await prisma.letterTemplate.findMany({ where: { ...(purpose && { purpose }), ...(!all && { retired: false }) }, orderBy: [{ retired: "asc" }, { name: "asc" }], select: { id: true, name: true, body: true, retired: true, updatedAt: true, purpose: true, askable: true } })).map((t) => ({ ...t, purpose: t.purpose as Purpose }));

/** Saves a new template, or changes one. Letters already made keep their text. `askable`: employees may ask for it, when it is a letter on request. */
export async function saveTemplate(actor: Actor, id: string | null, x: { name: string; body: string; purpose?: string; askable?: boolean }): Promise<string> {
  const purpose = x.purpose ?? "OFFER";
  if (!Object.hasOwn(PURPOSES, purpose)) throw new Refused("Choose what the letter is for.");
  const [name, body] = [x.name.trim(), x.body.trim()];
  if (!name || name.length > 80) throw new Refused("Give the template a name of up to 80 characters.");
  if (!body || body.length > MAX_BODY) throw new Refused("Write the letter, up to 20,000 characters.");
  await makeLetter("Letter", body).catch((e) => { throw e instanceof PdfError ? new Refused(e.message) : e; }); // says now what can't be printed
  try {
    return await prisma.$transaction(async (tx) => {
      const data = { name, body, updatedById: actor.id };
      // What it is for stays: a letter made from it may be asked for again.
      if (id && !(await tx.letterTemplate.updateMany({ where: { id }, data })).count) throw new Refused("That template is gone. Reload the page.");
      const saved = id ?? (await tx.letterTemplate.create({ data: { ...data, purpose }, select: { id: true } })).id;
      await tx.letterTemplate.updateMany({ where: { id: saved, purpose: "GENERAL" }, data: { askable: !!x.askable } });
      await tx.auditLog.create({ data: { actorId: actor.id, action: "letter-template.save", entity: "letter-template", entityId: saved, meta: { name } } });
      return saved;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused("Another template already has that name.");
    throw e;
  }
}

/** A retired template can't be chosen for a new letter. */
export async function retireTemplate(actor: Actor, id: string, retired: boolean): Promise<void> {
  await prisma.$transaction(async (tx) => {
    if (!(await tx.letterTemplate.updateMany({ where: { id }, data: { retired, updatedById: actor.id } })).count) throw new Refused("That template is gone. Reload the page.");
    await tx.auditLog.create({ data: { actorId: actor.id, action: retired ? "letter-template.retire" : "letter-template.restore", entity: "letter-template", entityId: id } });
  });
}
