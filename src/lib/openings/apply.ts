/** The public door: the jobs anyone may see, applying, and where you stand (openings, DESIGN section 4). Nobody here is signed in. */
import { createHash, randomUUID } from "node:crypto";
import type { Application, Prisma } from "@prisma/client";
import { isId } from "../access";
import { addedWords, candidateWords } from "../agent/setup";
import { factsFrom, NO_FACTS } from "../candidates/facts";
import { checkForm, formOf, KIND_LABEL, webAddress, WORK_MODES, type Errors, type Form, type Kind, type Sent } from "../candidates/form";
import { NO_TOLD, settingsOf, toldIn, type toldOf } from "../candidates/told";
import { clientIp } from "../client-ip";
import { companyOfSlug, type PublicCompany } from "../company";
import { prisma, runAs } from "../db";
import { dropPapers } from "../field/paper-list";
import { MAX_FILE_BYTES, readForm } from "../offers/files";
import { PdfError } from "../offers/pdf";
import { inPdfWorker } from "../offers/pdf-run";
import { companyToday } from "../people/access";
import { Refused, type Actor, type Tx } from "../people/changes";
import { toDay, todayIn, TYPE_LABEL, type Day, type EmploymentType } from "../people/fields";
import { email, need, refuse, text } from "../people/form";
import { dropDrafts } from "../plan/drafts";
import { rateLimit } from "../ratelimit";
import { safeFileName, sniffResume, withExtension, type ResumeKind } from "../resume";
import { sealBytes } from "../secrets";
import { fingerprint, stagesOf } from "./applicants";
import { COUNTS, databaseFull, holdOpening, OF_MANDATE, placesFilled, refuseFilled, refuseMandate, takesApplications } from "./openings";
import { creditFor, referrerOf } from "./referrals";
import { OWN_SITE, REFERRED, SOURCES, type Stage } from "./state";

const HOUR = 60 * 60_000;
export const APPLY_LIMIT = { address: 20, company: 300 }; // an hour

/* The jobs */

export type PublicJob = {
  id: string; title: string; location: string | null; department: string | null; type: string | null; description: string; lastDay: Day | null;
  takes: string | null; yearsFrom: number | null; yearsTo: number | null; workMode: string | null; skills: string[]; education: string | null; pay: string | null; left: number; since: Date | null; // places left; when it first opened
};
const JOB = {
  id: true, description: true, employmentType: true, lastDay: true, state: true, places: true, takes: true, yearsFrom: true, yearsTo: true, workMode: true, skills: true, education: true, payShown: true, openedAt: true,
  mandate: OF_MANDATE, drive: { select: { title: true, _count: COUNTS } }, location: { select: { name: true } }, department: { select: { name: true } },
} as const;
const shown = (o: Prisma.OpeningGetPayload<{ select: typeof JOB }>): PublicJob => ({
  id: o.id, title: o.drive.title, location: o.location?.name ?? null, department: o.department?.name ?? null, type: o.employmentType && TYPE_LABEL[o.employmentType as EmploymentType],
  description: o.description, lastDay: o.lastDay && toDay(o.lastDay),
  takes: o.takes && KIND_LABEL[o.takes as Kind], yearsFrom: o.yearsFrom, yearsTo: o.yearsTo, workMode: o.workMode && WORK_MODES[o.workMode as keyof typeof WORK_MODES], skills: o.skills, education: o.education, pay: o.payShown,
  left: Math.max(0, o.places - placesFilled(o)), since: o.openedAt,
});

/** The jobs open today, newest first. Null: no such company. */
export async function openJobs(slug: string): Promise<{ company: PublicCompany; jobs: PublicJob[] } | null> {
  const company = await companyOfSlug(slug);
  if (!company) return null;
  return runAs(company.id, async () => ({ company, jobs: await jobsToday() }));
}
/** The same for the company at hand, also for its employees to refer someone to. */
export async function jobsToday(): Promise<PublicJob[]> {
  const today = await companyToday();
  const rows = await prisma.opening.findMany({ where: { state: "OPEN" }, select: JOB, orderBy: [{ openedAt: "desc" }, { id: "asc" }] });
  return rows.filter((o) => takesApplications(o, today)).map(shown);
}

