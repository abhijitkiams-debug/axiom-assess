/**
 * An employee's papers and the two numbers (employee-profile FR-7 to FR-12, DESIGN sections 2 and 5, ADR-019). `about` is the one place that says who may
 * do what; everything takes the reader first and asks there. Nothing is opened before its log line is written (BR-2). A mandate keeps its own (lib/field/papers).
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { isHiringAdmin, isId } from "../access";
import { prisma } from "../db";
import { noAadhaar } from "../field/identity";
import { AADHAAR } from "../field/paper-list";
import { applicantsNamed, staffNamed, type Applicant, type PaperSeen, type StaffNamed, type Who } from "../field/papers";
import { why as reasonFrom } from "../leave/entries";
import { may, tick } from "../modules";
import type { Checked } from "../offers/files";
import { open, openBytes, seal, sealBytes } from "../secrets";
import { findPerson, mayManage, peopleWhere, viewerFor, type Viewer } from "./access";
import { log as logged, peopleWrite, Refused, type Tx } from "./changes";
import { addDays, toDay, type Day } from "./fields";
import { offRole, OURS } from "./ours";
import { checkLast4, datesOf, mayTry, panPrintFrom, SamePan, triedLast, type Dates, type Numbers } from "./paper-checks";
import { staffPapers, type StaffAsk, type StaffPapers } from "./paper-list";

type Db = Tx | typeof prisma;
const NOT_FOUND = "Papers not found. Reload the page.";
const panFor = (id: string) => `employee-pan:${id}`, aadhaarFor = (id: string) => `employee-aadhaar:${id}`, sealedFor = (id: string) => `employee-paper:${id}`;
const gone = (): never => { throw new Refused(NOT_FOUND); };

/** HR that may open papers at all. Whose, `about` says. */
export const readsPapers = (u: Pick<Who, "role" | "staff">): boolean => isHiringAdmin(u) || (may(u, "EMPLOYEES", "SEE") && tick(u, "PAPERS"));
type About = { id: string; /** The reader's part in it. `asked`: they are being asked for papers now. */ own: boolean; adds: boolean; asked: boolean; agency: boolean; setup: StaffPapers; today: Day };
/** Null: this person's papers aren't the reader's at all. Ask it before peopleWrite, never inside: it needs a connection of its own, and savers who wait for each other have none left. */
async function about(u: Who, id: string): Promise<About | null> {
  const v = await viewerFor(u, undefined, "EMPLOYEES"), p = await findPerson(v, id, "full");
  if (!p) return null;
  const own = v.employeeId === id;
  if (!own && !(mayManage(v, p) && readsPapers(u))) return null;
  const setup = await staffPapers(), works = p.status === "active" || p.status === "notice", agency = (await offRole([p])).size > 0; // an agency's people hand theirs in for the mandate (BR-7)
  return { id, own, adds: own || isHiringAdmin(u) || may(u, "EMPLOYEES", "MANAGE"), asked: setup.on && works && !agency, agency, setup, today: v.today };
}
const log = (tx: Db, u: Who, action: string, id: string, meta: Prisma.InputJsonObject = {}) => logged(tx as Tx, { id: u.id, today: "" }, action, id, meta);

/* The yes */

/** By the person, from their own sign-in, to the words as they stand. */
export const agree = (u: Who, id: string, words: string): Promise<void> => yes(u, id, (a) => a.own, words);
/** HR has it on paper (BR-3). */
export const agreedOnPaper = (u: Who, id: string): Promise<void> => yes(u, id, (a) => !a.own && a.adds);
async function yes(u: Who, id: string, may: (a: About) => boolean, words?: string): Promise<void> {
  const a = await about(u, id);
  if (!a?.asked || !may(a)) return gone();
  await peopleWrite(async (tx) => {
    if (await tx.employeeIdentity.count({ where: { employeeId: id } })) return;
    if (words !== undefined && words !== a.setup.text) throw new Refused("The words have changed. Reload the page and read them again.");
    await tx.employeeIdentity.create({ data: { employeeId: id, consentText: a.setup.text, consentAt: new Date(), onPaperById: a.own ? null : u.id }, select: { employeeId: true } });
    await log(tx, u, "papers.yes", id, a.own ? {} : { onPaper: true });
  });
}
/** They told HR that they take it back, as the words say they may: the numbers and every paper go at once. Papers switched off or not. */
export async function takeBack(u: Who, id: string, reason: string): Promise<void> {
  const why = reasonFrom(reason, "Say why it goes. It stays in the log.");
  noAadhaar(why);
  const a = await about(u, id);
  if (!a || a.own || !a.adds) return gone();
  await peopleWrite(async (tx) => {
    const where = { employeeId: id }, papers = await tx.employeePaper.count({ where });
    if (!(await tx.employeeIdentity.deleteMany({ where })).count) return gone(); // and the papers with it
    await log(tx, u, "papers.back", id, { papers, why });
  });
}

