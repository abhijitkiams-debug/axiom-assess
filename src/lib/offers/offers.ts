/**
 * Everything that may happen to an offer (offer-and-join, DESIGN sections 2, 4 and 7). An offer is a stack of versions and only the top one
 * counts. Every write moves the offer's `revision` in the same step, so of two writes at once one wins and the other is told.
 * HR's functions look the offer up through access.ts, so one that isn't theirs is not found. The database holds the main rules too (7_offers).
 */
import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { isId } from "../access";
import { KIND_OF } from "../accounts";
import { prisma } from "../db";
import { notWithdrawn } from "../drive-access";
import { progress, type Decision } from "../drives";
import { waitsForPapers } from "../field/paper-list";
import { carryPay, inLetter, termsFor, type Terms } from "../field/pay-parts";
import { sameText } from "../groups";
import { parseIdentifier } from "../identifier";
import { whyFilled } from "../openings/openings";
import { notYours } from "../openings/referrals";
import { samePerson } from "../password";
import { inScope, type Person, type Viewer } from "../people/access";
import { Refused, Stale, type Actor, type Tx } from "../people/changes";
import { addDays, hasLeft, isDay, showDay, toDay, TYPE_LABEL, type Day, type EmploymentType } from "../people/fields";
import { open, openBytes, seal, sealBytes } from "../secrets";
import { generatePassword, isUniqueViolation } from "../students";
import { findOffer, type Offer } from "./access";
import { checked, type Checked, type FileType } from "./files";
import { blanks, fill, knownBlanks, PAY_BLANKS, saysWhatIsNew, withoutGaps, type Purpose, type TermBlank } from "./letter";
import { makeLetter, PdfError, unprintable } from "./pdf";
import { inPdfWorker } from "./pdf-run";
import { startJoining } from "./setup";
import { can, DECLINE_REASONS, LIVE, OFFER_LABEL, sameName, stateOn, unready, wrongLastDay, type Action, type OfferState } from "./terms";

/** What HR typed for a letter's own blanks, salary included. */
export type Typed = Record<string, string>;
export type OfferInput = {
  name: string; title: string; entityId: string; locationId: string; departmentId: string | null; gradeId: string | null; designationId: string | null; costCentreId: string | null;
  managerId: string | null; employmentType: EmploymentType | null; joinOn: Day | null; answerBy: Day | null;
  /** The agency that employs them (field-hiring D10); null: we do. Not said, it stays as it was. */
  employerId?: string | null;
  /** "keep" leaves an uploaded letter as it is, and makes one from a template again so that it follows the terms. */
  letter: { file: Checked } | { templateId: string; typed: Typed } | "keep" | null;
};

const date = (d: Day | null) => (d ? new Date(d) : null);
export const log = (tx: Tx, actorId: string, action: string, offerId: string, meta: Prisma.InputJsonObject = {}) =>
  tx.auditLog.create({ data: { actorId, action: `offer.${action}`, entity: "offer", entityId: offerId, meta } });
const refusePdf = (e: unknown): never => { throw e instanceof PdfError ? new Refused(e.message) : e; };

/* ------------------------------ Files ------------------------------ */

const filePurpose = (id: string) => `offer-file:${id}`;
/** Without its own key a letter would be locked with the sign-in secret, and lost the day that is changed. */
export const needKey = () => { if (process.env.NODE_ENV === "production" && !process.env.SETTINGS_KEY) throw new Refused("Letters and documents can’t be saved yet: the server needs its SETTINGS_KEY first."); };
export async function putFile(tx: Tx, offerId: string, kind: "LETTER" | "SIGNED" | "DOCUMENT" | "APPOINTMENT" | "APPOINTMENT_SIGNED", f: Checked, by: string, documentId?: string): Promise<string> {
  needKey();
  const id = randomUUID();
  const sealed = new Uint8Array(sealBytes(f.bytes, filePurpose(id)));
  await tx.offerFile.create({ data: { id, offerId, kind, name: f.name, type: f.type, size: f.size, sha256: f.sha256, data: sealed, createdById: by, ...(documentId && { documentId, review: "WAITING" }) }, select: { id: true } });
  return id;
}

/** Is this offer the viewer's own, by the account it was sent to or by the record it became? */
export const isTheirs = (v: Viewer, o: { candidateId: string; employeeId: string | null }) => o.candidateId === v.userId || (v.employeeId !== null && o.employeeId === v.employeeId);

