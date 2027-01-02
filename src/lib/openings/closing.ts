/**
 * Closing a job on the hiring plan, and keeping someone for another (hiring-plan FR-A6, DESIGN section 6). What people agreed to when they applied covers
 * one job. So whoever is turned down there as "Place filled" is asked on their own page, and only their yes lets HR add them to another job.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { factsOf } from "../candidates/facts";
import { toldOf } from "../candidates/told";
import { companyOfSlug } from "../company";
import { companyId, prisma, runAs } from "../db";
import { advances, progress, type Decision } from "../drives";
import { sameText } from "../groups";
import { Refused, type Actor, type Tx } from "../people/changes";
import { toDay, type Day } from "../people/fields";
import type { ResumeKind } from "../resume";
import { openBytes } from "../secrets";
import { AT_ONCE, fingerprint, stagesOf, undecided } from "./applicants";
import { leave, sealResume } from "./apply";
import { allFilled, COUNTS, filled, holdOpening, OF_MANDATE, refuseFilled, refuseMandate } from "./openings";
import { creditFor, notYours } from "./referrals";

/* The closing page */

export type Standing = { id: string; name: string };
/** Who joined, who has an offer under way, whom HR keeps, and who still needs an answer: the first 100 of those, and how many there are. */
export async function standing(openingId: string) {
  const { driveId } = await prisma.opening.findUniqueOrThrow({ where: { id: openingId }, select: { driveId: true } });
  const who = { id: true, name: true, userId: true, movedAt: true, keepAt: true } as const;
  const [left, rounds, offers, kept] = await Promise.all([
    undecided(openingId),
    prisma.driveRound.findMany({ where: { driveId }, orderBy: { order: "asc" }, select: { id: true, title: true, order: true, kind: true, assessmentId: true } }),
    prisma.application.findMany({ where: { openingId, sameAsId: null, withdrawnAt: null, stoppedAt: null, user: { offers: { some: { driveId } } } }, select: { ...who, user: { select: { offers: { where: { driveId, state: "JOINED" }, select: { id: true } } } } }, orderBy: { name: "asc" } }),
    prisma.application.findMany({ where: { openingId, sameAsId: null, reason: "FILLED" }, select: who, orderBy: [{ keepAt: "asc" }, { name: "asc" }], take: AT_ONCE }),
  ]);
  const shown = left.slice(0, AT_ONCE).map((a) => a.id);
  const [apps, stages] = await Promise.all([prisma.application.findMany({ where: { id: { in: shown } }, select: who, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }), stagesOf(offers.map((a) => a.id))]);
  const decisions = await prisma.roundDecision.findMany({ where: { round: { driveId }, userId: { in: apps.flatMap((a) => a.userId ?? []) } }, select: { roundId: true, userId: true, decision: true } });
  const at = (a: (typeof apps)[number]) => {
    if (!a.movedAt) return "Applied";
    const mine = new Map(decisions.filter((x) => x.userId === a.userId).map((x) => [x.roundId, x.decision as Decision]));
    const round = rounds[progress(rounds, true, mine).reached];
    return !round ? "In the rounds" : advances(mine.get(round.id)) ? "Selected" : round.title;
  };
  const name = ({ id, name }: Standing): Standing => ({ id, name });
  return {
    joined: offers.filter((a) => a.user!.offers.length).map(name),
    offered: offers.filter((a) => !a.user!.offers.length && stages.get(a.id) === "OFFER").map(name),
    undecided: apps.map((a) => ({ ...name(a), at: at(a) })), left: left.length,
    kept: kept.map((a) => ({ ...name(a), yes: a.keepAt })),
  };
}

/* May we keep your details? */

/** What the person says yes to, kept with their application word for word. */
export const keepFor = (company: string) =>
  `I agree that ${company} may also use what I sent for this job, including my resume, to consider me for other jobs. If I don't join, it is deleted within 12 months of each of those jobs closing. I can take this back on this page.`;

/** Whose answer it is: whoever holds the private link, or the person signed in. */
type Whose = { statusHash: string } | { userId: string; id?: string };
/**
 * Asked only where the plan runs, and never where HR marked the application as another's: anyone can type someone else's email. Nor through a link HR
 * made, or HR could say yes for them. Whoever said yes can always take it back.
 */
const asked = (w: Whose) => ({
  ...w, sameAsId: null, withdrawnAt: null,
  OR: [{ keepAt: { not: null } }, { reason: "FILLED", opening: { drive: { rounds: { some: { moves: "PLAN" } } } }, ...("statusHash" in w && { linkById: null }) }],
}) satisfies Prisma.ApplicationWhereInput;

export type KeepAsk = { id: string; job: string; words: string; yes: Date | null; filled: boolean; until: Day | null };
export async function keepAsks(w: Whose): Promise<KeepAsk[]> {
  const rows = await prisma.application.findMany({ where: asked(w), orderBy: { createdAt: "desc" }, include: { opening: { select: { places: true, mandate: OF_MANDATE, drive: { select: { title: true, _count: COUNTS } } } } } });
  if (!rows.length) return [];
  const { name } = await prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true } });
  return rows.map((a) => ({ id: a.id, job: a.opening.drive.title, words: a.keepText ?? keepFor(name), yes: a.keepAt, filled: allFilled(a.opening), until: a.deleteOn && toDay(a.deleteOn) }));
}

/** The same work for whoever holds a private link. Null: no such company. */
export async function byLink<T>(slug: string, code: string, work: (w: Whose) => Promise<T>): Promise<T | null> {
  const company = await companyOfSlug(slug);
  return company && runAs(company.id, () => work({ statusHash: fingerprint(code) }));
}