/* The two numbers */

const LINES = { same: "employee.pan.same", yes: "employee.papers.yes", number: "employee.paper.number" };
/** The write rolls back when a PAN is somebody else's; that it was tried stays, for HR. */
const orSamePan = <T>(u: Who, id: string, p: Promise<T>): Promise<T> => p.catch(async (e) => {
  if (e instanceof SamePan) await log(prisma, u, "pan.same", id, { others: e.others.applications, employees: e.others.employees });
  throw e;
});
type Changing = About & { identity: { pan: string | null; aadhaar: string | null } };
async function mayChange(u: Who, id: string): Promise<About> {
  const a = await about(u, id);
  return a?.asked && a.adds ? a : gone();
}
async function changing(tx: Tx, a: About): Promise<Changing> {
  const { id } = a, identity = await tx.employeeIdentity.findUnique({ where: { employeeId: id }, select: { pan: true, aadhaar: true } });
  if (!identity) throw new Refused(a.own ? "Agree first. Then you can send your papers." : "They have to agree first, from their own sign-in or on paper.");
  return { ...a, identity };
}
async function keepNumbers(tx: Tx, u: Who, a: Changing, x: Numbers) {
  const pan = x.pan?.trim().toUpperCase(), last4 = x.last4?.trim(), { identity: had, id } = a;
  // An accepted card and its number belong together: who can't accept the card can't change the number under it.
  if (a.own) for (const [askId, to, now] of [["pan", pan, had.pan && open<string>(had.pan, panFor(id))], [AADHAAR[0], last4, had.aadhaar && open<string>(had.aadhaar, aadhaarFor(id))]] as const) {
    if (to && now && to !== now && (await tx.employeePaper.count({ where: { employeeId: id, askId, state: "ACCEPTED" } }))) throw new Refused("HR has checked this number already. Ask HR to correct it.");
  }
  checkLast4(last4);
  if (last4) await tx.employeeIdentity.update({ where: { employeeId: id }, data: { aadhaar: seal(last4, aadhaarFor(id)) }, select: { employeeId: true } });
  if (pan) {
    const e = await tx.employee.findUniqueOrThrow({ where: { id }, select: { userId: true, candidateId: true, offers: { select: { candidateId: true } } } });
    const accounts = [e.userId, e.candidateId, ...e.offers.map((o) => o.candidateId)].filter((c): c is string => !!c);
    await tx.employeeIdentity.update({ where: { employeeId: id }, data: { panPrint: await panPrintFrom(tx, pan, { accounts, employeeId: id }), pan: seal(pan, panFor(id)) }, select: { employeeId: true } });
  }
  if (pan || last4) await log(tx, u, "paper.number", id, { pan: !!pan, aadhaar: !!last4 });
}
export async function saveStaffNumbers(u: Who, id: string, x: Numbers): Promise<void> {
  await mayTry(u.id, x);
  const may = await mayChange(u, id);
  await orSamePan(u, id, peopleWrite(async (tx) => {
    const a = await changing(tx, may);
    if (!x.pan?.trim() && !x.last4?.trim()) throw new Refused("Enter a number first.");
    await keepNumbers(tx, u, a, x);
  }));
}
/** Null to anyone it isn't for, and where nothing is kept. */
export async function openStaffNumbers(u: Who, id: string): Promise<{ pan: string | null; aadhaar: string | null } | null> {
  const i = (await about(u, id)) && (await prisma.employeeIdentity.findUnique({ where: { employeeId: id }, select: { pan: true, aadhaar: true } }));
  if (!i) return null;
  await log(prisma, u, "paper.numbers", id);
  return { pan: i.pan && open<string>(i.pan, panFor(id)), aadhaar: i.aadhaar && open<string>(i.aadhaar, aadhaarFor(id)) };
}

/* Papers */