/** A file, for someone who may see it; null otherwise, and once it has been cleared away. Logged first: no entry, no file (BR-7). `reads`: which kinds, of other people's. */
export async function openFile(v: Viewer, fileId: string, reads: (kind: string) => boolean = () => true): Promise<{ bytes: Uint8Array; type: FileType; name: string } | null> {
  if (!isId(fileId)) return null;
  const one = { select: { id: true }, take: 1 } as const;
  const f = await prisma.offerFile.findUnique({
    where: { id: fileId },
    select: { offerId: true, kind: true, name: true, type: true, offer: { select: { candidateId: true, employeeId: true } }, letterOf: { ...one, where: { approvedAt: { not: null } } }, signedOf: one, appointment: one, appointed: one },
  });
  if (!f) return null;
  const forThem = f.kind === "DOCUMENT" || f.letterOf.length + f.signedOf.length + f.appointment.length + f.appointed.length > 0;
  if (!(forThem && isTheirs(v, f.offer)) && !(reads(f.kind) && (await findOffer(v, f.offerId)))) return null;
  const row = await prisma.offerFile.findUnique({ where: { id: fileId }, select: { data: true } });
  if (!row?.data) return null;
  const bytes = openBytes(row.data, filePurpose(fileId));
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "offer.open", entity: "offer", entityId: f.offerId, meta: { of: f.offer.candidateId, file: fileId, kind: f.kind } } });
  return { bytes, type: f.type as FileType, name: f.name };
}

/* ------------------------------ Terms and letter ------------------------------ */

export type FromTemplate = { templateId: string; typed: Typed };
const inputPurpose = (versionId: string) => `offer-letter:${versionId}`;
const readInput = (v: { id: string; letterInput: string | null }) => (v.letterInput ? open<FromTemplate>(v.letterInput, inputPurpose(v.id)) : null);
/** What HR typed for this version's letter, to fill the form with. */
export const typedFor = (o: Offer): FromTemplate | null => readInput(o.now);

export const ITEMS = [["entityId", "LEGAL_ENTITY", "a legal entity"], ["locationId", "LOCATION", "a location"], ["departmentId", "DEPARTMENT", "a department"], ["gradeId", "GRADE", "a grade"], ["designationId", "DESIGNATION", "a designation"], ["costCentreId", "COST_CENTRE", "a cost centre"]] as const;

export const cleanTyped = (typed: Typed): Typed => Object.fromEntries(Object.entries(typed).slice(0, 100).map(([k, s]) => [k.slice(0, 100), String(s).trim().slice(0, 2000)]));
/**
 * A letter from a template. One with gaps is never made, so it can't be sent by mistake. `keep`: a retired template it may still use.
 * `number` gives the letter its number, once nothing is missing any more. It stands where the template says, or at the foot.
 */
export async function templateLetter(from: FromTemplate, terms: Partial<Record<TermBlank, string | undefined>>, company: string, file: string, keep?: string, purpose: Purpose = "OFFER", number?: () => Promise<string>): Promise<{ input: FromTemplate; file: Checked | null; empty: string[] }> {
  const input = { templateId: from.templateId, typed: cleanTyped(from.typed) };
  const t = await prisma.letterTemplate.findUnique({ where: { id: from.templateId } });
  if (!t || t.purpose !== purpose || (t.retired && t.id !== keep)) throw new Refused("Choose a letter template from the list.");
  const known = [...knownBlanks(purpose), ...PAY_BLANKS.filter((b) => b in terms)];
  const promotion = purpose === "PROMOTION";
  if (promotion && !saysWhatIsNew(t.body, terms)) throw new Refused("This template says neither the new designation nor the new grade. Choose another one.");
  const body = promotion ? withoutGaps(t.body, terms) : t.body;
  const words = (no?: string) => fill(body, { ...terms, ...(no && { "letter number": no }) } as Partial<Record<TermBlank, string>>, input.typed, known);
  const { text, empty } = words(number && "0");
  if (empty.length) return { input, empty, file: null };
  const [odd] = await unprintable([`${company} ${text}`]);
  if (odd) throw new Refused(odd);
  const no = await number?.();
  return { input, empty, file: checked(await makeLetter(company, words(no).text, blanks(t.body, []).includes("letter number") ? undefined : no).catch(refusePdf), "pdf", file) };
}

export type RecordTerms = Partial<Record<TermBlank, string>>;
/** What a letter says about each of these people, from their rows. */
export async function recordTerms(people: Person[]): Promise<Map<string, RecordTerms>> {
  const [items, managers] = await Promise.all([
    prisma.orgItem.findMany({ where: { id: { in: people.flatMap((p) => ITEMS.flatMap(([k]) => p[k] ?? [])) } }, select: { id: true, name: true } }),
    prisma.employee.findMany({ where: { id: { in: people.flatMap((p) => p.managerId ?? []) } }, select: { id: true, name: true } }),
  ]);
  const names = new Map([...items, ...managers].map((i) => [i.id, i.name])), named = (id: string | null) => names.get(id ?? "");
  return new Map(people.map((p) => [p.id, {
    name: p.name, "employee number": p.number, "job title": named(p.designationId), "legal entity": named(p.entityId), location: named(p.locationId), department: named(p.departmentId), grade: named(p.gradeId), designation: named(p.designationId),
    manager: named(p.managerId), "employment type": p.employmentType ? TYPE_LABEL[p.employmentType] : undefined, "joining date": showDay(toDay(p.joinedOn)),
  }]));
}

