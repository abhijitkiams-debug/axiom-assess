/**
 * The yes and the papers of someone in a mandate (field-hiring FR-B1 to FR-B3, DESIGN-PART-B sections 3 and 6). `about` is the one place that says who
 * may do what; everything takes the reader first and asks there. Nothing is opened before its log line is written (BR-6).
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { isHiringAdmin, isId } from "../access";
import { may, tick } from "../modules";
import { addedWords } from "../agent/setup";
import { companyId, prisma } from "../db";
import { checked, MAX_FILE_BYTES, type Checked } from "../offers/files";
import { notYours } from "../openings/referrals";
import { companyZone, inScope, viewerFor } from "../people/access";
import { peopleWrite, Refused, type Tx } from "../people/changes";
import { isDay, toDay, type Day } from "../people/fields";
import { cleanJpeg, PAPER_PICTURE } from "../people/photo-clean";
import { rateLimit } from "../ratelimit";
import { keyedPrint, open, openBytes, seal, sealBytes } from "../secrets";
import type { SessionUser } from "../session";
import { noAadhaar, PAN } from "./identity";
import { AADHAAR, forget, owes, paperSetup, POLICE, type PaperAsk, type PaperSetup } from "./paper-list";
import { reachOf } from "./reach";
import { excepted } from "./rules";
import { staged, type Stage } from "./stage";

type Db = Tx | typeof prisma;
export type Who = Pick<SessionUser, "id" | "role" | "email" | "staff">;
export const sealedFor = (id: string) => `paper:${id}`;
const NOT_FOUND = "Papers not found. Reload the page.", panFor = (id: string) => `field-pan:${id}`, aadhaarFor = (id: string) => `field-aadhaar:${id}`;
/** Of their stage or a later one. Nobody is asked for anything before (BR-7). */
const NOW: Stage[] = ["PAPERS", "OFFER", "FIRST_VISIT", "DONE"];

type About = {
  id: string; name: string; userId: string | null; openingId: string; driveId: string; mandateId: string; number: number; assigneeId: string | null; kind: string; verification: boolean; dra: string | null; draNumber: string | null;
  accepted: boolean; employeeId: string | null; entityId: string | null; locationId: string | null; stage: Stage;
  /** The reader's part in it. `asked`: they are being asked for papers now. */
  own: boolean; opens: boolean; adds: boolean; asked: boolean; setup: PaperSetup; today: Day;
};
/** Who opens the papers of somebody in their mandates at all. */
export const checksPapers = (u: Pick<Who, "role" | "staff">): boolean => isHiringAdmin(u) || (may(u, "FIELD", "SEE") && tick(u, "PAPERS"));
/** Null: this person isn't the reader's at all, or papers are off. Off, only they themself still reach what they sent, to take it back. */
async function about(u: Who, id: string, db: Db = prisma): Promise<About | null> {
  if (!isId(id)) return null;
  const saved = await paperSetup(db), { on } = saved, more = await addedWords(db);
  const setup = more ? { ...saved, text: `${saved.text}\n\n${more}` } : saved; // people a recruiter added never see the apply form, so they agree to reminders here
  const v = await viewerFor(u, undefined, "FIELD"), reach = await reachOf(u);
  // Where they work today decides once they have joined, as it does for their letters (offers/access.ts).
  const [a] = await db.$queryRaw<Omit<About, "own" | "opens" | "adds" | "asked" | "setup" | "today">[]>`
    SELECT a."id", a."name", a."userId", a."openingId", p."driveId", m."id" AS "mandateId", m."number", m."assigneeId", m."kind", m."verification", g."dra", g."draNumber", s.stage,
      COALESCE(f."state" IN ('ACCEPTED', 'JOINED'), false) AS accepted, f."employeeId",
      CASE WHEN f."employeeId" IS NULL THEN p."entityId" ELSE t."entityId" END AS "entityId", CASE WHEN f."employeeId" IS NULL THEN p."locationId" ELSE t."locationId" END AS "locationId"
    FROM (${staged(await companyZone(db), Prisma.sql`a."id" = ${id}`, v.today)}) s JOIN "Application" a ON a."id" = s."id" JOIN "Opening" p ON p."id" = a."openingId" JOIN "Mandate" m ON m."openingId" = p."id" LEFT JOIN "FieldDetail" g ON g."applicationId" = a."id"
      LEFT JOIN LATERAL (SELECT o."state", o."employeeId" FROM "Offer" o WHERE o."candidateId" = a."userId" AND o."driveId" = p."driveId" ORDER BY o."createdAt" DESC, o."id" LIMIT 1) f ON true
      LEFT JOIN employees_as_of(${v.today}::date) t ON t."id" = f."employeeId"`;
  if (!a) return null;
  const own = a.userId === u.id || (a.employeeId !== null && a.employeeId === v.employeeId), theirs = !!reach && ("mandates" in reach || reach.assigneeId === a.assigneeId);
  if (!own && !(theirs && on)) return null;
  // A company-made role opens papers only with Personal papers ticked: in its mandates until they join, and from then on where it looks after people.
  const staff = u.role === "STAFF";
  const opens = own || ((staff ? checksPapers(u) && (!a.employeeId || inScope(v.scope, a)) : isHiringAdmin(u) && inScope(v.scope, a)) && !(a.employeeId && v.selves.includes(a.employeeId)));
  return { ...a, own, opens, adds: own || (staff ? may(u, "FIELD", "MANAGE") : opens || (theirs && !isHiringAdmin(u))), asked: on && NOW.includes(a.stage), setup, today: v.today };
}
const asksOf = (a: About): (PaperAsk & { required: boolean })[] => {
  const must = owes(a.setup.list, { kind: a.kind, dra: a.dra === "CERTIFIED", verification: a.verification });
  return a.setup.list.filter((x) => x.when === "NO" || must.includes(x)).map((x) => ({ ...x, required: x.when !== "NO" }));
};
const log = (tx: Db, u: Who, action: string, id: string, meta: Prisma.InputJsonObject = {}) => tx.auditLog.create({ data: { actorId: u.id, action: `field.${action}`, entity: "application", entityId: id, meta } });
const gone = (): never => { throw new Refused(NOT_FOUND); };