/** Takes the place of one that waits or was asked for again. An accepted one stays until this one is accepted; what HR sends is, since HR looked at it. `file` comes from `readable`. */
export async function addStaffPaper(u: Who, id: string, x: Numbers & Dates & { askId: string; file: Checked }): Promise<string> {
  await mayTry(u.id, x);
  const may = await mayChange(u, id), paperId = randomUUID(), data = new Uint8Array(sealBytes(x.file.bytes, sealedFor(paperId))); // before the lock, others wait for it
  return orSamePan(u, id, peopleWrite(async (tx) => {
    const a = await changing(tx, may), ask = a.setup.list.find((q) => q.id === x.askId && q.need !== "OFF");
    if (!ask) throw new Refused("This paper isn’t asked for. Reload the page.");
    if (AADHAAR.includes(ask.id) && x.file.type !== "jpg") throw new Refused("Send a picture of the Aadhaar card, so that its number can be covered.");
    if (ask.id === AADHAAR[0] && !x.last4?.trim() && !a.identity.aadhaar) throw new Refused("Enter the last four digits of the Aadhaar number.");
    if (ask.id === "pan" && !x.pan?.trim() && !a.identity.pan) throw new Refused("Enter the PAN as well.");
    const on = datesOf(ask.id, x, a.today);
    await keepNumbers(tx, u, a, { pan: ask.id === "pan" ? x.pan : undefined, last4: ask.id === AADHAAR[0] ? x.last4 : undefined });
    await tx.employeePaper.deleteMany({ where: { employeeId: id, askId: ask.id, ...(a.own && { state: { not: "ACCEPTED" } }) } });
    // Named by us: people put numbers into file names.
    await tx.employeePaper.create({ data: { id: paperId, employeeId: id, askId: ask.id, name: `${ask.name}.${x.file.type}`, type: x.file.type, size: x.file.size, sha256: x.file.sha256, data, ...on, addedById: u.id, ...(!a.own && { state: "ACCEPTED", answeredById: u.id, answeredAt: new Date() }) }, select: { id: true } });
    await log(tx, u, "paper.add", id, { ask: ask.id });
    return paperId;
  }));
}

/** Null to anyone it isn't for, whether or not it exists. */
export async function openStaffPaper(u: Who, paperId: string): Promise<{ bytes: Uint8Array; type: "pdf" | "jpg"; name: string } | null> {
  const p = isId(paperId) ? await prisma.employeePaper.findUnique({ where: { id: paperId }, select: { employeeId: true, askId: true, type: true, name: true } }) : null;
  if (!p || !(await about(u, p.employeeId))) return null;
  const row = await prisma.employeePaper.findUnique({ where: { id: paperId }, select: { data: true } });
  if (!row?.data) return null;
  const bytes = openBytes(row.data, sealedFor(paperId));
  await log(prisma, u, "paper.open", p.employeeId, { ask: p.askId, paper: paperId });
  return { bytes, type: p.type as "pdf" | "jpg", name: p.name };
}

/** One paper for whoever in HR may change it, never its own person. */
async function forHr<T>(u: Who, paperId: string, work: (tx: Tx, p: { employeeId: string; askId: string; name: string; state: string; expiresOn: Date | null; today: Day }) => Promise<T>): Promise<T> {
  const whose = isId(paperId) ? await prisma.employeePaper.findUnique({ where: { id: paperId }, select: { employeeId: true } }) : null, a = whose && (await about(u, whose.employeeId));
  if (!a || a.own || !a.adds) return gone();
  return peopleWrite(async (tx) => work(tx, { ...((await tx.employeePaper.findUnique({ where: { id: paperId }, select: { employeeId: true, askId: true, name: true, state: true, expiresOn: true } })) ?? gone()), today: a.today }));
}
/** HR's word on one. An Aadhaar picture that is asked for again goes now, not with its replacement: its number may be readable. */
export async function answerStaffPaper(u: Who, paperId: string, x: { yes: true } | { yes: false; why: string }): Promise<void> {
  const why = x.yes ? null : x.why.trim();
  if (why !== null && (!why || why.length > 300)) throw new Refused("Say why, in up to 300 characters. The person reads this.");
  noAadhaar(why);
  await forHr(u, paperId, async (tx, p) => {
    const others ={ employeeId: p.employeeId, askId: p.askId, id: { not: paperId } }, drop = !x.yes && AADHAAR.includes(p.askId);
    if (x.yes ? p.state === "ACCEPTED" : p.state === "AGAIN") return;
    if (x.yes && p.state === "AGAIN") throw new Refused("This was asked for again already. Reload the page.");
    if (x.yes && p.expiresOn && toDay(p.expiresOn) < p.today) throw new Refused("This has expired. Ask for a valid one.");
    if (!x.yes && p.state === "ACCEPTED" && (await tx.employeePaper.count({ where: { ...others, state: "WAITING" } }))) throw new Refused("They sent a newer one. Look at that first.");
    if (x.yes || p.state === "ACCEPTED") await tx.employeePaper.deleteMany({ where: others }); // of each paper one stays
    await tx.employeePaper.update({ where: { id: paperId }, data: { state: x.yes ? "ACCEPTED" : "AGAIN", why, answeredById: u.id, answeredAt: new Date(), ...(drop && { data: null }) }, select: { id: true } });
    await log(tx, u, x.yes ? "paper.accept" : "paper.again", p.employeeId, { ask: p.askId, paper: paperId, ...(drop && { deleted: true }) });
  });
}
/** The wrong person's, or the wrong paper: it goes for good, and with a card the number that came with it. The log keeps why. */
export async function takeOffPaper(u: Who, paperId: string, reason: string): Promise<void> {
  const why = reasonFrom(reason, "Say why it goes. It stays in the log.");
  noAadhaar(why);
  await forHr(u, paperId, async (tx, p) => {
    await tx.employeePaper.delete({ where: { id: paperId }, select: { id: true } });
    const left = await tx.employeePaper.count({ where: { employeeId: p.employeeId, askId: p.askId } }), number = p.askId === "pan" ? { pan: null, panPrint: null } : p.askId === AADHAAR[0] ? { aadhaar: null } : null;
    if (number && !left) await tx.employeeIdentity.update({ where: { employeeId: p.employeeId }, data: number, select: { employeeId: true } });
    await log(tx, u, "paper.off", p.employeeId, { ask: p.askId, paper: paperId, name: p.name, why });
  });
}