/** A letter to an employee, filled in from their record as it is on `today`. Refused when the record lacks something it uses. */
export async function recordLetter(from: FromTemplate, p: Person, today: Day, file: string, purpose: Purpose, more: RecordTerms = {}, number?: () => Promise<string>): Promise<Checked> {
  const terms = (await recordTerms([p])).get(p.id)!;
  const made = await templateLetter(from, { ...terms, today: showDay(today), ...more }, terms["legal entity"]!, file, undefined, purpose, number);
  const lacks = made.empty.filter((k) => knownBlanks(purpose).includes(k));
  if (lacks.length) throw new Refused(`This template uses ${lacks.join(", ")}, and their employee record has none. Choose another template.`);
  if (!made.file) throw new Refused(`The letter still needs: ${made.empty.join(", ")}.`);
  return made.file;
}

export const THEIR_LETTER = "They will be on an agency’s payroll. Upload the agency’s own letter.";
const inMandate = (o: Offer) => !!o.drive?.opening?.mandate;
/** What the letter may say of the salary. Undefined outside a mandate, where HR types it into the letter. */
export const salaryOf = async (o: Offer): Promise<Terms | null | undefined> => (inMandate(o) ? termsFor(o.now.id) : undefined);

/** Checks everything typed or chosen, and makes the letter. Nothing is saved yet. `was` is the version being changed. `salary`: as salaryOf gives it. */
export async function prepare(v: Viewer, actor: Actor, x: OfferInput, was: Offer["now"] | undefined, salary: Terms | null | undefined) {
  const [name, title] = [x.name.trim().replace(/\s+/g, " "), x.title.trim()];
  if (!name || name.length > 120) throw new Refused("Enter the person's name, up to 120 characters.");
  if (title.length > 120) throw new Refused("Use up to 120 characters for the job title.");
  if (x.employmentType !== null && !Object.hasOwn(TYPE_LABEL, x.employmentType)) throw new Refused("Choose an employment type from the list.");
  for (const [d, label] of [[x.joinOn, "joining date"], [x.answerBy, "last day to answer"]] as const) if (d !== null && !isDay(d)) throw new Refused(`Enter a real date for the ${label}.`);
  const items = new Map((await prisma.orgItem.findMany({ where: { id: { in: ITEMS.flatMap(([k]) => x[k] ?? []) } }, select: { id: true, kind: true, name: true } })).map((i) => [i.id, i]));
  for (const [k, kind, label] of ITEMS) if ((x[k] !== null || k === "entityId" || k === "locationId") && items.get(x[k] ?? "")?.kind !== kind) throw new Refused(`Choose ${label} from the list.`);
  if (!inScope(v.scope, x)) throw new Refused("Choose a legal entity and location you look after.");
  const [manager] = x.managerId ? await prisma.$queryRaw<{ name: string }[]>`SELECT "name" FROM employees_as_of(${actor.today}::date) WHERE "id" = ${x.managerId} AND "status" <> 'left'` : [];
  if (x.managerId && !manager) throw new Refused("Choose a manager from the list.");
  const employerId = x.employerId === undefined ? (was?.employerId ?? null) : x.employerId;
  if (employerId && salary === undefined) throw new Refused("Only someone hired in a mandate can be on an agency’s payroll.");
  if (employerId && employerId !== was?.employerId && !(isId(employerId) && (await prisma.fieldItem.count({ where: { id: employerId, kind: "AGENCY", retiredOn: null } })))) throw new Refused("Choose the agency from the list.");

  const { answerBy, letter, joinOn, ...rest } = x;
  const terms = { ...rest, name, title, employerId, joinOn: date(joinOn) };
  const before = was ? readInput(was) : null;
  const from = letter === "keep" ? before : letter && "templateId" in letter ? letter : null;
  if (!from) return { terms, answerBy, input: null, file: letter && letter !== "keep" && "file" in letter ? letter.file : null, keepId: letter === "keep" ? (was?.letterId ?? null) : null, empty: [] };
  if (employerId) throw new Refused(THEIR_LETTER);

  const named = (id: string | null) => (id ? items.get(id)?.name : undefined);
  const made = await templateLetter(from, {
    name,"job title": title, "legal entity": named(x.entityId), location: named(x.locationId), department: named(x.departmentId), grade: named(x.gradeId), designation: named(x.designationId),
    manager: manager?.name, "employment type": x.employmentType ? TYPE_LABEL[x.employmentType] : undefined, "joining date": joinOn ? showDay(joinOn) : undefined,
    "last day to answer": answerBy ? showDay(answerBy) : undefined, today: showDay(actor.today), ...(salary !== undefined && inLetter(salary)),
  }, named(x.entityId)!, `Offer letter ${name}`, before?.templateId);
  return { terms, answerBy, keepId: null, ...made };
}
type Prepared = Awaited<ReturnType<typeof prepare>>;

/** The columns of a version, once its letter is stored. */
async function versionData(tx: Tx, actor: Actor, offerId: string, versionId: string, p: Prepared) {
  needKey();
  return { ...p.terms, letterId: p.file ? await putFile(tx, offerId, "LETTER", p.file, actor.id) : p.keepId, letterInput: p.input && seal(p.input, inputPurpose(versionId)) };
}

