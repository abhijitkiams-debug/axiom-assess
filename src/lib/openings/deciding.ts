/**
 * What HR decides about applicants: into the rounds, turned down, brought back (openings, DESIGN sections 2 and 5).
 * Every one of these holds the opening's row, so of two at once the second sees what the first did.
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { KIND_OF } from "../accounts";
import { prisma } from "../db";
import { advances, progress, stops, unready, type Decision } from "../drives";
import { lacking, withoutPicture } from "../field/rules";
import { sameText } from "../groups";
import { behindOffer } from "../offers/access";
import { Refused, type Actor, type Tx } from "../people/changes";
import { secrets } from "../people/signins";
import { dropDrafts } from "../plan/drafts";
import { PLAN } from "../plan/rules";
import { isUniqueViolation } from "../students";
import { AT_ONCE, stageSql } from "./applicants";
import { filled, holdOpening } from "./openings";
import { notYours } from "./referrals";
import { isReason } from "./state";

const NO_SUCH = "Application not found. Reload the page.";

/* Into the rounds */

export type Match = { id: string; name: string; email: string | null; found: "new" | "candidate" | "staff" | "no-email" | "same-person"; who?: string; accountId?: string; unproven?: boolean };

/**
 * Accounts the plan made for an applicant, whose password, if any, was chosen from a private link and never given out by HR since. Nobody has checked
 * that the email is theirs, so before HR puts someone else's application on such an account, HR gives it a new password. The same goes for an account a
 * recruiter made: they typed the email, saw the first password, and could have signed in with it.
 */
