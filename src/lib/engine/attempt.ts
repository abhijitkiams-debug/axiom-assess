import "server-only";
import { randomBytes } from "crypto";
import type { Attempt, AttemptStatus, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { driveTestsFor } from "../drive-access";
import { retestEndsAt } from "../retest";
import { rateLimit } from "../ratelimit";
import { candidateWhere, sameText, type GroupFilter } from "../groups";
import { assemblePaper, toClientPaper, type AttemptItem } from "./select";
import { cohortPercentile, combinedScore, overallSubjectPct, rankRows, scorePaper, subjectRulesFor, type SubjectRule, type SubjectScores } from "./subjects";
import { assembleDsaPaper, ensureVariant } from "./dsa-server";
import { dsaSubjects, finishDsaScores } from "./dsa";
import { EVENT_RULES, ONCE_PER_ATTEMPT, STRIKE_TYPES, TAB_SWITCH_LIMIT, parseProctoring, shouldRecordEvent, tabSwitchOutcome } from "./config";

export const GRACE_MS = 15_000; // network grace after the deadline

export type AnswerMap = Record<string, { a: string | null; f?: boolean; t?: number }>;

export function windowState(a: { startsAt: Date; endsAt: Date }, now = new Date()): "upcoming" | "open" | "closed" {
  if (now < a.startsAt) return "upcoming";
  if (now > a.endsAt) return "closed";
  return "open";
}

/** Assessments assigned to a candidate (published, not archived): through a group, or named on it. */
export async function assessmentsForCandidate(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (!u) return [];
  const byGroup: Prisma.AssessmentWhereInput[] = u.collegeId
    ? [{
        assignments: {
          some: {
            collegeId: u.collegeId,
            // "" means all; otherwise branch/batch match without case, like the option lists.
            AND: [
              { OR: [{ department: "" }, { department: sameText(u.department?.trim() ?? "") }] },
              { OR: [{ batch: "" }, { batch: sameText(u.batch?.trim() ?? "") }] },
            ],
          },
        },
      }]
    : [];
  const viaDrive = u.role === "CANDIDATE" ? await driveTestsFor(u) : []; // hiring-drives: shortlisted students reach later rounds
  const list = await prisma.assessment.findMany({
    where: {
      published: true,
      archived: false,
      OR: [...byGroup, { candidates: { some: { userId } } }, ...(viaDrive.length ? [{ id: { in: viaDrive } }] : [])],
    },
    orderBy: { startsAt: "asc" },
    // Only the current attempt (retest BR-002); replaced ones are admin history.
    include: { attempts: { where: { candidateId: userId, replacedAt: null } }, retests: { where: { userId }, select: { openUntil: true } } },
  });
  // retest FR-004: the student's own copy ends at the later of the test's end and their re-test deadline.
  return list.map(({ retests, ...a }) => ({ ...a, endsAt: retestEndsAt(a.endsAt, retests[0]?.openUntil), retestUntil: retests[0]?.openUntil ?? null }));
}

/** A DSA + LLD assessment that hasn't closed is open to this candidate (variant is fixed at login then). */
export async function hasOpenDsa(userId: string) {
  return (await assessmentsForCandidate(userId)).some((a) => a.kind === "DSA_LLD" && windowState(a) !== "closed");
}

export async function canTake(userId: string, assessmentId: string) {
  const list = await assessmentsForCandidate(userId);
  return list.find((a) => a.id === assessmentId) ?? null;
}

export async function startOrResume(
  userId: string,
  assessmentId: string,
  ctx: { identityPhoto?: string | null; systemCheck?: unknown; ip?: string | null; ua?: string | null },
): Promise<{ attempt: Attempt; resumed: boolean } | { error: string }> {
  const a = await canTake(userId, assessmentId);
  if (!a) return { error: "This test isn't set for you. Check you're signed in with the login you were sent." };
  const existing = a.attempts[0];
  if (existing) {
    if (existing.status !== "IN_PROGRESS") return { error: "You've already taken this test." };
    if (Date.now() > existing.deadlineAt.getTime() + GRACE_MS) {
      await finalizeAttempt(existing.id, "AUTO_SUBMITTED");
      return { error: "Your time is up, so your answers were sent in automatically." };
    }
    await logEvent(existing.id, "RESUMED", "Candidate resumed the session");
    return { attempt: existing, resumed: true };
  }
  if (windowState(a) !== "open") {
    if (windowState(a) === "upcoming") return { error: "This test isn't open yet. Check the start time on your home page." };
    return { error: a.retestUntil && a.retestUntil.getTime() === a.endsAt.getTime() ? `Your re-test closed on ${a.retestUntil.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}.` : "This test has closed. Contact the hiring team that invited you." };
  }
  const proctoring = parseProctoring(a.proctoring);
  if (proctoring.identityCheck && !ctx.identityPhoto) return { error: "Take your photo first, then start the test." };

  let items;
  let variant: number | null = null;
  try {
    if (a.kind === "DSA_LLD") {
      variant = await ensureVariant(userId); // server-side only; nothing from the browser picks the variant
      items = await assembleDsaPaper(variant, a.dsaCount);
    } else items = await assemblePaper(a.questionCount, a.categoryMix as Record<string, number>, a.difficultyMix as Record<string, number>, (a.subjectMix ?? {}) as Record<string, number>);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Question bank too small")) return { error: "This test can't start right now. Contact the hiring team that invited you." };
    throw e;
  }
  const now = Date.now();
  const deadline = new Date(Math.min(now + a.durationMinutes * 60_000, a.endsAt.getTime()));
  try {
    const attempt = await prisma.$transaction(async (tx) => {
      // retest: each re-test is the next round; unique(assessmentId, candidateId, round) stops a double start.
      const round = (await tx.attempt.count({ where: { assessmentId, candidateId: userId } })) + 1;
      // Score on the subject rules in force now, even if HR edits them mid-test (specs/bugs/subject-marks-live).
      const sIds = a.kind === "DSA_LLD" ? [] : Array.from(new Set((items as AttemptItem[]).map((i) => i.s).filter((s): s is string => !!s)));
      const subjectRules = sIds.length
        ? Object.fromEntries((await tx.subject.findMany({ where: { id: { in: sIds } }, select: { id: true, name: true, marksCorrect: true, marksWrong: true, passPercent: true } })).map(({ id, ...r }) => [id, r]))
        : undefined;
      const created = await tx.attempt.create({
        data: {
          assessmentId,
          candidateId: userId,
          round,
          deadlineAt: deadline,
          variant,
          items: items as unknown as Prisma.InputJsonValue,
          subjectRules,
          identityPhoto: ctx.identityPhoto ?? null,
          identityConfirmed: !!ctx.identityPhoto,
          systemCheck: (ctx.systemCheck ?? undefined) as Prisma.InputJsonValue | undefined,
          ipAddress: ctx.ip ?? null,
          userAgent: ctx.ua?.slice(0, 300) ?? null,
        },
      });
      if (ctx.identityPhoto) {
        await tx.proctorEvent.create({ data: { attemptId: created.id, type: "IDENTITY", severity: "INFO", message: EVENT_RULES.IDENTITY.label, snapshot: ctx.identityPhoto } });
      }
      return created;
    });
    // Outside the transaction (concurrent-load FR-5): many starts share questions, and holding these row
    // locks for the whole transaction made a burst of starts queue past Prisma's 5 s limit. It's a stat only.
    await prisma.question
      .updateMany({ where: { id: { in: items.map((i) => i.q) } }, data: { timesServed: { increment: 1 } } })
      .catch((e) => console.error("[start] timesServed update failed", e));
    return { attempt, resumed: false };
  } catch (e) {
    // unique(assessmentId, candidateId, round): a concurrent start won the race
    const again = await prisma.attempt.findFirst({ where: { assessmentId, candidateId: userId, replacedAt: null }, orderBy: { round: "desc" } });
    if (again) return { attempt: again, resumed: true };
    throw e;
  }
}

/** The paper as the candidate sees it — never includes answers or explanations. */
export async function clientPaper(attempt: Attempt) {
  const items = attempt.items as unknown as AttemptItem[];
  const qs = await prisma.question.findMany({
    where: { id: { in: items.map((i) => i.q) } },
    select: { id: true, stem: true, figure: true, options: true, category: true },
  });
  return toClientPaper(items, qs);
}

export function isLive(a: Attempt) {
  return a.status === "IN_PROGRESS" && Date.now() <= a.deadlineAt.getTime() + GRACE_MS;
}

export async function saveAnswer(attempt: Attempt, qid: string, optionId: string | null, flagged: boolean | undefined, ms: number | undefined, currentIndex?: number) {
  const items = attempt.items as unknown as AttemptItem[];
  const item = items.find((i) => i.q === qid);
  if (!item) throw new Error("Question not in this paper");
  if (optionId !== null && !item.o.includes(optionId)) throw new Error("Invalid option");
  // Atomic JSON merge in Postgres avoids lost updates from rapid concurrent saves.
  const patch = JSON.stringify({ [qid]: { a: optionId, f: !!flagged, t: Math.max(0, Math.min(ms ?? 0, 3_600_000)) } });
  await prisma.$executeRaw`UPDATE "Attempt" SET answers = answers || ${patch}::jsonb, "lastHeartbeatAt" = now(), "currentIndex" = COALESCE(${currentIndex ?? null}::int, "currentIndex") WHERE id = ${attempt.id} AND status = 'IN_PROGRESS'`;
}

export async function finalizeAttempt(attemptId: string, status: AttemptStatus, reason?: string) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt || attempt.status !== "IN_PROGRESS") return attempt;
    const items = attempt.items as unknown as AttemptItem[];
    const answers = (attempt.answers ?? {}) as AnswerMap;
    const qs = await tx.question.findMany({
      where: { id: { in: items.map((i) => i.q) } },
      select: { id: true, answer: true, difficulty: true, timesServed: true, timesCorrect: true, options: true, category: true },
    });
    const { assessment } = await tx.attempt.findUniqueOrThrow({ where: { id: attemptId }, select: { assessment: { select: { iqWeight: true, kind: true } } } });
    const dsa = assessment.kind === "DSA_LLD";
    const subjectIds = Array.from(new Set(items.map((i) => i.s).filter((s): s is string => !!s)));
    const subjects = dsa
      ? dsaSubjects(items)
      : subjectRulesFor(attempt.subjectRules as Record<string, SubjectRule> | null, await tx.subject.findMany({ where: { id: { in: subjectIds } }, select: { id: true, name: true, marksCorrect: true, marksWrong: true, passPercent: true } }));
    const r = scorePaper(items, answers, qs.map((q) => ({ ...q, options: q.options as unknown[] })), subjects);
    const hasSubjects = Object.keys(r.subjectScores).length > 0;
    if (r.correctIds.length) await tx.question.updateMany({ where: { id: { in: r.correctIds } }, data: { timesCorrect: { increment: 1 } } });
    if (dsa) {
      // Section scores and the total out of 100, all on the server (FR-6).
      const d = finishDsaScores(r.subjectScores);
      const correct = Object.values(d.sections).reduce((n, x) => n + x.correct, 0);
      return tx.attempt.update({
        where: { id: attemptId },
        data: {
          status,
          submittedAt: new Date(),
          correctCount: correct,
          accuracy: items.length ? correct / items.length : 0,
          subjectScores: d.sections as unknown as Prisma.InputJsonValue,
          combinedScore: d.total,
          certificateCode: randomBytes(6).toString("hex").toUpperCase(),
          terminationReason: reason ?? null,
        },
      });
    }
    return tx.attempt.update({
      where: { id: attemptId },
      data: {
        status,
        submittedAt: new Date(),
        correctCount: r.iqCorrect,
        accuracy: r.iqTotal ? r.iqCorrect / r.iqTotal : 0,
        ability: r.theta,
        iq: r.iq,
        normPercentile: r.normPercentile,
        categoryScores: r.categoryScores as unknown as Prisma.InputJsonValue,
        subjectScores: hasSubjects ? (r.subjectScores as unknown as Prisma.InputJsonValue) : undefined,
        combinedScore: hasSubjects ? combinedScore(r.normPercentile, overallSubjectPct(r.subjectScores), assessment.iqWeight) : undefined,
        certificateCode: randomBytes(6).toString("hex").toUpperCase(),
        terminationReason: reason ?? null,
      },
    });
  });
}

