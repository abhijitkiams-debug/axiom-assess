/**
 * The people in a mandate (field-hiring FR-A5 to FR-A8). A person is an application of the mandate's opening, so rounds, offers and joining are what they
 * always were. Everything here takes the reader first: a recruiter's reach is asked again inside the write.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { isHiringAdmin, isId } from "../access";
import { may, tick } from "../modules";
import { prisma } from "../db";
import { sameText } from "../groups";
import { behindOffer } from "../offers/access";
import { decideInOpening, entry, matchAccounts, moveOne, turnDown, type Moved } from "../openings/deciding";
import { allFilled, holdOpening } from "../openings/openings";
import type { Reason } from "../openings/state";
import { companyZone, inScope, PAGE, viewerFor } from "../people/access";
import { peopleWrite, Refused, type Actor, type Tx } from "../people/changes";
import { isDay, toDay, type Day } from "../people/fields";
import { secrets } from "../people/signins";
import { rateLimit } from "../ratelimit";
import { open, seal } from "../secrets";
import { DRA, EDUCATION, EXPERIENCE, listed, missing, ORG_TYPE, type DetailKey, type Details } from "./details";
import { noAadhaar } from "./identity";
import { required } from "./lists";
import { codeOf, over } from "./mandates";
import { owes, paperSetup } from "./paper-list";
import { reachOf, within, type Reader } from "./reach";
import { detailsOf, excepted } from "./rules";
import { latePeople, staged, STAGES, type Stage } from "./stage";

export type PersonInput = {
  /** Made once for each new form, so pressing Save twice is one person. */
  key: string; agreed: boolean; name: string; phone: string; email: string; stateId: string | null; city: string; birthDate: Day | null; education: string | null; dra: string | null; draNumber: string;
  monthsAll: number | null; monthsCollections: number | null; lastOrg: string; lastOrgType: string | null; experience: string | null;
  /** In whole rupees a month. Null leaves the one that is there. */
  salary: string | null; agencyId: string | null;
  /** HR: this phone may belong to more than one person. */
  phoneOk?: boolean;
  /** HR: the account of this email is theirs. */
  accountId?: string;
};
/** `waits`: nothing is missing, and still they couldn't enter. `account`, for HR: whose account the email opens, to confirm. */
export type Saved = { id: string; movedIn: Moved | null; missing: DetailKey[]; waits: string | null; account: { id: string; who: string } | null };

const HOUR = 60 * 60_000, NOT_FOUND = "Person not found. Reload the page.", sealedFor = (id: string) => `field-salary:${id}`;
const lastTen = (phone: string | null) => (phone ?? "").replace(/\D/g, "").slice(-10);
/** The expression the index on phones is built with. */
const phoneSql = (t: Prisma.Sql) => Prisma.sql`NULLIF(right(regexp_replace(${t}."phone", '[^0-9]', '', 'g'), 10), '')`;

/** The mandate, if it is the reader's, with its opening held until the write is saved. */
async function theirs(tx: Tx, u: Reader, mandateId: string) {
  const reach = isId(mandateId) ? await reachOf(u) : null;
  const find = async () => (reach ? (await tx.$queryRaw<{ openingId: string; assigneeId: string | null }[]>`SELECT m."openingId", m."assigneeId" FROM "Mandate" m WHERE m."id" = ${mandateId} AND ${within(reach)}`)[0] : undefined);
  const first = await find();
  if (!first) throw new Refused("Mandate not found. Reload the page.");
  const opening = await holdOpening(tx, first.openingId);
  const now = await find(); // it may have been given to someone else while this waited
  if (!now) throw new Refused("Mandate not found. Reload the page.");
  if (opening.state === "CLOSED") throw new Refused(over(allFilled(opening)));
  return { ...now, opening, held: opening.state === "PAUSED", full: allFilled(opening) };
}
const FULL = "Every place in this mandate is filled.";
const HELD = "This mandate is on hold.";

const choice = (v: string | null, of: object, what: string) => (v === null || v === "" ? null : typeof v === "string" && Object.hasOwn(of, v) ? v : refuse(`Choose ${what} from the list.`));
const refuse = (why: string): never => { throw new Refused(why); };
function words(v: unknown, most: number, what: string): string {
  const s = typeof v !== "string" ? "" : v.trim().replace(/\s+/g, " ");
  if (s.length > most) refuse(`${what} is too long. Use at most ${most} characters.`);
  noAadhaar(s);
  return s;
}
const months = (v: number | null) => (v === null || (Number.isInteger(v) && v >= 0 && v <= 720) ? v : refuse("Enter the years of experience as a number from 0 to 60."));
const ageOn = (birth: Day, today: Day) => Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - (today.slice(5) < birth.slice(5) ? 1 : 0);