/* The yes */

/** Only by the person, from their own sign-in, to the words as they stand. Their resume comes along, so nobody sends it twice. */
export const sayYes = (u: Who, id: string, words: string): Promise<void> => peopleWrite(async (tx) => {
  const a = await about(u, id, tx);
  if (!a?.own || !a.asked) return gone();
  if (await tx.fieldIdentity.count({ where: { applicationId: id } })) return;
  if (words !== a.setup.text) throw new Refused("The words have changed. Reload the page and read them again.");
  await tx.fieldIdentity.create({ data: { applicationId: id, consentText: words, consentAt: new Date() }, select: { applicationId: true } });
  await log(tx, u, "papers.yes", id);
  const resume = asksOf(a).find((x) => x.id === "resume"), f = resume && (await tx.applicationFile.findUnique({ where: { applicationId: id } }));
  if (!f) return;
  const paperId = randomUUID(), data = new Uint8Array(sealBytes(openBytes(f.data, `application-file:${id}`), sealedFor(paperId)));
  await tx.paper.create({ data: { id: paperId, applicationId: id, askId: resume.id, name: `${resume.name}.${f.type}`, type: f.type, size: f.size, sha256: f.sha256, data, addedById: u.id }, select: { id: true } });
});

/** Everything they sent goes with it, at once. Once the offer is accepted they ask HR. */
export const takeBack = (u: Who, id: string): Promise<void> => peopleWrite(async (tx) => {
  const a = await about(u, id, tx);
  if (!a?.own) return gone();
  await tx.$queryRaw`SELECT 1 FROM "Offer" WHERE "candidateId" = ${a.userId} AND "driveId" = ${a.driveId} FOR UPDATE`; // accepting it at this moment waits, or is seen
  if (a.accepted || (await tx.offer.count({ where: { candidateId: a.userId ?? "", driveId: a.driveId, state: { in: ["ACCEPTED", "JOINED"] } } }))) throw new Refused("You accepted the offer, so HR has to help you with this.");
  const papers = await forget(tx, id);
  if (papers !== null) await log(tx, u, "papers.back", id, { papers });
});

/* The two numbers */