/** Auto-submit every attempt whose deadline has passed. Cheap; called from monitor + candidate pages. */
export async function sweepExpired() {
  const stale = await prisma.attempt.findMany({
    where: { status: "IN_PROGRESS", deadlineAt: { lt: new Date(Date.now() - GRACE_MS) } },
    select: { id: true },
    take: 200,
  });
  for (const s of stale) await finalizeAttempt(s.id, "AUTO_SUBMITTED", "Time expired");
  return stale.length;
}


export async function logEvent(attemptId: string, type: string, message?: string, snapshot?: string | null) {
  const rule = EVENT_RULES[type];
  if (!rule) throw new Error("Unknown event type");
  // shortcut: two near-simultaneous posts could both pass this check; the client sends it once per page load, so only reloads matter.
  const prior = ONCE_PER_ATTEMPT.has(type) ? await prisma.proctorEvent.count({ where: { attemptId, type } }) : 0;
  if (!shouldRecordEvent(type, prior)) return { ignored: true, terminated: false };
  // De-bounce repeated low-value events of the same type (10 s window, shared by every process)
  if (rule.severity !== "INFO" && rule.severity !== "HIGH" && !(await rateLimit(`evt:${attemptId}:${type}`, 1, 10_000))) return { ignored: true, terminated: false };

  const counts = rule.severity === "MEDIUM" || rule.severity === "HIGH";
  const { updated, tabSwitches } = await prisma.$transaction(async (tx) => {
    await tx.proctorEvent.create({ data: { attemptId, type, severity: rule.severity, message: message?.slice(0, 300) || rule.label, snapshot: snapshot ?? null } });
    // shortcut: concurrent posts from two processes can under-count by one; the next switch catches it (>=). Upgrade: re-count after commit if this matters.
    const tabSwitches = STRIKE_TYPES.has(type) ? await tx.proctorEvent.count({ where: { attemptId, type: { in: [...STRIKE_TYPES] } } }) : undefined;
    const include = { assessment: { select: { proctoring: true } } };
    if (!rule.penalty && !counts) return { updated: await tx.attempt.findUnique({ where: { id: attemptId }, include }), tabSwitches };
    const updated = await tx.attempt.update({
      where: { id: attemptId },
      data: {
        integrityScore: { decrement: rule.penalty },
        violationCount: counts ? { increment: 1 } : undefined,
      },
      include,
    });
    return { updated, tabSwitches };
  });
  if (!updated) return { ignored: false, terminated: false };
  if (updated.integrityScore < 0) await prisma.attempt.update({ where: { id: attemptId }, data: { integrityScore: 0 } });
  if (updated.status === "IN_PROGRESS" && tabSwitches !== undefined && tabSwitchOutcome(tabSwitches).terminate) {
    await finalizeAttempt(attemptId, "TERMINATED", `Left the test tab or split the screen ${TAB_SWITCH_LIMIT} times`);
    return { ignored: false, terminated: true };
  }
  const cfg = parseProctoring(updated.assessment.proctoring);
  if (updated.status === "IN_PROGRESS" && cfg.maxViolations > 0 && updated.violationCount >= cfg.maxViolations) {
    await finalizeAttempt(attemptId, "TERMINATED", `Exceeded ${cfg.maxViolations} proctoring violations`);
    return { ignored: false, terminated: true };
  }
  return { ignored: false, terminated: false, violations: updated.violationCount, integrity: Math.max(0, updated.integrityScore), tabSwitches, warning: tabSwitches === undefined ? null : tabSwitchOutcome(tabSwitches).warning };
}