async function unproven(ids: string[], db: Tx | typeof prisma): Promise<Set<string>> {
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT u."id" FROM "User" u LEFT JOIN LATERAL (SELECT l."action" FROM "AuditLog" l WHERE l."entityId" = u."id" AND l."action" IN ('choose-password', 'reset-password', 'recruiter-password') ORDER BY l."createdAt" DESC LIMIT 1) l ON true
    WHERE u."id" = ANY(${ids}) AND (u."passwordHash" = 'none' OR l."action" IN ('choose-password', 'recruiter-password'))`;
  return new Set(rows.map((r) => r.id));
}

/** Whose account each applicant's email belongs to. Only for people still waiting for an answer; anyone else is left out. */
export async function matchAccounts(ids: string[], db: Tx | typeof prisma = prisma): Promise<Match[]> {
  const apps = await db.application.findMany({
    where: { id: { in: ids }, movedAt: null, stoppedAt: null, withdrawnAt: null, sameAsId: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true, email: true, openingId: true },
  });
  const emails = apps.flatMap((a) => (a.email ? [{ email: sameText(a.email) }] : []));
  if (!emails.length) return apps.map(({ openingId: _, ...a }) => ({ ...a, found: "no-email" }));
  const [users, all] = await Promise.all([
    db.user.findMany({ where: { OR: emails }, select: { id: true, name: true, email: true, role: true, college: { select: { name: true } }, employee: { select: { id: true } } } }),
    db.application.findMany({ where: { openingId: { in: apps.map((a) => a.openingId) }, sameAsId: null, withdrawnAt: null, OR: emails }, select: { id: true, email: true, openingId: true } }),
  ]);
  const fresh = await unproven(users.map((u) => u.id), db);
  const same = (x: string | null, y: string | null) => !!x && x.toLowerCase() === y?.toLowerCase();
  return apps.map(({ openingId, ...a }): Match => {
    if (!a.email) return { ...a, found: "no-email" };
    if (all.some((b) => b.id !== a.id && b.openingId === openingId && same(b.email, a.email))) return { ...a, found: "same-person" };
    const u = users.find((x) => same(x.email, a.email));
    if (!u) return { ...a, found: "new" };
    if (u.role !== "CANDIDATE" || u.employee) return { ...a, found: "staff", who: KIND_OF[u.employee ? "EMPLOYEE" : u.role] };
    return { ...a, found: "candidate", accountId: u.id, unproven: fresh.has(u.id), who: [u.name, u.college?.name].filter(Boolean).join(", ") };
  });
}

/** Whether people can enter: a first round, and every test published. `ended`: its test's last day, once that has passed. */
export async function entry(driveId: string): Promise<{ title: string; ended: Date | null } | { error: string }> {
  const rounds = await prisma.driveRound.findMany({ where: { driveId }, orderBy: { order: "asc" }, include: { assessment: { select: { published: true, archived: true, endsAt: true } } } });
  if (!rounds.length) return { error: "Set up the rounds first: a test or an interview." };
  const bad = unready(rounds);
  if (bad) return { error: `Round ${bad.order} (${bad.title}) needs a published test first.` };
  const ends = rounds[0].assessment?.endsAt;
  return { title: rounds[0].title, ended: ends && ends < new Date() ? ends : null };
}

export type Moved = { id: string; name: string; email: string; password: string | null };
export type Pick = { id: string; confirmedAccountId?: string };

/**
 * Each person is saved on their own: if one can't be moved in, the others are. An existing account is used only when HR confirmed that very one (BR-3),
 * and keeps its password, unless nobody ever checked whose it is (unproven). `late`: HR knows the test of round 1 has ended.
 */
export async function moveIn(actor: Actor, openingId: string, picks: Pick[], late = false): Promise<{ moved: Moved[]; failed: { id: string; why: string }[] }> {
  if (!picks.length) throw new Refused("Choose who to move.");
  if (picks.length > AT_ONCE) throw new Refused(`Move at most ${AT_ONCE} people at a time.`);
  const o = isId(openingId) ? await prisma.opening.findUnique({ where: { id: openingId }, select: { driveId: true } }) : null;
  if (!o) throw new Refused("Opening not found. Reload the page.");
  const first = await entry(o.driveId);
  if ("error" in first) throw new Refused(first.error);
  if (first.ended && !late) throw new Refused(`${first.title} closed on ${first.ended.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}, so nobody could take it. Give it a later end first, or confirm that you know.`);
  const keys = await secrets(picks.length); // before the writes: making them is slow
  const moved: Moved[] = [], failed: { id: string; why: string }[] = [];
  for (const [i, pick] of picks.entries()) {
    try {
      moved.push(await prisma.$transaction((tx) => moveOne(tx, actor, openingId, pick, keys[i])));
    } catch (e) {
      // The others' passwords exist only in this answer, so nothing here may lose it.
      if (!(e instanceof Refused) && !isUniqueViolation(e)) console.error("[openings] moving someone in failed", e instanceof Error ? e.name : "unknown");
      failed.push({ id: pick.id, why: e instanceof Refused ? e.message : "Something else changed at the same moment. Try again." });
    }
  }
  return { moved, failed };
}

/** One person into round 1, by HR or by the plan. */
export async function moveOne(tx: Tx, actor: Actor, openingId: string, { id, confirmedAccountId }: Pick, key: Awaited<ReturnType<typeof secrets>>[number]): Promise<Moved> {
  const o = await holdOpening(tx, openingId);
  if (o.state === "CLOSED") throw new Refused("This job is closed. Open it again first.");
  const a = isId(id) ? await tx.application.findFirst({ where: { id, openingId } }) : null;
  if (!a) throw new Refused(NO_SUCH);
  if (actor.id !== PLAN) await notYours(actor.id, { applications: [id] }, tx);
  if (a.movedAt) throw new Refused("They are already in the rounds.");
  const [m] = await matchAccounts([id], tx);
  if (!m) throw new Refused(a.withdrawnAt ? "They withdrew." : a.stoppedAt ? "They were turned down. Bring them back first." : "This is marked as the same person as another application. Move that one.");
  if (m.found === "no-email" || !a.email) throw new Refused("Add their email first.");
  if (m.found === "same-person") throw new Refused("They applied more than once. Say which application to keep first.");
  if (m.found === "staff") throw new Refused(`That email belongs to ${m.who}. They need to apply with their own.`);
  if (m.accountId && m.accountId !== confirmedAccountId) throw new Refused(`That email already has an account: ${m.who}. Confirm it is the same person.`);
  if (m.accountId && !(await tx.user.count({ where: { id: m.accountId, active: true } }))) throw new Refused("Their account is switched off. Switch it on first.");
  const needs = o.mandate && (await lacking(tx, id, actor.today));
  if (needs) throw new Refused(`Still needed: ${needs}. Add it on the mandate's page.`);
  const email = a.email.toLowerCase(); // signing in looks for small letters
  const userId = m.accountId ?? (await tx.user.create({ data: { ...key.data, role: "CANDIDATE", name: a.name, email, profile: { create: { phone: a.phone } } }, select: { id: true } })).id;
  if (m.unproven) {
    // A new password would open their letter or their papers, so it takes someone who may see those. Once given, the account counts as checked.
    if ((await behindOffer([userId], tx)).size) throw new Refused("That account has an offer in another job, or papers there. Whoever manages that job has to give them a new password first.");
    await tx.user.update({ where: { id: userId }, data: { ...key.data, passwordChangedAt: new Date() }, select: { id: true } }); // whoever was signed in is signed out
    await tx.application.updateMany({ where: { userId, linkById: null }, data: { linkById: actor.id } }); // and no earlier link sets another
    await tx.auditLog.create({ data: { actorId: actor.id, action: "reset-password", entity: "user", entityId: userId } });
  }
  // They withdrew and applied again: the account is this application's now.
  const before = await tx.application.findFirst({ where: { openingId, userId, withdrawnAt: { not: null } }, select: { id: true, accountMade: true } });
  if (before) await tx.application.update({ where: { id: before.id }, data: { userId: null, accountMade: false }, select: { id: true } });
  const accountMade = !m.accountId || !!before?.accountMade;
  await tx.application.update({ where: { id }, data: { movedAt: new Date(), movedById: actor.id, userId, accountMade }, select: { id: true } });
  await tx.comment.updateMany({ where: { applicationId: id }, data: { applicationId: null, candidateId: userId } });
  await tx.drive.updateMany({ where: { id: o.driveId, status: { not: "RUNNING" } }, data: { status: "RUNNING" } });
  await active(tx, openingId);
  await log(tx, actor, "move", id, { openingId, userId, accountMade: !m.accountId });
  return { id, name: a.name, email, password: m.accountId && !m.unproven ? null : key.password };
}