/* Reading */

type Given = { askId: string; from: "here" | "mandate" | "joining"; state: string; expiresOn: Day | null };
/** What the list of joining papers calls them. A photo ID is no Aadhaar: it may show the whole number. */
const JOINING = Prisma.sql`(VALUES ('address-proof', 'address'), ('qualification', 'education'), ('relieving-letter', 'relieving')) AS same("from", "to")`;
/** What is here of each paper of employee `t`, wherever it was given, as `g`: for the company, whoever may open it (FR-12). */
const GIVEN = Prisma.sql`(
  SELECT r."askId", 'here' AS "from", r."state", r."expiresOn" FROM "EmployeePaper" r WHERE r."employeeId" = t."id" AND r."state" <> 'AGAIN'
  UNION ALL SELECT r."askId", 'mandate', r."state", r."expiresOn" FROM "Offer" o JOIN "Opening" q ON q."driveId" = o."driveId" JOIN "Mandate" m ON m."openingId" = q."id"
    JOIN "Application" a ON a."openingId" = q."id" AND a."userId" = o."candidateId" AND a."sameAsId" IS NULL JOIN "Paper" r ON r."applicationId" = a."id" AND r."state" <> 'AGAIN' WHERE o."employeeId" = t."id" AND o."state" = 'JOINED'
  UNION ALL SELECT same."to", 'joining', 'ACCEPTED', NULL FROM "Offer" o JOIN "OfferFile" f ON f."offerId" = o."id" AND f."kind" = 'DOCUMENT' AND f."review" = 'ACCEPTED' AND f."data" IS NOT NULL JOIN ${JOINING} ON same."from" = f."documentId" WHERE o."employeeId" = t."id" AND o."state" = 'JOINED'
)`;
const GIVENS = Prisma.sql`COALESCE((SELECT jsonb_agg(jsonb_build_object('askId', g."askId", 'from', g."from", 'state', g."state", 'expiresOn', g."expiresOn"::text)) FROM ${GIVEN} g), '[]'::jsonb) AS given`;

/** How one of the list stands. What has run out counts for nothing any more, unless a newer one waits. */
function standing(ask: StaffAsk, given: Given[], today: Day) {
  const these = given.filter((g) => g.askId === ask.id), good = these.filter((g) => !g.expiresOn || g.expiresOn >= today), until = these.some((g) => !g.expiresOn) ? null : these.map((g) => g.expiresOn!).sort().at(-1) ?? null;
  return { missing: ask.need === "REQUIRED" && !good.length, waiting: these.some((g) => g.from === "here" && g.state === "WAITING"), expired: these.length > 0 && !good.length, until, elsewhere: these.find((g) => g.from !== "here") ?? null };
}