/** Rankings for an assessment (optionally scoped to a college/batch/branch group). Ties share a rank. */
export async function rankings(assessmentId: string, filter: GroupFilter = {}, mayShow: Prisma.AttemptWhereInput = {}) {
  const rows = await prisma.attempt.findMany({
    where: { AND: [mayShow], assessmentId, replacedAt: null, status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] }, candidate: candidateWhere(filter) as Prisma.UserWhereInput },
    include: { candidate: { select: { id: true, name: true, email: true, loginId: true, rollNumber: true, department: true, batch: true, collegeId: true, college: { select: { name: true, code: true } }, jobRoles: { select: { role: { select: { name: true } } } } } } },
    orderBy: [{ ability: "desc" }, { correctCount: "desc" }, { submittedAt: "asc" }],
  });
  const a = await prisma.assessment.findUnique({ where: { id: assessmentId }, select: { subjectMix: true, iqWeight: true, kind: true } });
  const dsa = a?.kind === "DSA_LLD";
  const mixed = dsa || Object.keys((a?.subjectMix ?? {}) as object).length > 0;
  // FR-031a: recomputed from stored parts so a later iqWeight edit re-ranks old attempts. Old attempts without subjectScores fall back to IQ.
  // DSA + LLD: the stored total out of 100 (dsa-lld FR-6).
  const withCombined = rows.map((r) => ({ ...r, combined: dsa ? r.combinedScore : mixed ? combinedScore(r.normPercentile, overallSubjectPct(r.subjectScores as SubjectScores | null), a?.iqWeight ?? 50) : null }));
  if (mixed) withCombined.sort((x, y) => (y.combined ?? -1) - (x.combined ?? -1)); // stable: ties keep the DB order
  return rankRows(withCombined, (r) => (mixed ? Math.round((r.combined ?? -1) * 10) : Math.round((r.ability ?? -9) * 1000))).map((r) => {
    return { ...r, cohortPercentile: cohortPercentile(r.rank, rows.length), cohortSize: rows.length };
  });
}