/** One job, open or closed. A draft or a paused one is not there. `ref`: the code of an employee's link, to name them. */
export async function jobFor(slug: string, id: string, ref?: string): Promise<{ company: PublicCompany; job: PublicJob; open: boolean; referrer: string | null; consent: string; form: Form; today: Day } | null> {
  const company = isId(id) ? await companyOfSlug(slug) : null;
  if (!company) return null;
  return runAs(company.id, async () => {
    const o = await prisma.opening.findFirst({ where: { id, state: { in: ["OPEN", "CLOSED"] }, mandate: null }, select: JOB });
    if (!o) return null;
    const today = await companyToday();
    return { company, job: shown(o), open: takesApplications(o, today), referrer: (await referrerOf(id, ref, today))?.name ?? null, consent: consentFor(company.name, (await addedWords()) !== null), form: formOf(await settingsOf(id), o), today };
  });
}

/* Applying */

/** What the person agrees to, kept with their application word for word. `write`: reminders on WhatsApp too, once the lawyer agreed to that (agent/setup). */
export const consentFor = (company: string, write = false) =>
  `I agree that ${company} may keep and use what I send here, including my resume, to consider me for this job. If I don't join, it is deleted within 12 months of the job closing. I can withdraw at any time from my status page.${write ? ` ${candidateWords(company)}` : ""}`;
/** As their form showed it. One opened before the words were added is kept without them. */
export const consentGiven = async (company: string, ticked: string) => consentFor(company, ticked === "write" && (await addedWords()) !== null);

export type Resume = { bytes: Uint8Array; type: ResumeKind; name: string; size: number; sha256: string };