export type Numbers = { pan?: string; last4?: string };
class SamePan extends Refused {
  constructor(readonly others: string[]) { super("This PAN is already known for someone else. HR will look at this with you."); }
}
const SAME = "field.pan.same";
/** Whoever tries out somebody's PAN learns no name, and not for long. */
async function mayTry(u: Who, x: Numbers) {
  if (x.pan?.trim() && !(await rateLimit(`field-pan:${u.id}`, 20, 60 * 60_000))) throw new Refused("Too many tries in an hour. Try again later.");
}
/** The write rolls back when a PAN is somebody else's; that it was tried stays, for HR. */
const orSamePan = <T>(u: Who, id: string, p: Promise<T>): Promise<T> => p.catch(async (e) => {
  if (e instanceof SamePan) await log(prisma, u, SAME.slice(6), id, { others: e.others });
  throw e;
});
type Changing = About & { identity: { pan: string | null; aadhaar: string | null } };
async function keepNumbers(tx: Tx, u: Who, a: Changing, x: Numbers) {
  const pan = x.pan?.trim().toUpperCase(), last4 = x.last4?.trim(), { identity: had } = a;
  // An accepted card and its number belong together: whoever can't accept the card can't change the number under it.
  if (a.own || !a.opens) for (const [askId, to, now] of [["pan", pan, had.pan && open<string>(had.pan, panFor(a.id))], [AADHAAR[0], last4, had.aadhaar && open<string>(had.aadhaar, aadhaarFor(a.id))]] as const) {
    if (to && now && to !== now && (await tx.paper.count({ where: { applicationId: a.id, askId, state: "ACCEPTED" } }))) throw new Refused("HR has checked this number already. Ask HR to correct it.");
  }
  if (pan || last4) await log(tx, u, "paper.number", a.id, { pan: !!pan, aadhaar: !!last4 });
  if (last4 !== undefined && last4 !== "" && !/^\d{4}$/.test(last4)) throw new Refused("Enter the last four digits of the Aadhaar number, and only those.");
  if (last4) await tx.fieldIdentity.update({ where: { applicationId: a.id }, data: { aadhaar: seal(last4, aadhaarFor(a.id)) }, select: { applicationId: true } });
  if (!pan) return;
  if (!PAN.test(pan)) throw new Refused("Enter the PAN as it is on the card, such as ABCPE1234F.");
  const panPrint = keyedPrint(pan, `field-pan ${companyId()}`);
  const others = await tx.fieldIdentity.findMany({ where: { panPrint, application: { OR: [{ userId: null }, { userId: { not: a.userId ?? "" } }] }, applicationId: { not: a.id } }, select: { applicationId: true } });
  if (others.length) throw new SamePan(others.map((o) => o.applicationId));
  await tx.fieldIdentity.update({ where: { applicationId: a.id }, data: { pan: seal(pan, panFor(a.id)), panPrint }, select: { applicationId: true } });
}
/** HR corrects a number also of someone who is out: it may be the one in the way of somebody else's. */
const corrects = (a: About) => a.opens && !a.own && (a.asked || a.stage === "OUT");
/** The one who may change what is there. */
async function changing(tx: Tx, u: Who, id: string, may = (a: About) => a.adds && a.asked): Promise<Changing> {
  const a = await about(u, id, tx);
  if (!a || !may(a)) return gone();
  const identity = await tx.fieldIdentity.findUnique({ where: { applicationId: id }, select: { pan: true, aadhaar: true } });
  if (!identity) throw new Refused(a.own ? "Say yes first. Then you can send your papers." : "They have to say yes first, from their own sign-in.");
  return { ...a, identity };
}
export async function saveNumbers(u: Who, id: string, x: Numbers): Promise<void> {
  await mayTry(u, x);
  await orSamePan(u, id, peopleWrite(async (tx) => {
    const a = await changing(tx, u, id, (b) => (b.adds && b.asked) || corrects(b));
    if (!x.pan?.trim() && !x.last4?.trim()) throw new Refused("Enter a number first.");
    await keepNumbers(tx, u, a, x);
  }));
}
/** For HR who may open their papers. Null to anyone else. */
export async function openNumbers(u: Who, id: string): Promise<{ pan: string | null; aadhaar: string | null } | null> {
  const a = await about(u, id), i = a?.opens ? await prisma.fieldIdentity.findUnique({ where: { applicationId: id }, select: { pan: true, aadhaar: true } }) : null;
  if (!i) return null;
  await log(prisma, u, "paper.numbers", id);
  return { pan: i.pan && open<string>(i.pan, panFor(id)), aadhaar: i.aadhaar && open<string>(i.aadhaar, aadhaarFor(id)) };
}