/* ------------------------------ HR: make, approve, change, end ------------------------------ */

const NOT_ALLOWED: Record<Action, string> = {
  edit: "be changed. Start a new version instead", submit: "be submitted", approve: "be approved", sendBack: "be sent back", extend: "be extended", answer: "be answered on paper", revise: "get a new version", withdraw: "be withdrawn", pay: "have its salary changed",
  prepare: "have its joining changed", join: "be recorded as joined or not", follow: "have documents or tasks", appoint: "have an appointment letter",
};
/** The offer as it is now, if this may happen to it. */
export async function start(v: Viewer, actor: Actor, id: string, revision: number, action: Action): Promise<Offer> {
  const o = await findOffer(v, id, actor.today);
  if (!o) throw new Refused("Offer not found. Reload the page.");
  await notYours(actor.id, { users: [o.candidateId] });
  if (o.revision !== revision) throw new Stale("Someone changed this offer while you had it open. Reload the page.");
  if (can(action, o.state) && !can(action, o.state, !!o.endedAt)) throw new Refused("This offer expired over 30 days ago and its letter is cleared. Withdraw it, then make a new one.");
  if (!can(action, o.state)) throw new Refused(`This offer is ${OFFER_LABEL[o.state].toLowerCase()}, so it can't ${NOT_ALLOWED[action]}.`);
  return o;
}
/** Saves in one step, or not at all when someone else saved since `start`. */
export const save = (actor: Actor, o: Offer, action: string, data: Prisma.OfferUncheckedUpdateManyInput, more: (tx: Tx) => Promise<unknown> = async () => {}, meta: Prisma.InputJsonObject = {}) =>
  prisma.$transaction(async (tx) => {
    const { count } = await tx.offer.updateMany({ where: { id: o.id, revision: o.revision }, data: { ...data, revision: { increment: 1 } } });
    if (!count) throw new Stale("Someone changed this offer while you had it open. Reload the page.");
    await more(tx);
    await log(tx, actor.id, action, o.id, { version: o.live, ...meta });
  }, { timeout: 20_000 });

const withdrew = async (candidateId: string, driveId: string) => !(await prisma.drive.count({ where: { id: driveId, ...notWithdrawn(candidateId) } }));
/** Was this person selected in this drive? */
async function selectedIn(candidateId: string, driveId: string): Promise<boolean> {
  if (await withdrew(candidateId, driveId)) return false;
  const rounds = await prisma.driveRound.findMany({ where: { driveId }, select: { id: true, order: true, kind: true, assessmentId: true, decisions: { where: { userId: candidateId }, select: { decision: true } } } });
  return progress(rounds, false, new Map(rounds.flatMap((r) => r.decisions.map((d) => [r.id, d.decision as Decision])))).selected;
}

export async function createOffer(v: Viewer, actor: Actor, to: { candidateId: string; driveId: string | null }, x: OfferInput): Promise<string> {
  const c = await prisma.user.findUnique({ where: { id: to.candidateId }, select: { role: true, active: true, employee: { select: { periods: true } }, hiredAs: { select: { periods: true } }, offers: { where: { state: "JOINED" }, select: { employee: { select: { periods: true } } } } } });
  if (c?.role !== "CANDIDATE") throw new Refused("Candidate not found. Reload the page.");
  await notYours(actor.id, { users: [to.candidateId] });
  if (!c.active) throw new Refused("This person’s account is switched off, so they couldn’t read an offer. Switch it on under Candidates first.");
  if ([c.employee, ...c.hiredAs, ...c.offers.map((o) => o.employee)].some((e) => e && !hasLeft(e.periods, actor.today))) throw new Refused("This person already works here.");
  if (to.driveId && !(await selectedIn(to.candidateId, to.driveId))) throw new Refused("This person isn't selected in that drive.");
  const full = to.driveId && (await whyFilled(to.driveId));
  if (full) throw new Refused(full);
  const papers = to.driveId && (await waitsForPapers(to.candidateId, to.driveId, actor.today));
  if (papers) throw new Refused(papers);
  // Their first visit still fills a place in this mandate, so another would fill two (field-hiring BR-1).
  if (to.driveId && (await prisma.offer.count({ where: { driveId: to.driveId, candidateId: to.candidateId, visit: { isNot: null }, replaced: null } }))) throw new Refused("They fill a place here from the time before. Replace them on their page in the mandate first, then make a new offer.");
  const p = await prepare(v, actor, x, undefined, to.driveId && (await prisma.mandate.count({ where: { opening: { driveId: to.driveId } } })) ? null : undefined);
  const [id, versionId] = [randomUUID(), randomUUID()];
  try {
    await prisma.$transaction(async (tx) => {
      await tx.offer.create({ data: { id, candidateId: to.candidateId, driveId: to.driveId, answerBy: date(p.answerBy) }, select: { id: true } });
      await tx.offerVersion.create({ data: { id: versionId, offerId: id, number: 1, editorIds: [actor.id], ...(await versionData(tx, actor, id, versionId, p)) }, select: { id: true } });
      await log(tx, actor.id, "create", id, { version: 1, of: to.candidateId });
    }, { timeout: 20_000 });
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused("This person already has an offer. Withdraw it first, or change it.");
    throw e;
  }
  return id;
}