/** The applications HR made of this one with that yes: they carry its words and its moment. */
const madeFrom = (a: { id: string; email: string | null; phone: string | null; keepAt: Date; keepText: string }) =>
  ({ id: { not: a.id }, addedById: { not: null }, consentAt: a.keepAt, consentText: a.keepText, phone: a.phone, ...(a.email && { email: a.email }) }) satisfies Prisma.ApplicationWhereInput;
/** Always in the same order, so two that hold more than one job never wait for each other. */
const holdAll = async (tx: Tx, ids: string[]) => { const held = new Map<string, Awaited<ReturnType<typeof holdOpening>>>(); for (const id of [...new Set(ids)].sort()) held.set(id, await holdOpening(tx, id)); return held; };

/** Yes, or taking it back, which also takes them out of the jobs HR added them to. False: they weren't asked. */
export async function answerKeep(w: Whose, yes: boolean): Promise<boolean> {
  const find = (tx: Tx | typeof prisma) => tx.application.findFirst({ where: asked(w) });
  const copies = async (tx: Tx | typeof prisma, a: { id: string; email: string | null; phone: string | null; keepAt: Date | null; keepText: string | null }) =>
    a.keepAt && a.keepText ? tx.application.findMany({ where: madeFrom({ ...a, keepAt: a.keepAt, keepText: a.keepText }) }) : [];
  const first = await find(prisma);
  if (!first) return false;
  const openings = [first, ...(yes ? [] : await copies(prisma, first))].map((a) => a.openingId);
  return prisma.$transaction(async (tx) => {
    await holdAll(tx, openings);
    const a = await find(tx);
    if (!a) return false;
    if (yes === !!a.keepAt) return true;
    const { name } = await tx.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true } });
    if (!yes) for (const copy of await copies(tx, a)) {
      if (!openings.includes(copy.openingId)) throw new Refused("Something changed at the same moment. Try again.");
      await leave(tx, copy, true);
    }
    await tx.application.update({ where: { id: a.id }, data: yes ? { keepAt: new Date(), keepText: keepFor(name) } : { keepAt: null, keepText: null }, select: { id: true } });
    await tx.auditLog.create({ data: { actorId: a.userId, action: `application.keep-${yes ? "yes" : "no"}`, entity: "application", entityId: a.id, meta: { openingId: a.openingId } } });
    return true;
  });
}

/* Into another job */

/** The jobs someone kept can be added to. `within`: the ones the reader reaches. */
export async function otherJobs(applicationId: string, within: Prisma.OpeningWhereInput = {}): Promise<{ id: string; title: string }[]> {
  const rows = await prisma.opening.findMany({ where: { AND: within, state: { in: ["OPEN", "PAUSED"] }, mandate: null, applications: { none: { id: applicationId } } }, orderBy: { drive: { title: "asc" } }, select: { id: true, places: true, mandate: OF_MANDATE, drive: { select: { title: true, _count: COUNTS } }, location: { select: { name: true } } } });
  return rows.filter((o) => !filled(o)).map((o) => ({ id: o.id, title: [o.drive.title, o.location?.name].filter(Boolean).join(", ") }));
}

/** A new application in the other job, with what they sent and the yes they gave. It has its own private link, answer and day to be deleted. */
export async function addKept(actor: Actor, applicationId: string, openingId: string): Promise<string> {
  const from = isId(applicationId) ? await prisma.application.findUnique({ where: { id: applicationId }, select: { openingId: true, file: true } }) : null;
  if (!from) throw new Refused("Application not found. Reload the page.");
  const id = randomUUID();
  const file = from.file && sealResume({ bytes: openBytes(from.file.data, `application-file:${applicationId}`), type: from.file.type as ResumeKind, name: from.file.name, size: from.file.size, sha256: from.file.sha256 }, id);
  await prisma.$transaction(async (tx) => {
    const to = (await holdAll(tx, [from.openingId, openingId])).get(openingId)!;
    await notYours(actor.id, { applications: [applicationId] }, tx);
    const a = await tx.application.findUnique({ where: { id: applicationId } });
    if (!a?.keepAt || !a.keepText || a.reason !== "FILLED" || a.withdrawnAt) throw new Refused("They haven’t said yes to being kept for another job.");
    if (to.state !== "OPEN" && to.state !== "PAUSED") throw new Refused(`That job is ${to.state === "CLOSED" ? "closed" : "not open yet"}.`);
    refuseMandate(to);
    refuseFilled(to);
    if (await tx.application.count({ where: { openingId, withdrawnAt: null, OR: [madeFrom({ ...a, keepAt: a.keepAt, keepText: a.keepText }), ...(a.email ? [{ email: sameText(a.email) }] : [])] } })) throw new Refused("They already applied for that job.");
    const { name, email, phone, link, note } = a;
    await tx.application.create({
      data: { id, openingId, name, email, phone, link, note, ...factsOf(a), ...toldOf(a, id), source: "Kept from another job", addedById: actor.id, consentAt: a.keepAt, consentText: a.keepText, referredById: (await creditFor(a.id, tx))?.id ?? null, ...(file && { file: { create: file } }) }, select: { id: true },
    });
    await tx.opening.update({ where: { id: openingId }, data: { activeAt: new Date() }, select: { id: true } });
    await tx.auditLog.create({ data: { actorId: actor.id, action: "application.create", entity: "application", entityId: id, meta: { openingId, keptFrom: a.id } } });
  });
  return id;
}
