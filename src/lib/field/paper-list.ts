/**
 * Which papers a mandate's people hand in, and what has to be settled before anyone is asked (field-hiring FR-B2, DESIGN-PART-B sections 2 and 6).
 * Off, nobody is asked and the stage isn't there. Who may change it is checked by the caller.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { companyId, prisma } from "../db";
import { peopleWrite, Refused, type Actor, type Tx } from "../people/changes";
import { noAadhaar } from "./identity";

export const WHEN = { ALWAYS: "Required", FIELD: "Required for field officers", DRA: "Required if they hold a DRA certificate", MANDATE: "Required where the mandate asks for it", NO: "Not required", OFF: "Not asked for" } as const;
export type When = keyof typeof WHEN;
export type PaperAsk = { id: string; name: string; why: string; when: When };
/** Handed in up to seven days after the offer is accepted, so it holds up no stage (FR-B4). */
export const POLICE = "police";
export const AADHAAR = ["aadhaar-front", "aadhaar-back"];
/** Those the code knows something about. HR may word them differently, never take them for another. */
export const TO_BEGIN_WITH: PaperAsk[] = [
  { id: "aadhaar-front", name: "Aadhaar card, front", why: "To confirm who you are. Cover the first eight digits and the QR code before you send it.", when: "ALWAYS" },
  { id: "aadhaar-back", name: "Aadhaar card, back", why: "To confirm your address. Cover the first eight digits and the QR code before you send it.", when: "ALWAYS" },
  { id: "pan", name: "PAN card", why: "For your salary and tax.", when: "ALWAYS" },
  { id: "resume", name: "Resume", why: "To know what you have done before.", when: "ALWAYS" },
  { id: "education", name: "Highest education", why: "To confirm your education.", when: "ALWAYS" },
  { id: "marksheet", name: "10th or 12th marksheet", why: "To confirm your schooling.", when: "ALWAYS" },
  { id: "licence", name: "Driving licence", why: "You ride to the people you visit.", when: "FIELD" },
  { id: "dra", name: "DRA certificate", why: "You told us that you hold one.", when: "DRA" },
  { id: POLICE, name: "Police verification", why: "The lender you will work for asks for it. It can follow up to seven days after you accept your offer.", when: "MANDATE" },
];

export type PaperSetup = { on: boolean; /** Since when. */ since: string | null; text: string; months: number | null; list: PaperAsk[] };
const KEY = "field.papers", MOST = 30;
type Db = Tx | typeof prisma;
export const paperSetup = async (db: Db = prisma): Promise<PaperSetup> => ({ on: false, since: null, text: "", months: null, list: TO_BEGIN_WITH, ...((await db.setting.findFirst({ where: { key: KEY } }))?.value as Partial<PaperSetup> | undefined) });

/** To start from: what the lawyer is shown. The brackets have to be filled in. */
export const suggestedWords = (company: string) =>
  `I agree that ${company} may keep the papers and numbers I send here, to check who I am and that I can do this job, and may show them to the lender I work for when that lender audits its people. I cover the first eight digits of my Aadhaar and its QR code myself. If I am not hired, everything is deleted within 12 months of this request closing. If I am hired, it is deleted [so many] months after my last day. Until I accept an offer I can take this back here, and everything I sent is deleted at once.`;

const change = (actor: Actor, what: string, fn: (now: PaperSetup) => Partial<PaperSetup>): Promise<void> => peopleWrite(async (tx) => {
  const now = await paperSetup(tx), to = fn(now), value = { ...now, ...to };
  await tx.setting.upsert({ where: { companyId_key: { companyId: companyId(), key: KEY } }, update: { value }, create: { key: KEY, value } });
  await tx.auditLog.create({ data: { actorId: actor.id, action: `field.papers.${what}`, entity: "field", entityId: "papers", meta: to } });
});

/** Company Admin alone. Nobody is asked for a paper before there are words to agree to and a day it goes. */
export const switchPapers = (actor: Actor, on: boolean) => change(actor, "switch", (now) => {
  if (on && (!now.text || !now.months)) throw new Refused("Save the consent words and the number of months first.");
  return { on, since: !on ? null : now.on ? now.since : new Date().toISOString() };
});
/** Company Admin alone. Whoever said yes before keeps the words they said yes to. */
export const savePaperWords = (actor: Actor, x: { text: string; months: number }) => change(actor, "words", () => wordsFrom(x));
/** What people agree to, and how long papers are kept. The same for employees (people/paper-list). */
export function wordsFrom(x: { text: string; months: number }) {
  const text = x.text.trim();
  if (!text || text.length > 3000) throw new Refused("Write what people agree to, in up to 3,000 characters.");
  if (/\[[^\]]*\]/.test(text)) throw new Refused("Fill in what stands in brackets first.");
  if (!Number.isInteger(x.months) || x.months < 1 || x.months > 120) throw new Refused("Enter how many months papers are kept after someone’s last day, from 1 to 120.");
  return { text, months: x.months };
}
export const savePaperAsk = (actor: Actor, id: string | null, x: { name: string; why: string; when: string }) => change(actor, "list", (now) => {
  const [name, why] = [x.name.trim().replace(/\s+/g, " "), x.why.trim()];
  if (!name || name.length > 80) throw new Refused("Name the paper, in up to 80 characters.");
  if (!why || why.length > 200) throw new Refused("Say why you ask for it, in up to 200 characters. The person reads this.");
  noAadhaar(name, why);
  if (!Object.hasOwn(WHEN, x.when)) throw new Refused("Choose who has to hand it in.");
  // The mandate asks for one thing only, and nobody can have it on the day of the offer.
  if (id === POLICE ? x.when !== "MANDATE" && x.when !== "OFF" : x.when === "MANDATE") throw new Refused(id === POLICE ? "The mandate says who needs a verification. Here it can only be switched off." : "Only the police verification is asked for by the mandate.");
  if (now.list.some((a) => a.id !== id && a.name.toLowerCase() === name.toLowerCase())) throw new Refused("That paper is already on the list.");
  const ask = { id: id ?? randomUUID(), name, why, when: x.when as When };
  if (id !== null && !now.list.some((a) => a.id === id)) throw new Refused("That paper was not found. Reload the page.");
  if (id === null && now.list.length >= MOST) throw new Refused(`Keep it to ${MOST} papers.`);
  return { list: id === null ? [...now.list, ask] : now.list.map((a) => (a.id === id ? ask : a)) };
});