function checked(x: PersonInput, today: Day) {
  const name = words(x.name, 120, "The name") || refuse("Enter their name."), phone = words(x.phone, 40, "The phone number") || null, email = words(x.email, 200, "The email") || null;
  if (phone && !(/^\+?[\d\s().-]+$/.test(phone) && phone.replace(/\D/g, "").length >= 10 && phone.replace(/\D/g, "").length <= 15)) refuse("Enter a phone number, such as +91 98765 43210.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) refuse("Enter a valid email address.");
  if (!phone && !email) refuse("Enter a phone number or an email.");
  if (x.birthDate !== null && !isDay(x.birthDate)) refuse("Enter the date of birth as a real date.");
  if (x.birthDate && (ageOn(x.birthDate, today) < 18 || ageOn(x.birthDate, today) > 80)) refuse("Check the date of birth: they need to be 18 or older.");
  const [all, collections] = [months(x.monthsAll), months(x.monthsCollections)];
  if (all !== null && collections !== null && collections > all) refuse("The years in collections can't be more than the years of experience.");
  if (x.salary !== null && !/^\d{1,8}$/.test(x.salary)) refuse("Enter the last salary in whole rupees a month, such as 18500.");
  const dra = choice(x.dra, DRA, "the DRA status");
  return {
    who: { name, phone, email },
    detail: {
      stateId: x.stateId || null, city: words(x.city, 80, "The city") || null, birthDate: x.birthDate && new Date(x.birthDate), education: choice(x.education, EDUCATION, "the education"), dra, draNumber: dra === "CERTIFIED" ? words(x.draNumber, 40, "The DRA number") || null : null,
      monthsAll: all, monthsCollections: collections, lastOrg: words(x.lastOrg, 120, "The last organisation") || null, lastOrgType: choice(x.lastOrgType, ORG_TYPE, "the kind of organisation"), experience: choice(x.experience, EXPERIENCE, "the main experience"), agencyId: x.agencyId || null,
    },
  };
}

/** Who has this phone already, in any mandate or on an employee's record. `mine`: the reader may know who. */
async function knownPhone(tx: Tx, u: Reader, phone: string, exceptId: string | null): Promise<{ who: string; mine: boolean }[]> {
  const people = await tx.$queryRaw<{ name: string; number: number; mine: boolean }[]>`
    SELECT a."name", m."number", ${isHiringAdmin(u) ? Prisma.sql`true` : Prisma.sql`m."assigneeId" IS NOT DISTINCT FROM ${u.id}`} AS mine FROM "Application" a JOIN "Mandate" m ON m."openingId" = a."openingId"
    WHERE ${phoneSql(Prisma.sql`a`)} = ${lastTen(phone)} AND a."id" IS DISTINCT FROM ${exceptId} ORDER BY a."createdAt" DESC LIMIT 5`;
  const staff = await tx.$queryRaw<{ name: string; number: string }[]>`SELECT e."name", e."number" FROM "EmployeePrivate" p JOIN "Employee" e ON e."id" = p."employeeId" WHERE ${phoneSql(Prisma.sql`p`)} = ${lastTen(phone)} LIMIT 5`;
  return [...people.map((p) => ({ who: `${p.name}, in ${codeOf(p.number)}`, mine: p.mine })), ...staff.map((e) => ({ who: `${e.name}, employee ${e.number}`, mine: isHiringAdmin(u) }))];
}

/**
 * Saved as far as it is filled in. The save that brings the last required detail moves them into round 1 (FR-A6). `known`: nothing was saved, because the
 * phone is somebody's already, and HR has to say that it is a family's.
 */
export async function savePerson(u: Reader, mandateId: string, id: string | null, x: PersonInput, today: Day): Promise<Saved | { known: string[] }> {
  const hr = isHiringAdmin(u), actor: Actor = { id: u.id, today }, { who, detail } = checked(x, today);
  if (id === null && !/^[\w-]{16,64}$/.test(x.key)) refuse("Reload the page, then save again.");
  if (id === null && x.agreed !== true) refuse("Tick the box to confirm that they agreed.");
  const before = isId(id) ? await prisma.application.findUnique({ where: { id }, select: { phone: true, email: true } }) : null;
  // Counted before anything is looked up, so the answer can't be used to try out numbers or emails.
  const asks = (who.phone && lastTen(who.phone) !== lastTen(before?.phone ?? null)) || (who.email && who.email.toLowerCase() !== before?.email?.toLowerCase());
  if (!hr && asks && !(await rateLimit(`field-phone:${u.id}`, 60, HOUR))) refuse("Too many new phone numbers and emails in an hour. Try again later, or ask HR.");
  const [key] = await secrets(1); // slow, so before the lock

  return peopleWrite(async (tx) => {
    const m = await theirs(tx, u, mandateId);
    if (id === null) {
      const sent = await tx.application.findFirst({ where: { openingId: m.openingId, formKey: x.key }, select: { id: true } });
      if (sent) return { id: sent.id, movedIn: null, missing: [], waits: null, account: null };
      if (m.held) refuse(`${HELD} Nobody can be added until HR opens it again.`);
      if (m.full) refuse(`${FULL} HR can ask for more people in it, or open a place again when someone backs out.`);
    }
    const was = id === null ? null : (isId(id) && (await tx.application.findFirst({ where: { id, openingId: m.openingId, sameAsId: null }, include: { detail: true } }))) || refuse(NOT_FOUND);
    if (was?.withdrawnAt) refuse("They withdrew, so nothing can be changed.");
    if (was?.stoppedAt) refuse("They were turned down, so nothing can be changed.");
    if (detail.stateId && detail.stateId !== was?.detail?.stateId && !(isId(detail.stateId) && (await tx.fieldItem.count({ where: { id: detail.stateId, kind: "STATE", retiredOn: null } })))) refuse("Choose a state from the list.");
    if (detail.agencyId && detail.agencyId !== was?.detail?.agencyId && !(isId(detail.agencyId) && (await tx.fieldItem.count({ where: { id: detail.agencyId, kind: "AGENCY", retiredOn: null } })))) refuse("Choose an agency from the list.");

    const newPhone = !!who.phone && lastTen(who.phone) !== lastTen(was?.phone ?? null);
    const known = newPhone ? await knownPhone(tx, u, who.phone!, id) : [];
    if (known.length && !hr) refuse(known.every((k) => k.mine) ? `Already known: ${known.map((k) => k.who).join("; ")}. HR decides whether it is a family's phone.` : "Already known. HR can tell you more.");
    if (known.length && x.phoneOk !== true) return { known: known.map((k) => k.who) };

    const appId = id ?? randomUUID(), salary = x.salary === null ? was?.detail?.salary ?? null : seal(x.salary, sealedFor(appId));
    const after: Details = { ...who, ...detail, birthDate: x.birthDate, hasSalary: !!salary };
    const need = await required(tx), let_ = await excepted(appId, today, tx);
    if (was?.movedAt) {
      const had = detailsOf(was);
      const lost = missing(after, need).filter((k) => !missing(had, need).includes(k));
      if (lost.length) refuse(`This is needed and can't be emptied: ${listed(lost)}.`);
      if (who.name !== was.name || who.email?.toLowerCase() !== was.email?.toLowerCase()) await rename(tx, u, was, who);
      if (was.accountMade && was.userId && who.phone !== was.phone) await tx.candidateProfile.updateMany({ where: { userId: was.userId }, data: { phone: who.phone } });
    }
    if (was) await tx.application.update({ where: { id: appId }, data: who, select: { id: true } });
    else await tx.application.create({
      data: {
        id: appId, openingId: m.openingId, formKey: x.key, ...who, source: detail.agencyId ? "Agency" : "Recruiter", addedById: u.id, consentAt: new Date(),
        consentText: `${hr ? "Someone in HR" : "A recruiter"} added this person, and confirmed that they agreed to it and to being considered for this job.`,
      }, select: { id: true },
    });
    const kept = { ...detail, salary };
    await tx.fieldDetail.upsert({ where: { applicationId: appId }, create: { applicationId: appId, ...kept, broughtById: hr ? m.assigneeId : u.id }, update: kept });
    await tx.opening.update({ where: { id: m.openingId }, data: { activeAt: new Date() }, select: { id: true } });
    const log = (action: string, meta: Prisma.InputJsonObject) => tx.auditLog.create({ data: { actorId: u.id, action: `field.person${action}`, entity: "application", entityId: appId, meta: { mandateId, ...meta } } });
    await log(was ? ".update" : ".create", { salary: x.salary !== null });
    if (known.length) await log(".phone", { shared: known.length });

    const left = missing(after, need, let_), saved: Saved = { id: appId, movedIn: null, missing: left, waits: null, account: null };
    if (was?.movedAt) return { ...saved, missing: [] };
    if (left.length) return saved;
    if (m.held) return { ...saved, waits: `${HELD} Save again once it is open, and they go into round 1.` };
    if (m.full) return { ...saved, waits: `${FULL} Save again once a place is open, and they go into round 1.` };
    const first = await entry(m.opening.driveId);
    if ("error" in first) return { ...saved, waits: hr ? first.error : "The rounds aren't ready. Ask HR." };
    const [match] = await matchAccounts([appId], tx);
    const own = match.found === "candidate" && hr && !!x.accountId && x.accountId === match.accountId;
    if (match.found === "new" || own) {
      const movedIn = await moveOne(tx, actor, m.openingId, { id: appId, confirmedAccountId: own ? match.accountId : undefined }, key);
      // They typed the email and see the password, so until HR gives another the account counts as nobody's own: deciding.ts, and approve in offers.ts.
      if (!hr) await tx.auditLog.create({ data: { actorId: u.id, action: "recruiter-password", entity: "user", entityId: (await tx.application.findUniqueOrThrow({ where: { id: appId }, select: { userId: true } })).userId } });
      return { ...saved, movedIn };
    }
    if (!hr) return { ...saved, waits: match.found === "same-person" ? "Someone in this mandate has this email already." : "This email is known already. HR has to confirm that it is the same person." };
    if (match.found === "candidate") return { ...saved, waits: `This email already has an account: ${match.who}. Confirm that it is the same person.`, account: { id: match.accountId!, who: match.who! } };
    return { ...saved, waits: match.found === "same-person" ? "Someone in this mandate has this email already. Turn one of them down, or correct the email." : `This email belongs to ${match.who}. They need to use their own.` };
  });
}

/** In the rounds, the name and email are the account's as well. Whoever changes the email could take the account, so it is HR alone, and never once there is an offer to sign. */
async function rename(tx: Tx, u: Reader, was: { userId: string | null; accountMade: boolean; email: string | null }, to: { name: string; email: string | null }) {
  if (!isHiringAdmin(u)) refuse("They are in the rounds, so only HR can change the name and email.");
  if (!was.userId || !was.accountMade) refuse("They sign in with an account they had before, so the name and email can't be changed here.");
  if ((await behindOffer([was.userId!], tx)).size) refuse("They have an offer or papers here, so the name and email stay as they are.");
  const email = to.email!.toLowerCase();
  if (email !== was.email?.toLowerCase() && (await tx.user.count({ where: { email: sameText(email), id: { not: was.userId! } } }))) refuse("That email belongs to another account.");
  await tx.user.update({ where: { id: was.userId! }, data: { name: to.name, email }, select: { id: true } });
}

/** Passed in the round they are in, or turned down with a reason, wherever they stand (BR-4). */
export async function decidePerson(u: Reader, mandateId: string, id: string, x: "PASS" | { reason: string; note: string }, today: Day): Promise<void> {
  const actor: Actor = { id: u.id, today };
  if (x !== "PASS") noAadhaar(x.note);
  const openingId = await prisma.$transaction(async (tx) => {
    const m = await theirs(tx, u, mandateId);
    const [at] = isId(id) ? await tx.$queryRaw<{ stage: Stage; roundId: string | null; userId: string | null }[]>`SELECT s.stage, s."roundId", a."userId" FROM (${staged("UTC", Prisma.sql`m."id" = ${mandateId} AND a."id" = ${id}`)}) s JOIN "Application" a ON a."id" = s."id"` : [];
    if (!at) throw new Refused(NOT_FOUND);
    if (x !== "PASS") return m.openingId;
    if (m.held) throw new Refused(`${HELD} Nobody can be passed until HR opens it again.`);
    if (at.stage !== "ROUND" || !at.roundId || !at.userId) throw new Refused("They aren't waiting for a round's result. Reload the page.");
    if (!(await decideInOpening(tx, actor, m.opening, { roundId: at.roundId, userIds: [at.userId], decision: "PASS" })).length) throw new Refused("Something changed at the same moment. Reload the page.");
    return null;
  });
  if (openingId && x !== "PASS" && !(await turnDown(actor, openingId, [id], x.reason, x.note)).done) throw new Refused("They have an offer under way, or were turned down already. An offer is ended on its own page.");
}

/** Whose page offers the last salary at all: HR, or a company-made role with Field hiring and Salary offered, for the mandates it reaches. */
export const readsSalary = (u: Reader): boolean => isHiringAdmin(u) || (may(u, "FIELD", "SEE") && tick(u, "SALARY"));
/** Opened only by HR who may see the offers of its legal entity and location, or by `readsSalary`, and only once the log line is written (D8). */
export async function lastSalary(u: Reader, mandateId: string, id: string): Promise<number | null> {
  const hr = isHiringAdmin(u), r = await reachOf(u);
  if (!hr && !(r && readsSalary(u))) throw new Refused("Only HR can read a salary.");
  const d = isId(id) && isId(mandateId) ? await prisma.fieldDetail.findFirst({ where: { applicationId: id, application: { opening: { mandate: { id: mandateId, ...(r && "assigneeId" in r && r) } } } }, select: { salary: true, application: { select: { opening: { select: { entityId: true, locationId: true } } } } } }) : null;
  if (!d?.salary) return null;
  if (hr && !inScope((await viewerFor({ ...u, email: null })).scope, d.application.opening)) throw new Refused("Only HR who may see its offers can read it. A Company Admin gives that.");
  await prisma.auditLog.create({ data: { actorId: u.id, action: "field.salary", entity: "application", entityId: id, meta: { mandateId } } });
  return Number(open<string>(d.salary, sealedFor(id)));
}

/* Reading. A recruiter gets no rating, scorecard, note or amount: those aren't in what is returned. */

export type PersonRow = { id: string; name: string; phone: string | null; email: string | null; stage: Stage; round: string | null; since: Day; lateBy: number; reason: Reason | null; withdrew: boolean; broughtBy: string | null };
/** The late ones first, then those who have waited longest. Null: not the reader's mandate. */
export async function peopleIn(u: Reader, mandateId: string, today: Day, f: { stage?: Stage; q?: string; page?: number }): Promise<{ rows: PersonRow[]; total: number } | null> {
  const r = isId(mandateId) ? await reachOf(u) : null;
  if (!r || !(await prisma.$queryRaw<unknown[]>`SELECT 1 FROM "Mandate" m WHERE m."id" = ${mandateId} AND ${within(r)}`).length) return null;
  const q = (f.q ?? "").trim().slice(0, 80), digits = q.replace(/\D/g, ""), has = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const only = Prisma.sql`m."id" = ${mandateId} ${q ? Prisma.sql`AND (a."name" ILIKE ${has} OR a."email" ILIKE ${has} OR (${digits.length >= 4} AND strpos(regexp_replace(a."phone", '[^0-9]', '', 'g'), ${digits}) > 0))` : Prisma.empty}`;
  const late = new Map((await latePeople(r, today, only)).map((p) => [p.id, p.lateBy]));
  const zone = await companyZone(), where = f.stage && STAGES.includes(f.stage) ? Prisma.sql`WHERE s.stage = ${f.stage}` : Prisma.empty;
  const [rows, [{ n }]] = await Promise.all([
    prisma.$queryRaw<Omit<PersonRow, "lateBy">[]>`
      SELECT s."id", s."name", a."phone", a."email", s.stage, q."title" AS round, s.since, a."reason", a."withdrawnAt" IS NOT NULL AS withdrew, COALESCE(g."name", b."name") AS "broughtBy"
      FROM (${staged(zone, only, today)}) s JOIN "Application" a ON a."id" = s."id" LEFT JOIN "DriveRound" q ON q."id" = s."roundId" LEFT JOIN "FieldDetail" d ON d."applicationId" = s."id" LEFT JOIN "User" b ON b."id" = d."broughtById" LEFT JOIN "FieldItem" g ON g."id" = d."agencyId"
      ${where} ORDER BY s."id" = ANY(${[...late.keys()]}) DESC, s.stage = 'OUT', s.since, s."id" LIMIT ${PAGE} OFFSET ${(Math.max(1, f.page ?? 1) - 1) * PAGE}`,
    prisma.$queryRaw<[{ n: number }]>`SELECT count(*)::int AS n FROM (${staged(zone, only, today)}) s ${where}`,
  ]);
  return { rows: rows.map((p) => ({ ...p, lateBy: late.get(p.id) ?? 0 })), total: n };
}

/** One person, to someone whose mandate it is. Null to anyone else, as if they weren't there. */
export async function personFor(u: Reader, mandateId: string, id: string, today: Day) {
  const r = isId(mandateId) && isId(id) ? await reachOf(u) : null;
  if (!r) return null;
  const [at] = await prisma.$queryRaw<{ stage: Stage; roundId: string | null; since: Day; openingId: string }[]>`${staged(await companyZone(), Prisma.sql`m."id" = ${mandateId} AND a."id" = ${id} AND ${within(r)}`, today)}`;
  if (!at) return null;
  const hr = isHiringAdmin(u);
  const a = await prisma.application.findUniqueOrThrow({
    where: { id }, select: {
      name: true, phone: true, email: true, userId: true, createdAt: true, movedAt: true, reason: true, stopNote: true, withdrawnAt: true,
      detail: { include: { state: { select: { name: true } }, agency: { select: { name: true } }, broughtBy: { select: { name: true } } } },
      identity: { select: { papers: { where: { state: { not: "AGAIN" } }, select: { askId: true } } } },
      opening: { select: { mandate: { select: { kind: true, verification: true } }, driveId: true, drive: { select: { rounds: { orderBy: { order: "asc" }, select: { id: true, title: true, proof: true } } } } } },
    },
  });
  const rounds = a.opening.drive.rounds, about = { userId: a.userId ?? "", roundId: { in: rounds.map((q) => q.id) } };
  const [decisions, bookings, need, let_, late, setup] = await Promise.all([
    prisma.roundDecision.findMany({ where: about, select: { roundId: true, decision: true, decidedAt: true } }),
    prisma.interviewBooking.findMany({ where: { studentId: about.userId, roundId: about.roundId, status: { not: "CANCELLED" } }, orderBy: { startsAt: "asc" }, select: { roundId: true, startsAt: true, status: true, proof: { select: { createdAt: true } } } }),
    required(), excepted(id, today), latePeople(r, today, Prisma.sql`m."id" = ${mandateId} AND a."id" = ${id}`), paperSetup(),
  ]);
  const { detail } = a, details = detailsOf(a), { birthDate } = details;
  const papers = setup.on && ["PAPERS", "OFFER", "FIRST_VISIT", "DONE"].includes(at.stage) ? owes(setup.list, { ...a.opening.mandate!, dra: details.dra === "CERTIFIED" }).filter((q) => !let_.has(`PAPER:${q.id}`) && !a.identity?.papers.some((p) => p.askId === q.id)) : [];
  const seen = rounds.map((q) => {
    const b = bookings.filter((y) => y.roundId === q.id).at(-1);
    return { ...q, result: decisions.find((y) => y.roundId === q.id)?.decision ?? null, startsAt: b?.startsAt ?? null, agreed: !!b && b.status !== "HELD", picture: !!b?.proof && b.proof.createdAt >= b.startsAt };
  });
  return {
    id, ...details, state: detail?.state?.name ?? null, age: birthDate && ageOn(birthDate, today), agencyId: detail?.agencyId ?? null, broughtBy: detail?.agency?.name ?? detail?.broughtBy?.name ?? null,
    addedOn: a.createdAt, inRounds: !!a.movedAt, stage: at.stage, since: at.since, lateBy: late[0]?.lateBy ?? 0, round: seen.find((q) => q.id === at.roundId) ?? null, rounds: seen,
    missing: a.movedAt ? [] : missing(details, need, let_), /** Not there yet, and nobody let them go on without. */ papers: papers.map((q) => ({ id: q.id, name: q.name })), required: need, excepted: [...let_], reason: a.reason as Reason | null, withdrew: !!a.withdrawnAt, note: hr ? a.stopNote : null, userId: hr ? a.userId : null, openingId: at.openingId, driveId: a.opening.driveId,
  };
}
export type OnePerson = NonNullable<Awaited<ReturnType<typeof personFor>>>;