const active = (tx: Tx, id: string) => tx.opening.update({ where: { id }, data: { activeAt: new Date() }, select: { id: true } });
const log = (tx: Tx, actor: Actor, action: string, id: string, meta: Prisma.InputJsonObject) =>
  tx.auditLog.create({ data: { actorId: actor.id, action: `application.${action}`, entity: "application", entityId: id, meta } });

/* Turned down, and brought back */

/** The round decision that turning someone down replaced; `was` is null when there was none. `passed`: they had passed it, and the job's numbers still say so. */
type DecisionWas = { roundId: string; passed?: true; was: { decision: Decision; note: string; decidedById: string; decidedAt: string; rule?: Prisma.InputJsonObject } | null };
type Why = { reason?: string; note?: string };
type Held = Awaited<ReturnType<typeof holdOpening>>;

const checked = ({ reason, note = "" }: Why) => {
  if (!isReason(reason)) throw new Refused("Choose a reason.");
  if (note.length > 1000) throw new Refused("Keep the note to 1,000 characters.");
  return { reason, stopNote: note.trim() || null };
};
const RUNNING = { select: { id: true, userId: true, stoppedAt: true } } as const;

/** Someone in the rounds stops at this round: the decision and their application say so together. Changing the reason keeps what undoing restores. */
async function stopAt(tx: Tx, actor: Actor, a: { id: string; userId: string; stoppedAt: Date | null }, roundId: string, decision: Decision, note: string | undefined, why: ReturnType<typeof checked>, passed = false) {
  const key = { roundId_userId: { roundId, userId: a.userId } };
  const had = await tx.roundDecision.findUnique({ where: key });
  const decisionWas: DecisionWas = { roundId, ...(passed && { passed }), was: had && { decision: had.decision, note: had.note, decidedById: had.decidedById, decidedAt: had.decidedAt.toISOString(), ...(had.rule && { rule: had.rule as Prisma.InputJsonObject }) } };
  await tx.roundDecision.upsert({
    where: key, create: { roundId, userId: a.userId, decision, note: note ?? "", decidedById: actor.id },
    update: { decision, ...(note !== undefined && { note }), decidedById: actor.id, decidedAt: new Date(), rule: Prisma.DbNull },
  });
  await tx.application.update({ where: { id: a.id }, data: { ...why, stoppedById: actor.id, ...(!a.stoppedAt && { stoppedAt: new Date(), decisionWas }) }, select: { id: true } });
}
const BACK = { stoppedAt: null, stoppedById: null, reason: null, stopNote: null, decisionWas: Prisma.DbNull };