const editors = (o: Offer, actor: Actor) => [...new Set([...o.now.editorIds, actor.id])];

/** The draft and its letter as prepared. */
export async function remake(tx: Tx, actor: Actor, o: Offer, p: Prepared) {
  await tx.offerVersion.update({ where: { id: o.now.id }, data: { ...(await versionData(tx, actor, o.id, o.now.id, p)), editorIds: editors(o, actor) }, select: { id: true } });
  await tx.offerFile.deleteMany({ where: { offerId: o.id, kind: "LETTER", letterOf: { none: {} } } }); // the letter this one replaced
}

export async function saveDraft(v: Viewer, actor: Actor, id: string, revision: number, x: OfferInput): Promise<void> {
  const o = await start(v, actor, id, revision, "edit");
  const p = await prepare(v, actor, x, o.now, await salaryOf(o));
  await save(actor, o, "edit", { answerBy: date(p.answerBy) }, (tx) => remake(tx, actor, o, p));
}

/** Why this version can't go to the person yet. */
async function check(v: Viewer, actor: Actor, o: Offer) {
  const n = o.now;
  if (o.driveId && (await withdrew(o.candidateId, o.driveId))) throw new Refused("They withdrew their application, so this offer can't go to them.");
  const full = o.driveId && (await whyFilled(o.driveId));
  if (full) throw new Refused(full);
  if (inMandate(o) && !n.pay) throw new Refused("Record the salary first.");
  if (n.letterInput && !n.letterId) {
    const { empty } = await prepare(v, actor, inputOf(o), n, await salaryOf(o));
    if (empty?.length) throw new Refused(`The letter still needs: ${empty.join(", ")}.`);
  }
  const why = unready({ title: n.title, employmentType: n.employmentType, joinOn: n.joinOn && toDay(n.joinOn), answerBy: o.answerBy, letterId: n.letterId }, actor.today);
  if (why) throw new Refused(why);
  const old = [n.entity, n.location, n.department, n.grade, n.designation, n.costCentre].find((i) => i?.retiredOn);
  if (old) throw new Refused(`${old.name} is retired. Choose another.`);
}
/** The live version as the form sends it, with its letter kept. */
export const inputOf = (o: Offer): OfferInput => {
  const { name, title, entityId, locationId, departmentId, gradeId, designationId, costCentreId, managerId, employmentType, employerId, joinOn } = o.now;
  return { name, title, entityId, locationId, departmentId, gradeId, designationId, costCentreId, managerId, employmentType, employerId, joinOn: joinOn && toDay(joinOn), answerBy: o.answerBy, letter: "keep" };
};

export async function submit(v: Viewer, actor: Actor, id: string, revision: number): Promise<void> {
  const o = await start(v, actor, id, revision, "submit");
  const papers = o.driveId && (await waitsForPapers(o.candidateId, o.driveId, actor.today));
  if (papers) throw new Refused(papers);
  await check(v, actor, o);
  await save(actor, o, "submit", { state: "WAITING" }, (tx) => tx.offerVersion.update({ where: { id: o.now.id }, data: { submittedAt: new Date(), editorIds: editors(o, actor) }, select: { id: true } }));
}

export async function approve(v: Viewer, actor: Actor, id: string, revision: number): Promise<void> {
  const o = await start(v, actor, id, revision, "approve");
  if (o.now.editorIds.includes(actor.id) || o.candidateId === actor.id) throw new Refused("You prepared or changed this offer, so someone else has to approve it.");
  await check(v, actor, o); // a day may have passed since it was submitted
  const passwordHash = await bcrypt.hash(generatePassword(), 10);
  await save(actor, o, "approve", { state: "SENT" }, async (tx) => {
    await tx.offerVersion.update({ where: { id: o.now.id }, data: { approvedById: actor.id, approvedAt: new Date() }, select: { id: true } });
    // Whoever handed out a temporary password earlier may still have it, and it would open the letter. HR gives them a new one from the offer.
    // A recruiter who saw the first one may have chosen the next as well (field-hiring, ADR-013), so there HR's own has to come since.
    const last = await tx.auditLog.findFirst({ where: { entityId: o.candidateId, action: { in: ["reset-password", "recruiter-password"] } }, orderBy: { createdAt: "desc" }, select: { action: true } });
    await tx.user.updateMany({ where: { id: o.candidateId, ...(last?.action !== "recruiter-password" && { mustChangePassword: true }) }, data: { passwordHash, mustChangePassword: true, passwordChangedAt: new Date() } });
  });
}