/* Papers */

/** As it is kept: a picture keeps nothing but the picture. Phones make each into a JPEG before sending. */
export function readable(f: Checked): Checked | { error: string } {
  if (f.type === "pdf") return f.size > MAX_FILE_BYTES ? { error: "The file is too large. The limit is 5 MB." } : f;
  const clean = f.type === "jpg" ? cleanJpeg(f.bytes, PAPER_PICTURE) : null;
  return clean ? checked(clean, "jpg", f.name) : { error: "This picture can’t be used. Take it again, or choose another." };
}
export type Upload = Numbers & { askId: string; file: Checked; draNumber?: string; issuedOn?: Day | null; expiresOn?: Day | null };

function dates(askId: string, x: Upload, today: Day) {
  const day = (d: Day | null | undefined, what: string) => { if (!d) throw new Refused(`Enter the day it ${what}.`); if (!isDay(d)) throw new Refused("Enter a real date."); return d; };
  if (askId !== POLICE && askId !== "licence") return {};
  const expiresOn = day(x.expiresOn, "expires"), issuedOn = askId === POLICE ? day(x.issuedOn, "was issued") : null;
  if (issuedOn && issuedOn > today) throw new Refused("The day it was issued can’t be in the future.");
  if (issuedOn && expiresOn <= issuedOn) throw new Refused("It has to expire after the day it was issued.");
  if (expiresOn < today) throw new Refused("This has expired already. Send a valid one.");
  return { expiresOn: new Date(expiresOn), issuedOn: issuedOn && new Date(issuedOn) };
}
/** Takes the place of one that waits or was asked for again. An accepted one stays until this one is accepted. `file` comes from `readable`. */
export async function addPaper(u: Who, id: string, x: Upload): Promise<string> {
  await mayTry(u, x);
  const paperId = randomUUID(), data = new Uint8Array(sealBytes(x.file.bytes, sealedFor(paperId))); // before the lock, others wait for it
  return orSamePan(u, id, peopleWrite(async (tx) => {
    const a = await changing(tx, u, id), ask = asksOf(a).find((q) => q.id === x.askId);
    if (!ask) throw new Refused("This paper isn’t asked for. Reload the page.");
    if (AADHAAR.includes(ask.id) && x.file.type !== "jpg") throw new Refused("Send a picture of the Aadhaar card, so that its number can be covered.");
    if (ask.id === AADHAAR[0] && !x.last4?.trim() && !a.identity.aadhaar) throw new Refused("Enter the last four digits of the Aadhaar number.");
    if (ask.id === "pan" && !x.pan?.trim() && !a.identity.pan) throw new Refused("Enter the PAN as well.");
    const draNumber = ask.id === "dra" ? (x.draNumber ?? "").trim().replace(/\s+/g, " ") : "";
    if (ask.id === "dra" && !draNumber && !a.draNumber) throw new Refused("Enter the certificate number as well.");
    if (draNumber.length > 40) throw new Refused("The certificate number is too long. Use at most 40 characters.");
    noAadhaar(draNumber);
    const on = dates(ask.id, x, a.today);
    await keepNumbers(tx, u, a, { pan: ask.id === "pan" ? x.pan : undefined, last4: ask.id === AADHAAR[0] ? x.last4 : undefined });
    if (draNumber) await tx.fieldDetail.updateMany({ where: { applicationId: id }, data: { draNumber } });
    await tx.paper.deleteMany({ where: { applicationId: id, askId: ask.id, state: { not: "ACCEPTED" } } });
    // Named by us: people put numbers into file names.
    await tx.paper.create({ data: { id: paperId, applicationId: id, askId: ask.id, name: `${ask.name}.${x.file.type}`, type: x.file.type, size: x.file.size, sha256: x.file.sha256, data, ...on, addedById: u.id }, select: { id: true } });
    await log(tx, u, "paper.add", id, { ask: ask.id });
    return paperId;
  }));
}

