/**
 * Which papers the company asks its employees for, and which further private details it keeps (employee-profile FR-8, FR-9, FR-13; DESIGN section 2).
 * Off until the words and the months are there. Who may change it is checked by the caller: Company Admin alone.
 */
import { randomUUID } from "node:crypto";
import { companyId, prisma } from "../db";
import { AADHAAR, POLICE, wordsFrom } from "../field/paper-list";
import { noAadhaar } from "../field/identity";
import { openPrivate, peopleWrite, Refused, type Actor, type PrivateAll, type Tx } from "./changes";
import { MORE_KEYS, type MoreKey } from "./more-details";

export const NEED = { REQUIRED: "Required", OPTIONAL: "If they have it", OFF: "Not asked for" } as const;
export type Need = keyof typeof NEED;
/** Where it stands on the page. */
export const PAPER_GROUPS = { identity: "Identity", background: "Education and earlier jobs" } as const;
export type PaperGroup = keyof typeof PAPER_GROUPS;
export type StaffAsk = { id: string; name: string; why: string; need: Need; group: PaperGroup };

/** Those the code knows something about; the ids a mandate's list has as well mean the same paper there. HR may word them differently. */
export const TO_BEGIN_WITH: StaffAsk[] = [
  { id: "pan", name: "PAN card", why: "For your salary and tax.", need: "REQUIRED", group: "identity" },
  { id: AADHAAR[0], name: "Aadhaar card, front", why: "To confirm who you are. Cover the first eight digits and the QR code before you send it.", need: "REQUIRED", group: "identity" },
  { id: AADHAAR[1], name: "Aadhaar card, back", why: "To confirm your address. Cover the first eight digits and the QR code before you send it.", need: "REQUIRED", group: "identity" },
  { id: "address", name: "Proof of address", why: "To confirm where you live now.", need: "OFF", group: "identity" },
  { id: "passport", name: "Passport", why: "For travel on company work.", need: "OFF", group: "identity" },
  { id: "licence", name: "Driving licence", why: "You drive or ride for work.", need: "OFF", group: "identity" },
  { id: POLICE, name: "Police verification", why: "Your work asks for it.", need: "OFF", group: "identity" },
  { id: "education", name: "Highest education", why: "To confirm your education.", need: "OFF", group: "background" },
  { id: "relieving", name: "Relieving letter from your last employer", why: "To confirm that you have left your last job.", need: "OFF", group: "background" },
  { id: "experience", name: "Experience letter", why: "To confirm where you worked before.", need: "OFF", group: "background" },
];

export type StaffPapers = { on: boolean; text: string; months: number | null; list: StaffAsk[]; /** The further private details that are switched on. */ more: MoreKey[] };
const KEY = "people.papers", MOST = 30;
export const staffPapers = async (db: Tx | typeof prisma = prisma): Promise<StaffPapers> =>
  ({ on: false, text: "", months: null, list: TO_BEGIN_WITH, more: [], ...((await db.setting.findFirst({ where: { key: KEY } }))?.value as Partial<StaffPapers> | undefined) });

/** To start from: what the lawyer is shown. The brackets have to be filled in. */
export const suggestedWords = (company: string) =>
  `I agree that ${company} may keep the papers and numbers I send here, to confirm who I am, to pay me and my taxes, and to meet what the law asks of an employer. I cover the first eight digits of my Aadhaar and its QR code myself. Only I and the people in HR who look after my record can open them, and every time HR does is written down. They are deleted [so many] months after my last day. To take this back, I speak to HR.`;

/** Private details as the page shows them, the look logged first: of the further ones only those that are switched on. */
export async function openDetails(actor: Actor, id: string): Promise<{ details: PrivateAll | null; asks: MoreKey[] }> {
  const { more: asks } = await staffPapers(), details = await openPrivate(actor, id);
  return { details: details && { ...details, more: Object.fromEntries(asks.flatMap((k) => (details.more[k] ? [[k, details.more[k]]] : []))) }, asks };
}

const change = (actor: Actor, what: string, fn: (now: StaffPapers) => Partial<StaffPapers>): Promise<void> => peopleWrite(async (tx) => {
  const now = await staffPapers(tx), to = fn(now), value = { ...now, ...to };
  await tx.setting.upsert({ where: { companyId_key: { companyId: companyId(), key: KEY } }, update: { value }, create: { key: KEY, value } });
  await tx.auditLog.create({ data: { actorId: actor.id, action: `people.papers.${what}`, entity: "employee", entityId: "papers", meta: to } });
});

export const switchPapers = (actor: Actor, on: boolean) => change(actor, "switch", (now) => {
  if (on && (!now.text || !now.months)) throw new Refused("Save the consent words and the number of months first.");
  return { on };
});
/** Whoever agreed before keeps the words they agreed to. */
export const savePaperWords = (actor: Actor, x: { text: string; months: number }) => change(actor, "words", () => wordsFrom(x));
/** Switched off, a paper is asked of nobody any more, and nothing is deleted (BR-6). */
export const savePaperAsk = (actor: Actor, id: string | null, x: { name: string; why: string; need: string; group: string }) => change(actor, "list", (now) => {
  const [name, why] = [x.name.trim().replace(/\s+/g, " "), x.why.trim()];
  if (!name || name.length > 80) throw new Refused("Name the paper, in up to 80 characters.");
  if (!why || why.length > 200) throw new Refused("Say why you ask for it, in up to 200 characters. The person reads this.");
  noAadhaar(name, why);
  if (!Object.hasOwn(NEED, x.need)) throw new Refused("Choose whether they have to hand it in.");
  if (!Object.hasOwn(PAPER_GROUPS, x.group)) throw new Refused("Choose where it stands.");
  if (now.list.some((a) => a.id !== id && a.name.toLowerCase() === name.toLowerCase())) throw new Refused("That paper is already on the list.");
  const ask = { id: id ?? randomUUID(), name, why, need: x.need as Need, group: x.group as PaperGroup };
  if (id !== null && !now.list.some((a) => a.id === id)) throw new Refused("That paper was not found. Reload the page.");
  if (id === null && now.list.length >= MOST) throw new Refused(`Keep it to ${MOST} papers.`);
  return { list: id === null ? [...now.list, ask] : now.list.map((a) => (a.id === id ? ask : a)) };
});
/** What is switched off is shown to nobody any more; what people wrote there stays until it is switched on again or goes on its day. */
export const saveMoreDetails = (actor: Actor, keys: string[]) => change(actor, "details", (now) => {
  if (keys.length && !now.months) throw new Refused("Save the words and the months under Papers first, so that there is a day these go.");
  return { more: MORE_KEYS.filter((k) => keys.includes(k)) };
});