export const reasonFrom = (s: string, ask: string) => {
  const reason = s.trim();
  if (!reason) throw new Refused(ask);
  if (reason.length > 500) throw new Refused("Use up to 500 characters for the reason.");
  return reason;
};

export async function sendBack(v: Viewer, actor: Actor, id: string, revision: number, why: string): Promise<void> {
  const returnReason = reasonFrom(why, "Say what has to change.");
  const o = await start(v, actor, id, revision, "sendBack");
  await save(actor, o, "return", { state: "DRAFT" }, (tx) => tx.offerVersion.update({ where: { id: o.now.id }, data: { returnReason, submittedAt: null }, select: { id: true } }));
}

export async function extend(v: Viewer, actor: Actor, id: string, revision: number, day: Day): Promise<void> {
  const o = await start(v, actor, id, revision, "extend");
  const why = isDay(day) ? wrongLastDay(day, toDay(o.now.joinOn!), actor.today) : "Enter a real date.";
  if (why) throw new Refused(why);
  await save(actor, o, "extend", { answerBy: date(day) }, undefined, { from: o.answerBy, to: day });
}

/** New terms or a new letter for an offer that was approved: a new version, approved and answered again. The old one can no longer be. */
export async function revise(v: Viewer, actor: Actor, id: string, revision: number, x: OfferInput): Promise<void> {
  const o = await start(v, actor, id, revision, "revise");
  const p = await prepare(v, actor, x, o.now, await salaryOf(o));
  const [versionId, number] = [randomUUID(), o.live + 1];
  await save(actor, o, "revise", { state: "DRAFT", live: number, answerBy: date(p.answerBy) }, async (tx) => {
    await tx.offerVersion.create({ data: { id: versionId, offerId: o.id, number, editorIds: [actor.id], ...(await versionData(tx, actor, o.id, versionId, p)) }, select: { id: true } });
    await carryPay(tx, o.now.id, versionId);
  }, { version: number });
}

export async function withdraw(v: Viewer, actor: Actor, id: string, revision: number, why: string): Promise<void> {
  const o = await start(v, actor, id, revision, "withdraw");
  await save(actor, o, "withdraw", { state: "WITHDRAWN", endedAt: new Date(), endReason: reasonFrom(why, "Say why it is withdrawn.") });
}

/** An acceptance made on paper: the signed copy, and why it wasn't done here. Marked as such for good. */
export async function recordPaper(v: Viewer, actor: Actor, id: string, revision: number, x: { file: Checked; note: string }): Promise<void> {
  const answerNote = reasonFrom(x.note, "Say why it was signed on paper.");
  const o = await start(v, actor, id, revision, "answer");
  await save(actor, o, "paper", { state: "ACCEPTED" }, async (tx) => {
    const signedId = await putFile(tx, o.id, "SIGNED", x.file, actor.id);
    await tx.offerVersion.update({ where: { id: o.now.id }, data: { answer: "PAPER", answeredAt: new Date(), signedId, letterSha: o.now.letter!.sha256, recordedById: actor.id, answerNote }, select: { id: true } });
    await startJoining(tx, o.id, actor.today);
  });
}

/* ------------------------------ The candidate ------------------------------ */

const theirs = {
  id: true, state: true, live: true, answerBy: true, driveId: true, joining: { select: { joinOn: true } },
  versions: {
    where: { approvedAt: { not: null } }, orderBy: { number: "desc" }, take: 1,
    select: {
      number: true, name: true, title: true, employmentType: true, joinOn: true, answer: true, answeredAt: true,
      entity: { select: { name: true } }, location: { select: { name: true } }, department: { select: { name: true } }, designation: { select: { name: true } }, manager: { select: { name: true } },
      letter: { select: { id: true, name: true } }, signed: { select: { id: true } },
    },
  },
} satisfies Prisma.OfferSelect;

/** Their offer as they may know it: the last approved version, and nothing at all before there is one (AC-A2). */
export async function candidateOffer(candidateId: string, today: Day) {
  const all = await prisma.offer.findMany({ where: { candidateId, versions: { some: { approvedAt: { not: null } } } }, orderBy: { createdAt: "desc" }, select: theirs });
  const o = all.find((x) => LIVE.includes(x.state as OfferState)) ?? all[0];
  if (!o) return null;
  const answerBy = o.answerBy && toDay(o.answerBy);
  const state = stateOn({ state: o.state as OfferState, answerBy }, today);
  const signed = o.versions[0].signed && (await prisma.offerFile.findFirst({ where: { id: o.versions[0].signed.id, data: { not: null } }, select: { id: true } })); // null once cleared
  const joinOn = (state === "ACCEPTED" || state === "JOINED" ? o.joining?.joinOn : null) ?? o.versions[0].joinOn; // HR may have moved it since
  return { id: o.id, state, updating: state === "DRAFT" || state === "WAITING", answerBy, version: { ...o.versions[0], joinOn }, signedId: signed?.id ?? null };
}