/**
 * A decision in one of an opening's rounds, made on the round's page. Returns whom it was saved for: not those who withdrew, nor, once the job
 * has closed, those already turned down. With a `rule` it is the hiring plan, which only moves people on, and only where nobody has decided.
 */
export async function decideInOpening(tx: Tx, actor: Actor, o: Held, x: { roundId: string; userIds: string[]; decision: Decision | "PENDING"; note?: string; reason?: string; rule?: Prisma.InputJsonObject }): Promise<string[]> {
  const stop = x.decision !== "PENDING" && stops(x.decision);
  if (x.rule && (stop || x.decision === "PENDING")) throw new Error("The plan only moves people on");
  const why = stop ? checked({ reason: x.reason, note: x.note }) : null;
  if (!x.rule) await notYours(actor.id, { users: x.userIds }, tx);
  if (o.mandate && !stop && x.decision !== "PENDING") {
    const bare = await withoutPicture(tx, o.id, x.roundId, x.userIds, actor.today);
    if (bare.length) throw new Refused(`This round needs a picture of the interview first: ${bare.slice(0, 5).join(", ")}${bare.length > 5 ? ` and ${bare.length - 5} more` : ""}.`);
  }
  const apps = await tx.application.findMany({ where: { openingId: o.id, userId: { in: x.userIds }, withdrawnAt: null, ...((x.rule || (o.state === "CLOSED" && !stop)) && { stoppedAt: null }) }, ...RUNNING });
  // Moved back in a round of the plan: it leaves them alone until HR lets it go on.
  const pause = x.decision === "PENDING" && (await tx.driveRound.count({ where: { id: x.roundId, moves: "PLAN" } })) > 0;
  // Back or out: the plan's untouched draft goes too. With any other offer under way the result stays.
  const offered = stop || x.decision === "PENDING" ? await dropDrafts(tx, actor.id, o.driveId, apps.flatMap((a) => a.userId ?? [])) : null;
  const saved: string[] = [];
  for (const { userId, ...a } of apps) {
    if (!userId || offered?.has(userId)) continue;
    const key = { roundId_userId: { roundId: x.roundId, userId } };
    if (why) await stopAt(tx, actor, { ...a, userId }, x.roundId, x.decision as Decision, x.note, why);
    else if (x.rule) {
      if (!(await tx.roundDecision.createMany({ data: { roundId: x.roundId, userId, decision: x.decision as Decision, decidedById: actor.id, rule: x.rule }, skipDuplicates: true })).count) continue;
    } else {
      if (a.stoppedAt) await bringBack(tx, a.id);
      if (pause) await tx.application.update({ where: { id: a.id }, data: { movesPausedAt: new Date() }, select: { id: true } });
      if (x.decision === "PENDING") await tx.roundDecision.deleteMany({ where: { roundId: x.roundId, userId } });
      else await tx.roundDecision.upsert({
        where: key, create: { roundId: x.roundId, userId, decision: x.decision, note: x.note ?? "", decidedById: actor.id },
        update: { decision: x.decision, ...(x.note !== undefined && { note: x.note }), decidedById: actor.id, decidedAt: new Date(), rule: Prisma.DbNull },
      });
    }
    await log(tx, actor, why ? "stop" : "decide", a.id, { roundId: x.roundId, decision: x.decision, ...(why && { reason: why.reason }), ...(x.rule && { rule: x.rule }), ...(pause && { paused: true }) });
    saved.push(userId);
  }
  if (saved.length) await active(tx, o.id);
  return saved;
}