/** Null to anyone it isn't for, whether or not it exists. */
export async function openPaper(u: Who, paperId: string): Promise<{ bytes: Uint8Array; type: "pdf" | "jpg" | "docx"; name: string } | null> {
  const p = isId(paperId) ? await prisma.paper.findUnique({ where: { id: paperId }, select: { applicationId: true, askId: true, type: true, name: true } }) : null;
  if (!p || !(await about(u, p.applicationId))?.opens) return null;
  const row = await prisma.paper.findUnique({ where: { id: paperId }, select: { data: true } });
  if (!row?.data) return null;
  const bytes = openBytes(row.data, sealedFor(paperId));
  await log(prisma, u, "paper.open", p.applicationId, { ask: p.askId, paper: paperId });
  return { bytes, type: p.type as "pdf" | "jpg" | "docx", name: p.name };
}

/** HR's word on one. An Aadhaar picture that is asked for again goes now, not with its replacement: its number may be readable. */
export async function answerPaper(u: Who, paperId: string, x: { yes: true } | { yes: false; why: string }): Promise<void> {
  const why = x.yes ? null : x.why.trim();
  if (why !== null && (!why || why.length > 300)) throw new Refused("Say why, in up to 300 characters. The person reads this.");
  noAadhaar(why);
  await peopleWrite(async (tx) => {
    const p = isId(paperId) ? await tx.paper.findUnique({ where: { id: paperId }, select: { applicationId: true, askId: true, state: true, expiresOn: true } }) : null, a = p && (await about(u, p.applicationId, tx));
    if (!p || !a?.opens || a.own) return gone();
    await notYours(u.id, { applications: [a.id] }, tx);
    if (x.yes ? p.state === "ACCEPTED" : p.state === "AGAIN") return;
    if (x.yes && p.state === "AGAIN") throw new Refused("This was asked for again already. Reload the page.");
    const others = { applicationId: a.id, askId: p.askId, id: { not: paperId } }, over = p.expiresOn && toDay(p.expiresOn) < a.today, drop = !x.yes && AADHAAR.includes(p.askId);
    if (x.yes && over) throw new Refused("This has expired. Ask for a valid one.");
    // An expired verification that is accepted keeps new cases away. Asked for again, it would count no more.
    if (!x.yes && over && p.state === "ACCEPTED") throw new Refused("This has expired, so they are asked for a newer one already.");
    if (!x.yes && p.state === "ACCEPTED" && (await tx.paper.count({ where: { ...others, state: "WAITING" } }))) throw new Refused("They sent a newer one. Look at that first.");
    if (x.yes || p.state === "ACCEPTED") await tx.paper.deleteMany({ where: others }); // of each paper one stays
    await tx.paper.update({ where: { id: paperId }, data: { state: x.yes ? "ACCEPTED" : "AGAIN", why, answeredById: u.id, answeredAt: new Date(), ...(drop && { data: null }) }, select: { id: true } });
    await log(tx, u, x.yes ? "paper.accept" : "paper.again", a.id, { ask: p.askId, paper: paperId, ...(drop && { deleted: true }) });
  });
}

/* Reading */

export type PaperSeen = { /** Only for whoever may open it. */ id: string | null; name: string; type: string; state: "WAITING" | "ACCEPTED" | "AGAIN"; why: string | null; addedAt: Date; issuedOn: Day | null; expiresOn: Day | null; expired: boolean };
export type Asked = PaperAsk & { required: boolean; excepted: boolean; /** The accepted one first, then the one that waits or was asked for again. */ papers: PaperSeen[]; missing: boolean; /** The accepted one has expired, and no newer one waits. */ expired: boolean };