export const RELOAD = "This offer has changed. Reload the page.";
type Held = { state: string; live: number; answerBy: Date | null };
/** Why this version can't be answered now, or null. */
function closed(o: Held, seen: boolean, number: number, today: Day): string | null {
  if (!seen) return RELOAD; // never approved: as if there were none
  const answerBy = o.answerBy && toDay(o.answerBy);
  const state = stateOn({ state: o.state as OfferState, answerBy }, today);
  if (state === "WITHDRAWN") return "This offer was withdrawn.";
  if (state === "DRAFT" || state === "WAITING") return "Your offer is being updated. You can answer the new one when it is here.";
  if (o.live !== number) return RELOAD;
  if (state === "EXPIRED") return `The last day to answer was ${showDay(answerBy)}. Ask HR if it can be extended.`;
  return state === "SENT" ? null : RELOAD;
}

/** The person's answer, saved with the offer's row held, so a withdrawal or new version at the same moment either came first or is told. */
async function answer(candidateId: string, id: string, number: number, today: Day, as: "ACCEPTED" | "DECLINED", more: (tx: Tx) => Promise<Prisma.OfferVersionUncheckedUpdateInput>) {
  await prisma.$transaction(async (tx) => {
    const [o] = await tx.$queryRaw<Held[]>`SELECT "state", "live", "answerBy" FROM "Offer" WHERE "id" = ${id} AND "candidateId" = ${candidateId} FOR UPDATE`;
    const v = o && (await tx.offerVersion.findUnique({ where: { offerId_number: { offerId: id, number } }, select: { id: true, approvedAt: true, answer: true } }));
    if (o?.state === as && o.live === number && v?.answer === as) return; // pressed twice
    const why = o ? closed(o, !!v?.approvedAt, number, today) : RELOAD;
    if (why) throw new Refused(why);
    await tx.offerVersion.update({ where: { id: v!.id }, data: { answer: as, answeredAt: new Date(), ...(await more(tx)) }, select: { id: true } });
    await tx.offer.update({ where: { id }, data: { state: as, revision: { increment: 1 }, ...(as === "DECLINED" && { endedAt: new Date() }) }, select: { id: true } });
    if (as === "ACCEPTED") await startJoining(tx, id, today);
    await log(tx, candidateId, as === "ACCEPTED" ? "accept" : "decline", id, { version: number });
  }, { timeout: 20_000 });
}

export type Signature = { typedName: string; password: string; drawn?: Uint8Array };
/**
 * A letter signed by this person: their own password, their name, and the exact file they were shown (DESIGN section 4).
 * `same` goes in the write that stores it: the password must still be the one they typed.
 */
export async function signLetter(userId: string, letter: { id: string; data: Uint8Array | null; sha256: string }, x: Signature, as: { name: string; company: string; letter: string; file: string }) {
  if (!letter.data) throw new Refused(RELOAD);
  if (!sameName(x.typedName, as.name)) throw new Refused(`Type your name as it is on the letter: ${as.name}.`);
  const user = await samePerson(userId, x.password, "sign");

  const bytes = openBytes(letter.data, filePurpose(letter.id));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== letter.sha256) throw new Error("The stored letter does not match its fingerprint");
  const [at, typedName] = [new Date(), x.typedName.trim().slice(0, 120)];
  const signed = await inPdfWorker({
    do: "sign", bytes: new Uint8Array(bytes),
    sign: { name: typedName, at: `${at.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" })} UTC`, letter: as.letter, sha256, company: as.company, drawn: x.drawn },
  }).catch(refusePdf);
  const same = async (tx: Tx) => {
    if (!(await tx.user.count({ where: { id: userId, passwordHash: user.passwordHash, mustChangePassword: false } }))) throw new Refused("Your password was just changed. Sign in again, then sign the letter.");
  };
  return { copy: checked(signed!, "pdf", as.file), typedName, sha256, passwordSetAt: user.passwordChangedAt, same };
}

/** Signs and accepts the version they were shown. */
export async function accept(candidateId: string, id: string, number: number, x: Signature, today: Day): Promise<void> {
  const o = isId(id) && Number.isInteger(number)
    ? await prisma.offer.findFirst({
        where: { id, candidateId },
        select: { state: true, live: true, answerBy: true, versions: { where: { number, approvedAt: { not: null } }, select: { name: true, answer: true, entity: { select: { name: true } }, letter: true } } },
      })
    : null;
  const v = o?.versions[0];
  if (o?.state === "ACCEPTED" && o.live === number && v?.answer === "ACCEPTED") return;
  const why = o ? closed(o, !!v, number, today) : RELOAD;
  if (why) throw new Refused(why);
  if (!v?.letter?.data) throw new Refused(RELOAD);
  const s = await signLetter(candidateId, v.letter, x, { name: v.name, company: v.entity.name, letter: `Version ${number}`, file: `Signed offer letter ${v.name}` });
  await answer(candidateId, id, number, today, "ACCEPTED", async (tx) => {
    await s.same(tx);
    return { typedName: s.typedName, letterSha: s.sha256, passwordSetAt: s.passwordSetAt, signedId: await putFile(tx, id, "SIGNED", s.copy, candidateId) };
  });
}