/** From the list of applicants: wherever each one stands. Someone with an offer under way is left alone, since that is ended on the offer. */
export async function turnDown(actor: Actor, openingId: string, ids: string[], reason: string, note = "", onlyClosed = false): Promise<{ done: number; offered: number }> {
  const why = checked({ reason, note });
  return prisma.$transaction(async (tx) => {
    const o = await holdOpening(tx, openingId);
    if (onlyClosed && o.state !== "CLOSED" && !filled(o)) throw new Refused("This job is open again, so nobody was turned down. Reload the page.");
    await notYours(actor.id, { applications: ids }, tx);
    const apps = await tx.application.findMany({ where: { id: { in: ids }, openingId, stoppedAt: null, withdrawnAt: null, sameAsId: null }, ...RUNNING });
    const inRounds = apps.flatMap((a) => (a.userId ? [{ ...a, userId: a.userId }] : []));
    const users = inRounds.map((a) => a.userId);
    const offered = await dropDrafts(tx, actor.id, o.driveId, users);
    const [rounds, decisions] = await Promise.all([
      tx.driveRound.findMany({ where: { driveId: o.driveId }, orderBy: { order: "asc" }, select: { id: true, kind: true, order: true, assessmentId: true } }),
      tx.roundDecision.findMany({ where: { userId: { in: users }, round: { driveId: o.driveId } }, select: { roundId: true, userId: true, decision: true } }),
    ]);
    const chosen = apps.filter((a) => !a.userId || !offered.has(a.userId));
    for (const a of inRounds) {
      if (offered.has(a.userId)) continue;
      const mine = new Map(decisions.filter((d) => d.userId === a.userId).map((d) => [d.roundId, d.decision as Decision]));
      const at = rounds[progress(rounds, true, mine).reached]; // the furthest they are in
      if (at) await stopAt(tx, actor, a, at.id, at.kind === "TEST" ? "NOT_SHORTLISTED" : "FAIL", undefined, why, advances(mine.get(at.id)));
    }
    // Everyone else is waiting for an answer (or their rounds were removed), so there is only the application to mark.
    await tx.application.updateMany({ where: { id: { in: chosen.map((a) => a.id) }, stoppedAt: null }, data: { ...why, stoppedAt: new Date(), stoppedById: actor.id } });
    if (chosen.length) {
      await active(tx, o.id);
      await tx.auditLog.createMany({ data: chosen.map((a) => ({ actorId: actor.id, action: "application.stop", entity: "application", entityId: a.id, meta: { reason: why.reason } })) });
    }
    return { done: chosen.length, offered: apps.length - chosen.length };
  }, { timeout: 60_000, maxWait: 10_000 });
}

/** Who has had no answer yet: not turned down, no offer, and not Selected either, since that calls for an offer. */
export async function unanswered(openingId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT a."id" FROM "Application" a JOIN "Opening" p ON p."id" = a."openingId"
    WHERE p."id" = ${openingId} AND a."sameAsId" IS NULL AND ${stageSql} IN ('RECEIVED', 'IN_PROGRESS')
      AND NOT EXISTS (SELECT 1 FROM "RoundDecision" d WHERE d."userId" = a."userId" AND d."decision" IN ('SHORTLISTED', 'PASS')
        AND d."roundId" = (SELECT r."id" FROM "DriveRound" r WHERE r."driveId" = p."driveId" ORDER BY r."order" DESC LIMIT 1))`;
  return rows.map((r) => r.id);
}

async function bringBack(tx: Tx, id: string) {
  const a = await tx.application.findUniqueOrThrow({ where: { id }, select: { userId: true, decisionWas: true } });
  const x = a.decisionWas as DecisionWas | null;
  if (a.userId && x) {
    const at = { roundId: x.roundId, userId: a.userId };
    if (x.was) await tx.roundDecision.updateMany({ where: at, data: x.was });
    else await tx.roundDecision.deleteMany({ where: at });
  }
  await tx.application.update({ where: { id }, data: BACK, select: { id: true } });
}

/** Everyone goes back to exactly where they were. Not once the job has closed: they have had their answer, and the date they are deleted is set. */
export async function undoTurnDown(actor: Actor, openingId: string, ids: string[]): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const o = await holdOpening(tx, openingId);
    if (o.state === "CLOSED") throw new Refused("This job is closed. Open it again to bring people back.");
    await notYours(actor.id, { applications: ids }, tx);
    const apps = await tx.application.findMany({ where: { id: { in: ids }, openingId, stoppedAt: { not: null }, withdrawnAt: null }, select: { id: true } });
    for (const { id } of apps) {
      await bringBack(tx, id);
      await log(tx, actor, "back", id, { openingId });
    }
    if (apps.length) await active(tx, o.id);
    return apps.length;
  }, { timeout: 60_000, maxWait: 10_000 });
}