/** A resume, its type taken from what it holds. A PDF is opened where letters are, apart from the rest of the app. */
export async function readResume(file: FormDataEntryValue | null, timeoutMs?: number): Promise<Resume> {
  if (!file || typeof file === "string") return refuse("Add your resume, as a PDF or Word file.");
  if (file.size > MAX_FILE_BYTES) return refuse("The file is too large. The limit is 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if ([0xd0, 0xcf, 0x11, 0xe0].every((x, i) => bytes[i] === x)) return refuse("This is an old kind of Word file. Save it as PDF or Word (.docx), then add it again.");
  const type = await sniffResume(bytes);
  if (!type) return refuse("Add your resume as a PDF or Word (.docx) file.");
  if (type === "pdf") {
    try { await inPdfWorker({ do: "check", bytes }, timeoutMs); } catch (e) { return e instanceof PdfError ? refuse(e.message) : Promise.reject(e); }
  }
  return { bytes, type, name: withExtension(safeFileName(file.name), type), size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

export const sealResume = ({ bytes, ...r }: Resume, applicationId: string) => ({ ...r, data: new Uint8Array(sealBytes(bytes, `application-file:${applicationId}`)) });

const line = (s: string) => s.replace(/\s+/g, " ");
/** A name, a phone and a link, as typed into a form by them or by HR. */
export const nameFrom = (f: FormData, ask: string) => line(need(f, "name", 120, ask));
export function phoneFrom(f: FormData): string | null {
  const s = line(text(f, "phone", 40));
  const digits = s.replace(/\D/g, "").length;
  return !s ? null : /^\+?[\d\s().-]+$/.test(s) && digits >= 7 && digits <= 15 ? s : refuse("Enter a phone number, such as +91 98765 43210.");
}
function linkFrom(f: FormData): string | null {
  const s = text(f, "link", 300);
  return s ? webAddress(s) ?? refuse("Enter the link as a web address, such as linkedin.com/in/yourname.") : null;
}

/** `fields`: what to mend, by field, and the form as it is now, which may have changed since they opened it. */
export type Answer = { link: string } | { error: string; status: number; fields?: Errors; form?: Form };
const no = (error: string, status: number): Answer => ({ error, status });
const RELOAD = "Reload the page, then send it again.";
const SHUT = "This job isn't taking applications.";
const BUSY = "Many people are applying right now. Wait a minute, then send it again.";
/** It is taken no more. */
export class Closed extends Refused {}
class Mend extends Refused { constructor(readonly fields: Errors, readonly form: Form) { super("Some of this needs another look."); } }
/** Files are checked one at a time, HR's offer letters in the same line, so only a few from outside may stand in it. */
const CHECKS_AT_ONCE = 5;
let checking = 0;

/** The way in for anyone: to apply, or to leave a profile (candidates/site.ts). The cheapest check comes first, and nothing about an email we may know is looked up or said (BR-2). */
export async function door(slug: string, req: Request, x: { name: string; limit: { address: number; company: number }; full?: number; notThere: string; there: () => Promise<boolean>; take: (company: PublicCompany, f: FormData) => Promise<string> }): Promise<Answer> {
  const busy = no("Too many applications from here. Try again in an hour.", 429), notThere = no(x.notThere, 404);
  if (!(await rateLimit(`${x.name}:${clientIp(req.headers) || "unknown"}`, x.limit.address, HOUR))) return busy;
  const company = await companyOfSlug(slug);
  if (!company) return notThere;
  if (!(await rateLimit(`${x.name}-company:${company.id}`, x.limit.company, HOUR))) return busy;
  return runAs(company.id, async () => {
    if (!(await x.there())) return notThere;
    if (await databaseFull(x.full)) return no("This can't be saved right now. Try again later.", 503);
    const f = await readForm(req);
    if (!(f instanceof FormData)) return no(f.error, f.status);
    if ([...f].length > 20 || text(f, "trap", 10_000)) return no(RELOAD, 400); // the form has ten; thousands would hold up the server below. Nobody sees the trap
    // The database can't hold this character, and nobody types it.
    for (const [k, v] of [...f]) if (typeof v === "string" && v.includes("\0")) f.set(k, v.replaceAll("\0", ""));
    try {
      return { link: `/c/${company.slug}/application/${await x.take(company, f)}` };
    } catch (e) {
      if (e instanceof Mend) return { error: e.message, status: 400, fields: e.fields, form: e.form };
      if (e instanceof Refused) return no(e.message, e instanceof Closed ? 409 : e.message === BUSY ? 503 : 400);
      throw e;
    }
  });
}

/** The 32 random bytes the browser made for this form. */
export const formKeyIn = (f: FormData) => { const key = text(f, "key", 100); return /^[\w-]{43}$/.test(key) ? key : refuse(RELOAD); };

const MOST_TYPED = 150_000; // everything a form can hold, filled to its limits, is half of this
/** What somebody sent about themselves, checked against the form as it is now. `older`: also from a page opened before release 35, which has no `form` and shows one line. */
export async function sentBy(f: FormData, form: Form, today: Day, { older }: { older: boolean }): Promise<{ typed: { name: string; email: string; phone: string; link: string | null; note: string | null }; told: Sent | null; resume: Resume }> {
  const name = () => nameFrom(f, "Enter your name."), mail = () => email(f, "email") ?? refuse("Enter your email address."), phone = () => phoneFrom(f) ?? refuse("Enter your phone number.");
  const agreed = () => text(f, "consent", 10) || refuse("Tick the box to agree, then send it.");
  const resume = () => {
    if (checking >= CHECKS_AT_ONCE) return refuse(BUSY);
    checking++;
    return readResume(f.get("file"), 8_000).finally(() => checking--);
  };
  if (older && !f.has("form")) {
    agreed();
    return { typed: { name: name(), email: mail(), phone: phone(), link: linkFrom(f), note: text(f, "note", 2000) || null }, told: null, resume: await resume() };
  }
  const raw = f.get("form"), fields: Errors = {};
  if (typeof raw !== "string" || raw.length > MOST_TYPED) return refuse(RELOAD);
  let said: unknown;
  try { said = JSON.parse(raw); } catch { return refuse(RELOAD); }
  const mend = (at: string) => (e: unknown) => { if (!(e instanceof Refused) || e.message === BUSY) throw e; fields[at] = e.message; return ""; };
  const each = (at: string, go: () => string) => { try { return go(); } catch (e) { return mend(at)(e); } };
  const typed = { name: each("name", name), email: each("email", mail), phone: each("phone", phone), link: null };
  each("consent", agreed);
  const file = f.get("file"), checked = checkForm(form, said, today);
  if (!(file instanceof File) || !file.size) fields.file = "Add your resume, as a PDF or Word file.";
  if ("errors" in checked) throw new Mend({ ...fields, ...checked.errors }, form);
  if (Object.keys(fields).length) throw new Mend(fields, form);
  const read = await resume().catch((e) => { mend("file")(e); throw new Mend(fields, form); }); // last, as it takes the longest
  return { typed: { ...typed, note: checked.data.note }, told: checked.data, resume: read };
}

/** Someone applies for a job. */
export const apply = (slug: string, openingId: string, req: Request): Promise<Answer> => door(slug, req, {
  name: "apply", limit: APPLY_LIMIT, notThere: "This job was not found.",
  there: async () => isId(openingId) && !!(await prisma.opening.count({ where: { id: openingId, state: { not: "DRAFT" } } })),
  take: (company, f) => take(company, openingId, f),
});

async function take(company: PublicCompany, openingId: string, f: FormData): Promise<string> {
  const key = formKeyIn(f);
  // Both come from the 32 random bytes the browser made for this form, and only their fingerprints are kept. So the same form sent twice gets the same link.
  const code = createHash("sha256").update(`status:${openingId}:${key}`).digest("base64url");
  const formKey = fingerprint(key);
  const sent = (tx: Pick<Tx, "application"> = prisma) => tx.application.count({ where: { openingId, formKey } });
  if (await sent()) return code;

  const today = await companyToday(), job = await prisma.opening.findUniqueOrThrow({ where: { id: openingId }, select: { id: true, takes: true, state: true, lastDay: true, places: true, mandate: OF_MANDATE, drive: { select: { _count: COUNTS } } } });
  if (!takesApplications(job, today)) throw new Closed(SHUT);
  const { typed, told, resume } = await sentBy(f, formOf(await settingsOf(openingId), job), today, { older: true }), id = randomUUID();
  // An employee's own link, or one of someone who has left, counts for nothing, and nobody is told (BR-2).
  const referredBy = await referrerOf(openingId, f.get("ref"), today, typed.email);
  const data = {
    id, openingId, formKey, statusHash: fingerprint(code), ...typed, ...toldIn(told, id), referredById: referredBy?.id ?? null,
    source: referredBy ? REFERRED : Object.entries(SOURCES).find(([k]) => k === f.get("from"))?.[1] ?? OWN_SITE, consentText: await consentGiven(company.name, text(f, "consent", 10)), consentAt: new Date(),
  };
  const file = sealResume(resume, id);

  return prisma.$transaction(async (tx) => {
    const o = await holdOpening(tx, openingId); // from here it can't close, and a second press waits
    if (await sent(tx)) return code;
    if (!takesApplications(o, await companyToday())) throw new Closed(SHUT);
    await tx.application.create({ data: { ...data, file: { create: file } }, select: { id: true } });
    await tx.opening.update({ where: { id: openingId }, data: { activeAt: new Date() }, select: { id: true } });
    await tx.auditLog.create({ data: { action: "application.create", entity: "application", entityId: id, meta: { openingId } } });
    return code;
  });
}

export const BY_HAND = "Someone in HR added this application, and confirmed that the person agreed to it and to being considered for this job.";
/** HR adds someone who came another way (FR-A9). The person agreed to HR, not here, so that is what is recorded. Also while the job is paused. */
export async function addByHand(actor: Actor, openingId: string, f: FormData): Promise<string> {
  const id = randomUUID(), formKey = text(f, "key", 100) || null;
  const data = { ...detailsFrom(f), formKey, consentAt: new Date(), consentText: BY_HAND };
  refuseUnagreed(f);
  const resume = await resumeIn(f);
  return prisma.$transaction(async (tx) => {
    const o = await holdOpening(tx, openingId);
    const sent = formKey && (await tx.application.findUnique({ where: { openingId_formKey: { openingId, formKey } }, select: { id: true } }));
    if (sent) return sent.id;
    await bringIn(tx, actor, o, { ...data, id }, resume, { byHand: true });
    return id;
  });
}

/** What HR types, or uploads, about somebody: for a job, or for none yet. */
export function detailsFrom(f: FormData) {
  const d = {
    name: nameFrom(f, "Enter their name."), email: email(f, "email"), phone: phoneFrom(f), link: linkFrom(f), note: text(f, "note", 2000) || null,
    source: line(need(f, "source", 60, "Say how they came to you, such as “A friend”.")), ...factsFrom(f),
  };
  return d.email || d.phone ? d : refuse("Enter an email or a phone number.");
}
export const refuseUnagreed = (f: FormData) => { if (!text(f, "agreed", 10)) refuse("Tick the box to confirm that they agreed."); };
export const resumeIn = async (f: FormData): Promise<Resume | null> => {
  const sent = f.get("file");
  return sent instanceof File && sent.size ? readResume(sent) : null;
};

type Brought = ReturnType<typeof detailsFrom> & Partial<ReturnType<typeof toldOf>> & { id: string; formKey?: string | null; statusHash?: string | null; consentAt: Date; consentText: string };
type Held = Awaited<ReturnType<typeof holdOpening>>;
/** HR adds people to an open job, or a paused one. */
export function refuseShut(o: Held) {
  if (o.state !== "OPEN" && o.state !== "PAUSED") throw new Refused(o.state === "CLOSED" ? "This job is closed. Open it again first." : "Open this job first.");
  refuseMandate(o);
  refuseFilled(o);
}
/** HR puts somebody into an opening that is held. */
export async function bringIn(tx: Tx, actor: Actor, o: Held, data: Brought, resume: Resume | null, meta: { byHand: true } | { waited: string }) {
  refuseShut(o);
  await tx.application.create({ data: { ...data, openingId: o.id, addedById: actor.id, ...(resume && { file: { create: sealResume(resume, data.id) } }) }, select: { id: true } });
  await tx.opening.update({ where: { id: o.id }, data: { activeAt: new Date() }, select: { id: true } });
  await tx.auditLog.create({ data: { actorId: actor.id, action: "application.create", entity: "application", entityId: data.id, meta: { openingId: o.id, ...meta } } });
}

/* Where you stand */

const mine = (code: string, tx: Pick<Tx, "application"> = prisma) => tx.application.findUnique({ where: { statusHash: fingerprint(code) } });
/** Anyone can type someone else's email. So the link of an application HR marked as the same person's never says, or ends, what became of the other one. */
const stageFor = async (a: { id: string; sameAsId: string | null }, tx?: Tx): Promise<Stage> => (a.sameAsId ? "RECEIVED" : (await stagesOf([a.id], tx)).get(a.id)!);
const mayWithdraw = (s: Stage) => s === "RECEIVED" || s === "IN_PROGRESS";

/** For whoever holds the link: the job, the day and the stage. Never who it is about. */
export async function statusOf(slug: string, code: string): Promise<{ job: string; appliedOn: Day; stage: Stage; canWithdraw: boolean } | null> {
  const company = await companyOfSlug(slug);
  if (!company) return null;
  return runAs(company.id, async () => {
    const a = await mine(code);
    if (!a) return null;
    const [stage, o, c] = await Promise.all([
      stageFor(a),
      prisma.opening.findUniqueOrThrow({ where: { id: a.openingId }, select: { drive: { select: { title: true } } } }),
      prisma.company.findUniqueOrThrow({ where: { id: company.id }, select: { timeZone: true } }),
    ]);
    return { job: o.drive.title, appliedOn: todayIn(c.timeZone, a.createdAt), stage, canWithdraw: mayWithdraw(stage) };
  });
}

/**
 * Before the rounds everything goes at once. In them, the resume and contact details go, and that they withdrew stays with the opening:
 * the email stays too, since HR must be able to tell whose results those are.
 */
export async function withdraw(slug: string, code: string): Promise<boolean> {
  const company = await companyOfSlug(slug);
  if (!company) return false;
  return runAs(company.id, async () => {
    const found = await mine(code);
    if (!found) return false;
    return prisma.$transaction(async (tx) => {
      await holdOpening(tx, found.openingId); // moving in, turning down and closing hold it too
      const a = await mine(code, tx);
      return !!a && leave(tx, a);
    });
  });
}

/** The withdrawing itself, with the opening held. False: too late for it. `turnedDown`: also for someone HR turned down, who would otherwise stay until their day. */
export async function leave(tx: Tx, a: Application, turnedDown = false): Promise<boolean> {
  if (!mayWithdraw(await stageFor(a, tx)) && !(turnedDown && a.stoppedAt && !a.withdrawnAt)) return false;
  const { id, movedAt } = a;
  if (movedAt) {
    if (a.userId) await dropDrafts(tx, null, (await tx.opening.findUniqueOrThrow({ where: { id: a.openingId }, select: { driveId: true } })).driveId, [a.userId]);
    if (a.userId && a.accountMade) await tx.candidateProfile.updateMany({ where: { userId: a.userId }, data: { phone: null } }); // copied there from here
    await tx.applicationFile.deleteMany({ where: { applicationId: id } });
    await dropPapers(tx, id);
    if (a.userId) await tx.interviewProof.deleteMany({ where: { booking: { studentId: a.userId, round: { drive: { opening: { id: a.openingId } } } } } });
    // Their other applications go below, and a referral may be on one of those.
    await tx.application.update({ where: { id }, data: { withdrawnAt: new Date(), phone: null, link: null, note: null, ...NO_FACTS, ...NO_TOLD, referredById: (await creditFor(id, tx))?.id ?? null }, select: { id: true } });
  }
  await tx.application.deleteMany({ where: movedAt ? { sameAsId: id } : { OR: [{ id }, { sameAsId: id }] } });
  await tx.auditLog.create({ data: { action: "application.withdraw", entity: "application", entityId: id, meta: { openingId: a.openingId, inRounds: !!movedAt } } });
  return true;
}
