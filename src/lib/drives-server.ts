import "server-only";
import type { AttemptStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { rankings } from "@/lib/engine/attempt";
import { admitted, collegeComparison, noteFor, progress, rankLeaderboard, resultChanged, stops, type Decision, type RoundKind } from "@/lib/drives";

/** One ranking per test, shared across the boards of one request (trailFor loads several drives). */
type RankCache = Map<string, ReturnType<typeof rankings>>;

export type BoardCell = {
  admitted: boolean;
  decision?: Decision;
  note?: string;
  score?: number | null; // the test's results-page score (combined, DSA total, or IQ)
  percentile?: number | null; // cohort percentile within that test
  status?: AttemptStatus; // latest attempt on the round's test, if any
  changed?: boolean; // §8: the current attempt is not the one the decision was made on
};
export type BoardStudent = {
  userId: string; name: string; rollNumber: string | null; loginId: string | null; collegeId: string | null; collegeName: string; department: string | null; batch: string | null;
  inRound1: boolean; cells: BoardCell[]; reached: number; selected: boolean; stopped: boolean;
};
export type BoardRound = {
  id: string; order: number; title: string; kind: RoundKind; shareToken: string | null; assessmentId: string | null;
  assessment: { id: string; title: string; published: boolean; startsAt: Date; endsAt: Date } | null;
};

/** A drive's rounds with every student's admission, decision and score per round (spec §6, §6a). `scope` limits to one college. */
export async function loadBoard(driveId: string, scope?: string, rankCache: RankCache = new Map()) {
  const drive = await prisma.drive.findUnique({
    where: { id: driveId },
    include: {
      role: { select: { id: true, name: true } },
      colleges: { include: { college: { select: { id: true, name: true, code: true } } } },
      rounds: { orderBy: { order: "asc" }, include: { assessment: { select: { id: true, title: true, published: true, startsAt: true, endsAt: true } } } },
    },
  });
  if (!drive) return null;
  if (scope && !drive.colleges.some((c) => c.collegeId === scope)) return null;
  const rounds: BoardRound[] = drive.rounds.map((r) => ({ id: r.id, order: r.order, title: r.title, kind: r.kind, shareToken: r.shareToken, assessmentId: r.assessmentId, assessment: r.assessment }));
  const roundIds = rounds.map((r) => r.id);
  const collegeIds = drive.colleges.map((c) => c.collegeId).filter((id) => !scope || id === scope);

  // Population: students admitted to round 1 now, plus anyone with a decision (history survives role or college changes).
  const decisions = await prisma.roundDecision.findMany({ where: { roundId: { in: roundIds }, ...(scope ? { user: { collegeId: scope } } : {}) } });
  const users = await prisma.user.findMany({
    where: {
      role: "CANDIDATE",
      OR: [
        { collegeId: { in: collegeIds }, jobRoles: { some: { roleId: drive.roleId } } },
        { id: { in: [...new Set(decisions.map((d) => d.userId))] } },
      ],
      ...(scope ? { collegeId: scope } : {}),
    },
    select: { id: true, name: true, rollNumber: true, loginId: true, collegeId: true, department: true, batch: true, college: { select: { name: true } }, jobRoles: { where: { roleId: drive.roleId }, select: { roleId: true } } },
    orderBy: { name: "asc" },
  });
  const ids = users.map((u) => u.id);

  // Per test round: score + percentile from the results ranking, and the latest attempt status for everyone else.
  const scores = new Map<string, Map<string, { score: number | null; percentile: number }>>();
  const statuses = new Map<string, Map<string, { status: AttemptStatus; submittedAt: Date | null }>>();
  await Promise.all(rounds.map(async (r) => {
    if (r.kind !== "TEST" || !r.assessment) return;
    const aid = r.assessment.id;
    if (!rankCache.has(aid)) rankCache.set(aid, rankings(aid));
    const [rank, at] = await Promise.all([
      rankCache.get(aid)!,
      prisma.attempt.findMany({ where: { assessmentId: aid, candidateId: { in: ids }, replacedAt: null }, select: { candidateId: true, status: true, submittedAt: true } }),
    ]);
    scores.set(r.id, new Map(rank.map((x) => [x.candidateId, { score: x.combined ?? x.iq ?? null, percentile: x.cohortPercentile }])));
    statuses.set(r.id, new Map(at.map((a) => [a.candidateId, { status: a.status, submittedAt: a.submittedAt }])));
  }));

  const mineBy = new Map<string, Map<string, { decision: Decision; note: string; decidedAt: Date }>>();
  for (const d of decisions) {
    const m = mineBy.get(d.userId) ?? new Map<string, { decision: Decision; note: string; decidedAt: Date }>();
    m.set(d.roundId, { decision: d.decision as Decision, note: d.note, decidedAt: d.decidedAt });
    mineBy.set(d.userId, m);
  }
  const collegeSet = new Set(drive.colleges.map((c) => c.collegeId));
  const students: BoardStudent[] = users.map((u) => {
    const mine = mineBy.get(u.id) ?? new Map<string, { decision: Decision; note: string; decidedAt: Date }>();
    const just = new Map([...mine].map(([k, v]) => [k, v.decision]));
    const inRound1 = !!u.collegeId && collegeSet.has(u.collegeId) && u.jobRoles.length > 0;
    const adm = admitted(rounds, inRound1, just);
    const cells: BoardCell[] = rounds.map((r, i) => {
      const s = scores.get(r.id)?.get(u.id);
      const at = statuses.get(r.id)?.get(u.id);
      const d = mine.get(r.id);
      return { admitted: adm[i], decision: d?.decision, note: noteFor(d?.note, scope), score: s?.score, percentile: s?.percentile, status: at?.status, changed: r.kind === "TEST" && resultChanged({ decision: d?.decision, decidedAt: d?.decidedAt, status: at?.status, submittedAt: at?.submittedAt }) };
    });
    const p = progress(rounds, inRound1, just);
    return {
      userId: u.id, name: u.name, rollNumber: u.rollNumber, loginId: u.loginId, collegeId: u.collegeId, collegeName: u.college?.name ?? "—", department: u.department, batch: u.batch,
      inRound1, cells, reached: p.reached, selected: p.selected, stopped: p.reached >= 0 && stops(cells[p.reached]?.decision),
    };
  });
  return { drive, rounds, students };
}

export type Board = NonNullable<Awaited<ReturnType<typeof loadBoard>>>;

const FINISHED: AttemptStatus[] = ["SUBMITTED", "AUTO_SUBMITTED"];
export const finished = (s?: AttemptStatus) => !!s && FINISHED.includes(s);

export function leaderboard(b: Board) {
  return rankLeaderboard(
    b.students
      .filter((s) => s.reached >= 0)
      .map((s) => ({ ...s, college: s.collegeName, percentiles: s.cells.filter((c) => typeof c.percentile === "number").map((c) => c.percentile!) })),
  );
}

export function comparison(b: Board) {
  const first = b.rounds[0];
  return collegeComparison(
    b.students.map((s) => ({
      collegeName: s.collegeName,
      inRound1: s.inRound1, // §6a: eligible = holds the role at a drive college now
      sat1: first?.kind === "TEST" ? finished(s.cells[0]?.status) : !!s.cells[0]?.decision,
      cleared: s.cells.map((c) => c.decision === "SHORTLISTED" || c.decision === "PASS"),
      selected: s.selected,
      r1Score: s.cells[0]?.score ?? null,
    })),
    b.rounds.length,
  );
}

/** A student's trail across every drive they appear in (student page "Drives" card). */
export async function trailFor(userId: string, scope?: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { collegeId: true, jobRoles: { select: { roleId: true } } } });
  if (!u) return [];
  const drives = await prisma.drive.findMany({
    where: {
      OR: [
        ...(u.collegeId && u.jobRoles.length ? [{ roleId: { in: u.jobRoles.map((r) => r.roleId) }, colleges: { some: { collegeId: u.collegeId } } }] : []),
        { rounds: { some: { decisions: { some: { userId } } } } },
      ],
      ...(scope ? { colleges: { some: { collegeId: scope } } } : {}),
    },
    select: { id: true },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const out = [];
  const cache: RankCache = new Map();
  for (const d of drives) {
    const b = await loadBoard(d.id, scope, cache);
    const s = b?.students.find((x) => x.userId === userId);
    if (b && s) out.push({ drive: { id: b.drive.id, title: b.drive.title, role: b.drive.role.name }, rounds: b.rounds, student: s });
  }
  return out;
}