export type Of = { kind: string; dra: boolean; verification: boolean };
/** What this person has to hand in, the verification included. Pure; `papersMissing` says the same in SQL. */
export const owes = (list: PaperAsk[], x: Of): PaperAsk[] =>
  list.filter((a) => a.when === "ALWAYS" || (a.when === "FIELD" && x.kind === "FIELD") || (a.when === "DRA" && x.dra) || (a.when === "MANDATE" && x.verification));

const SETUP = Prisma.sql`"Setting" k WHERE k."key" = ${KEY} AND (k."value"->>'on')::boolean`;
/** Entry `q` of the list is owed at this stage by person `a` in mandate `m`. */
const OWED = Prisma.sql`q->>'id' <> ${POLICE} AND (q->>'when' = 'ALWAYS' OR (q->>'when' = 'FIELD' AND m."kind" = 'FIELD')
    OR (q->>'when' = 'DRA' AND EXISTS (SELECT 1 FROM "FieldDetail" g WHERE g."applicationId" = a."id" AND g."dra" = 'CERTIFIED')))`;
/** They haven't said yes, or a paper of this stage isn't there. False while papers are off. Here and below, someone's papers are read once and not once for each entry: it is asked of 50,000 people. */
export const papersMissing = (today: Prisma.Sql) => Prisma.sql`EXISTS (SELECT 1 FROM ${SETUP} AND (NOT EXISTS (SELECT 1 FROM "FieldIdentity" i WHERE i."applicationId" = a."id")
  OR EXISTS (SELECT 1 FROM jsonb_array_elements(k."value"->'list') q WHERE ${OWED}
    AND q->>'id' <> ALL (ARRAY(SELECT t."askId" FROM "Paper" t WHERE t."applicationId" = a."id" AND t."state" <> 'AGAIN'))
    AND NOT EXISTS (SELECT 1 FROM "FieldException" e WHERE e."applicationId" = a."id" AND e."yes" AND e."rule" = 'PAPER:' || (q->>'id') AND e."until" >= ${today}))))`;
/** When papers were switched on: nobody's time runs from before. Null while they are off, as the next one. */
export const PAPERS_SINCE = Prisma.sql`(SELECT (k."value"->>'since')::timestamptz AT TIME ZONE 'UTC' FROM ${SETUP})`;
/** When the last owed paper came, or HR let one go. One sent in place of an accepted one doesn't count. */
export const PAPERS_CAME = Prisma.sql`(SELECT GREATEST((SELECT max(c.at) FROM (SELECT min(t."addedAt") AS at FROM "Paper" t WHERE t."applicationId" = a."id" AND t."state" <> 'AGAIN'
    AND t."askId" = ANY (ARRAY(SELECT q->>'id' FROM jsonb_array_elements(k."value"->'list') q WHERE ${OWED})) GROUP BY t."askId") c),
  (SELECT max(e."answeredAt") FROM "FieldException" e WHERE e."applicationId" = a."id" AND e."yes" AND e."rule" LIKE 'PAPER:%')) FROM ${SETUP})`;
/** What exception `e` calls a paper. */
export const PAPER_NAME = Prisma.sql`(SELECT q->>'name' FROM "Setting" k, jsonb_array_elements(k."value"->'list') q WHERE k."key" = ${KEY} AND e."rule" = 'PAPER:' || (q->>'id'))`;

/** The yes, the numbers and every paper of someone, for good. Returns how many files went; null when there was no yes. */
export async function forget(tx: Tx, applicationId: string): Promise<number | null> {
  const papers = await tx.paper.findMany({ where: { applicationId }, select: { askId: true } });
  if (papers.some((p) => p.askId === "dra")) await tx.fieldDetail.updateMany({ where: { applicationId }, data: { draNumber: null } }); // sent with the certificate
  return (await tx.fieldIdentity.deleteMany({ where: { applicationId } })).count ? papers.length : null;
}
/** The log says how many files, and no name. */
export async function dropPapers(tx: Tx, applicationId: string): Promise<void> {
  const papers = await forget(tx, applicationId);
  if (papers !== null) await tx.auditLog.create({ data: { action: "field.papers.purge", entity: "application", entityId: applicationId, meta: { papers } } });
}

/** Why no offer can be made to this person yet, or submitted; null when nothing is in the way. */
export async function waitsForPapers(candidateId: string, driveId: string, today: string): Promise<string | null> {
  const [x] = await prisma.$queryRaw<unknown[]>`SELECT 1 FROM "Application" a JOIN "Opening" p ON p."id" = a."openingId" JOIN "Mandate" m ON m."openingId" = p."id"
    WHERE p."driveId" = ${driveId} AND a."userId" = ${candidateId} AND a."sameAsId" IS NULL AND ${papersMissing(Prisma.sql`${today}::date`)}`;
  return x ? "Their selection form isn’t complete. The offer waits for their yes and their papers." : null;
}