/** `papers`: the accepted one first, then the one that waits or was asked for again. `elsewhere`: it was given for a mandate or when joining. */
export type StaffAsked = StaffAsk & { required: boolean; papers: (PaperSeen & { id: string })[]; elsewhere: Given | null; missing: boolean; expired: boolean };
/** Everything about one person's papers, for them or for HR who may open them. Null: it isn't the reader's. */
export async function papersOfStaff(u: Who, id: string) {
  const a = await about(u, id);
  if (!a) return null;
  const [identity, rows, [{ given }], others] = await Promise.all([
    prisma.employeeIdentity.findUnique({ where: { employeeId: id }, select: { consentText: true, consentAt: true, onPaperById: true, pan: true, aadhaar: true } }),
    prisma.employeePaper.findMany({ where: { employeeId: id }, orderBy: { state: "asc" }, select: { id: true, askId: true, name: true, type: true, state: true, why: true, addedAt: true, issuedOn: true, expiresOn: true } }),
    prisma.$queryRaw<{ given: Given[] }[]>`SELECT ${GIVENS} FROM (SELECT ${id}::text AS "id") t`,
    a.own ? null : triedLast(id, LINES),
  ]);
  const asks: StaffAsked[] = a.setup.list.map((q) => {
    const papers = rows.filter((p) => p.askId === q.id).map(({ askId: _, ...p }) => {
      const expiresOn = p.expiresOn && toDay(p.expiresOn);
      return { ...p, state: p.state as PaperSeen["state"], issuedOn: p.issuedOn && toDay(p.issuedOn), expiresOn, expired: !!expiresOn && expiresOn < a.today };
    });
    const { elsewhere, missing, expired } = standing(q, given, a.today);
    return { ...q, required: q.need === "REQUIRED", papers, elsewhere, missing, expired };
  }).filter((q) => (a.asked && q.need !== "OFF") || q.papers.length);
  const samePan: { staff: StaffNamed["people"]; applicants: Applicant[]; hidden: boolean } | null = others && await Promise.all([staffNamed(u, others.employees), applicantsNamed(u, others.applications)])
    .then(([staff, applicants]) => ({ staff: staff?.people ?? [], applicants, hidden: !!staff?.hidden || applicants.length < others.applications.length }));
  return {
    id, own: a.own, asking: a.asked, adds: a.adds && a.asked, answers: a.adds && !a.own, agency: a.agency, months: a.setup.months, words: a.setup.text,
    consent: identity && { text: identity.consentText, at: identity.consentAt, onPaper: !!identity.onPaperById }, asks, hasPan: !!identity?.pan, hasAadhaar: !!identity?.aadhaar, samePan,
  };
}
export type StaffPapersSeen = NonNullable<Awaited<ReturnType<typeof papersOfStaff>>>;

export type Owes = { id: string; number: string; name: string; departmentId: string | null; locationId: string | null; agreed: boolean; missing: string[]; /** Sent, and HR hasn't looked at it. */ waiting: string[]; ending: { name: string; on: Day; left: number }[] };
/** Everybody this reader looks after who owes a paper, sent one, or has one that runs out within 30 days or has run out (FR-11). One query, however many they are. */
export async function whoOwes(v: Viewer): Promise<Owes[]> {
  const { on, list } = await staffPapers(), asks = list.filter((a) => a.need !== "OFF");
  if (!on || !v.scope) return [];
  const rows = await prisma.$queryRaw<(Pick<Owes, "id" | "number" | "name" | "departmentId" | "locationId" | "agreed"> & { given: Given[] })[]>`
    SELECT t."id", t."number", t."name", t."departmentId", t."locationId", EXISTS (SELECT 1 FROM "EmployeeIdentity" i WHERE i."employeeId" = t."id") AS agreed, ${GIVENS}
    FROM employees_as_of(${v.today}::date) t WHERE t."status" IN ('active', 'notice') AND ${OURS} AND ${peopleWhere(v, "full")} AND t."id" <> ALL (${v.selves}) ORDER BY t."name", t."id"`;
  const soon = addDays(v.today, 30);
  return rows.flatMap(({ given, ...p }) => {
    const all = asks.map((a) => ({ name: a.name, ...standing(a, given, v.today) })), names = (of: typeof all) => of.map((a) => a.name);
    const x: Owes = { ...p, missing: names(all.filter((a) => a.missing)), waiting: names(all.filter((a) => a.waiting)), ending: all.flatMap((a) => (a.until && a.until <= soon ? [{ name: a.name, on: a.until, left: Math.round((Date.parse(a.until) - Date.parse(v.today)) / 86_400_000) }] : [])) };
    return x.missing.length + x.waiting.length + x.ending.length ? [x] : [];
  });
}