export async function decline(candidateId: string, id: string, number: number, x: { reason: string; note: string }, today: Day): Promise<void> {
  if (!Object.hasOwn(DECLINE_REASONS, x.reason)) throw new Refused("Choose a reason.");
  if (x.note.length > 1000) throw new Refused("Use up to 1,000 characters for the note.");
  if (!isId(id) || !Number.isInteger(number)) throw new Refused(RELOAD);
  await answer(candidateId, id, number, today, "DECLINED", async () => ({ declineReason: x.reason, answerNote: x.note.trim() || null }));
}

/* ------------------------------ People hired outside a drive ------------------------------ */

/** The candidate with this email or login ID, or a new one for an email nobody has. HR gives them a password when the offer is out. */
export async function hireOutside(actor: Actor, x: { name: string; who: string; phone: string }): Promise<{ id: string; existing: boolean }> {
  const [name, who, phone] = [x.name.trim().replace(/\s+/g, " "), x.who.trim(), x.phone.trim()];
  if (!who || who.length > 200) throw new Refused("Enter their email or login ID.");
  const by = parseIdentifier(who);
  const had = await prisma.user.findFirst({ where: "email" in by ? { email: sameText(by.email) } : { loginId: by.loginId }, select: { id: true, role: true } });
  if (had && had.role !== "CANDIDATE") throw new Refused(`That account belongs to ${KIND_OF[had.role]}. Use the person's own email.`);
  if (had) return { id: had.id, existing: true };
  if (!("email" in by)) throw new Refused("No candidate has that login ID. Enter their email to add them.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(by.email)) throw new Refused("Enter a real email address.");
  if (!name || name.length > 120) throw new Refused("Enter the person's name, up to 120 characters.");
  if (phone.length > 40) throw new Refused("Use up to 40 characters for the phone number.");
  const passwordHash = await bcrypt.hash(generatePassword(), 10); // nobody knows it: they get a password of their own later
  try {
    const u = await prisma.user.create({ data: { role: "CANDIDATE", name, email: by.email, passwordHash, mustChangePassword: true, ...(phone && { profile: { create: { phone } } }) }, select: { id: true } });
    await prisma.auditLog.create({ data: { actorId: actor.id, action: "create", entity: "user", entityId: u.id, meta: { for: "offer" } } });
    return { id: u.id, existing: false };
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused("That email was just taken by another account. Try again.");
    throw e;
  }
}

/* ------------------------------ Clean-up ------------------------------ */

/** Run hourly for each company; safe to run twice (BR-8, DESIGN section 7). Someone who accepted or joined is never touched. */
export async function purgeOffers(today: Day): Promise<void> {
  const ago = addDays(today, -30);
  // Unanswered for 30 days after its last day: it ended the day after that.
  await prisma.$executeRaw`UPDATE "Offer" SET "state" = 'EXPIRED', "endedAt" = "answerBy" + 1, "revision" = "revision" + 1 WHERE "state" = 'SENT' AND "answerBy" + 1 <= ${ago}::date`;
  const ended = Prisma.sql`o."state" IN ('DECLINED', 'EXPIRED', 'WITHDRAWN', 'NO_SHOW')`;
  await prisma.$transaction([
    // Someone may have accepted, sent their documents and then withdrawn or not come: all they gave goes.
    prisma.$executeRaw`DELETE FROM "Joining" j USING "Offer" o WHERE o."id" = j."offerId" AND ${ended} AND o."endedAt" < ${ago}::date + 1`,
    prisma.$executeRaw`DELETE FROM "OfferFile" f USING "Offer" o WHERE o."id" = f."offerId" AND f."kind" = 'DOCUMENT' AND ${ended} AND o."endedAt" < ${ago}::date + 1`,
    prisma.$executeRaw`UPDATE "OfferFile" f SET "data" = NULL FROM "Offer" o WHERE o."id" = f."offerId" AND f."data" IS NOT NULL AND ${ended} AND o."endedAt" < ${ago}::date + 1`,
    prisma.$executeRaw`UPDATE "OfferVersion" v SET "letterInput" = NULL FROM "Offer" o WHERE o."id" = v."offerId" AND v."letterInput" IS NOT NULL AND ${ended} AND o."endedAt" < ${ago}::date + 1`,
    prisma.$executeRaw`DELETE FROM "OfferPay" p USING "OfferVersion" v, "Offer" o WHERE v."id" = p."versionId" AND o."id" = v."offerId" AND ${ended} AND o."endedAt" < ${ago}::date + 1`,
    prisma.$executeRaw`DELETE FROM "Offer" o WHERE ${ended} AND o."endedAt" < ${today}::date - interval '12 months' + interval '1 day'`,
  ]);
  // While a release goes live, the one before it can still take an acceptance, and it knows nothing of joining.
  for (const { id } of await prisma.offer.findMany({ where: { state: "ACCEPTED", joining: null }, select: { id: true } })) await prisma.$transaction((tx) => startJoining(tx, id, today));
}