/** What someone was asked for and what came; once nothing is asked for any more, what is still kept. Null: it isn't the reader's, or it isn't time yet. */
export async function papersOf(u: Who, id: string) {
  const a = await about(u, id);
  if (!a) return null;
  const [identity, papers, let_] = await Promise.all([
    prisma.fieldIdentity.findUnique({ where: { applicationId: id }, select: { consentText: true, consentAt: true, pan: true, aadhaar: true } }),
    prisma.paper.findMany({ where: { applicationId: id }, orderBy: [{ state: "asc" }], select: { id: true, askId: true, name: true, type: true, state: true, why: true, addedAt: true, issuedOn: true, expiresOn: true } }),
    excepted(id, a.today),
  ]);
  if (!a.asked && !identity) return null;
  const asks: Asked[] = asksOf(a).map((q) => {
    const mine = papers.filter((p) => p.askId === q.id).map(({ id: paperId, askId: _, ...p }): PaperSeen => {
      const expiresOn = p.expiresOn && toDay(p.expiresOn);
      return { ...p, id: a.opens ? paperId : null, state: p.state as PaperSeen["state"], issuedOn: p.issuedOn && toDay(p.issuedOn), expiresOn, expired: !!expiresOn && expiresOn < a.today };
    });
    return { ...q, excepted: let_.has(`PAPER:${q.id}`), papers: mine, missing: q.required && !mine.some((p) => p.state !== "AGAIN"), expired: mine.some((p) => p.state === "ACCEPTED" && p.expired) && !mine.some((p) => p.state === "WAITING") };
  }).filter((q) => a.asked || q.papers.length);
  return {
    id, mandateId: a.mandateId, own: a.own, asking: a.asked, adds: a.adds && a.asked, corrects: corrects(a) && a.adds, opens: a.opens, reads: a.opens && !a.own, answers: a.opens && !a.own && a.adds, accepted: a.accepted,
    consent: identity && { text: identity.consentText, at: identity.consentAt }, words: a.setup.text, asks, hasPan: !!identity?.pan, hasAadhaar: !!identity?.aadhaar, draNumber: a.draNumber,
    samePan: a.opens && !a.own ? await samePan(u, id) : [],
  };
}
export type Papers = NonNullable<Awaited<ReturnType<typeof papersOf>>>;

/** Who has the PAN this person tried last, until they have one. HR reads a name only of people whose papers they may open. */
async function samePan(u: Who, id: string): Promise<{ name: string; applicationId: string; mandateId: string }[]> {
  const [last, saved] = await Promise.all([
    prisma.auditLog.findFirst({ where: { entityId: id, action: SAME }, orderBy: { createdAt: "desc" }, select: { createdAt: true, meta: true } }),
    prisma.auditLog.findFirst({ where: { entityId: id, OR: [{ action: "field.papers.yes" }, { action: "field.paper.number", meta: { path: ["pan"], equals: true } }] }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  if (!last || (saved && saved.createdAt > last.createdAt)) return [];
  const all = await Promise.all((last.meta as { others: string[] }).others.map((o) => about(u, o)));
  return all.flatMap((o) => (o?.opens ? [{ name: o.name, applicationId: o.id, mandateId: o.mandateId }] : []));
}

/** What someone who works here handed in for the mandates they joined from, as far as the reader may know. */
export async function papersOfEmployee(u: Who, employeeId: string): Promise<Papers[]> {
  if (!(await paperSetup()).on) return [];
  const from = await prisma.$queryRaw<{ id: string }[]>`
    SELECT a."id" FROM "Offer" o JOIN "Opening" p ON p."driveId" = o."driveId" JOIN "Mandate" m ON m."openingId" = p."id" JOIN "Application" a ON a."openingId" = p."id" AND a."userId" = o."candidateId" AND a."sameAsId" IS NULL
    WHERE o."employeeId" = ${employeeId} AND o."state" = 'JOINED' ORDER BY o."createdAt" DESC, a."id"`;
  return (await Promise.all(from.map((a) => papersOf(u, a.id)))).filter((p): p is Papers => p !== null);
}

/** Where the signed-in person is asked for papers, or once said yes and may take it back. Mostly one. */
export async function myPapers(u: Who): Promise<{ id: string; title: string }[]> {
  const { on } = await paperSetup(), v = await viewerFor(u);
  // Their accounts first, so that only their own applications are read.
  const mine = Prisma.sql`a."userId" IN (SELECT ${u.id}::text UNION SELECT o."candidateId" FROM "Offer" o WHERE o."employeeId" = ${v.employeeId})
    AND (a."userId" = ${u.id} OR EXISTS (SELECT 1 FROM "Offer" o WHERE o."employeeId" = ${v.employeeId} AND o."candidateId" = a."userId" AND o."driveId" = p."driveId"))`;
  return prisma.$queryRaw<{ id: string; title: string }[]>`
    SELECT s."id", d."title" FROM (${staged(await companyZone(), mine, v.today)}) s JOIN "Opening" p ON p."id" = s."openingId" JOIN "Drive" d ON d."id" = p."driveId"
    WHERE (${on} AND s.stage = ANY(${NOW})) OR EXISTS (SELECT 1 FROM "FieldIdentity" i WHERE i."applicationId" = s."id") ORDER BY s.since DESC, s."id"`;
}
