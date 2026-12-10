/** hiring-drives Parts 2-4: pure rules for rounds, leaderboard and college comparison (spec §6, §6a). */
export type RoundKind = "TEST" | "INTERVIEW";
export type Decision = "SHORTLISTED" | "NOT_SHORTLISTED" | "PASS" | "FAIL";
export type RoundRef = { id: string; order: number; kind: RoundKind; assessmentId: string | null };

export const advances = (d: Decision | undefined) => d === "SHORTLISTED" || d === "PASS";
export const stops = (d: Decision | undefined) => d === "NOT_SHORTLISTED" || d === "FAIL";
export const decisionsFor = (kind: RoundKind): Decision[] => (kind === "TEST" ? ["SHORTLISTED", "NOT_SHORTLISTED"] : ["PASS", "FAIL"]);
export const DECISION_LABEL: Record<Decision, string> = { SHORTLISTED: "Shortlisted", NOT_SHORTLISTED: "Not shortlisted", PASS: "Pass", FAIL: "Fail" };

const sorted = (rounds: RoundRef[]) => [...rounds].sort((a, b) => a.order - b.order);

/** Is the student admitted to each round? Round 1 by college + role; round n by an advancing decision in round n-1. */
export function admitted(rounds: RoundRef[], inRound1: boolean, mine: Map<string, Decision>): boolean[] {
  const r = sorted(rounds);
  const out: boolean[] = [];
  // Chained: round n needs admission to round n-1 and an advancing decision there, so a reversed decision closes every later round.
  r.forEach((_, i) => out.push(i === 0 ? inRound1 || mine.has(r[0].id) : out[i - 1] && advances(mine.get(r[i - 1].id))));
  return out;
}

/** Test ids this student may open through one running drive. */
export function openRoundTests(rounds: RoundRef[], inRound1: boolean, mine: Map<string, Decision>): string[] {
  const r = sorted(rounds);
  const a = admitted(r, inRound1, mine);
  return r.filter((x, i) => a[i] && x.kind === "TEST" && x.assessmentId).map((x) => x.assessmentId!);
}

/** Furthest round admitted (0-based, -1 = none) and whether the last round was passed (Selected). */
export function progress(rounds: RoundRef[], inRound1: boolean, mine: Map<string, Decision>): { reached: number; selected: boolean } {
  const r = sorted(rounds);
  const reached = admitted(r, inRound1, mine).lastIndexOf(true);
  return { reached, selected: r.length > 0 && reached === r.length - 1 && advances(mine.get(r[r.length - 1].id)) };
}

export type LbInput = { userId: string; name: string; college: string; reached: number; selected: boolean; stopped: boolean; percentiles: number[] };
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

/** Selected first, then furthest round; inside a round, stopped (Not shortlisted / Fail) after the rest; then average percentile, then name. */
export function rankLeaderboard<T extends LbInput>(rows: T[]): (T & { rank: number; avgPercentile: number | null })[] {
  const out = rows.map((r) => ({ ...r, avgPercentile: avg(r.percentiles) }));
  const cmp = (a: (typeof out)[number], b: (typeof out)[number]) =>
    Number(b.selected) - Number(a.selected) || b.reached - a.reached || Number(a.stopped) - Number(b.stopped) || (b.avgPercentile ?? -1) - (a.avgPercentile ?? -1);
  out.sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name));
  let rank = 0;
  return out.map((r, i) => ({ ...r, rank: i > 0 && cmp(out[i - 1], r) === 0 ? rank : (rank = i + 1) }));
}

export type CmpInput = { collegeName: string; inRound1: boolean; sat1: boolean; cleared: boolean[]; selected: boolean; r1Score?: number | null };
export type CmpRow = { college: string; eligible: number; sat1: number; cleared: number[]; selected: number; avgR1: number | null };

export function collegeComparison(rows: CmpInput[], roundCount: number): CmpRow[] {
  const by = new Map<string, { row: CmpRow; scores: number[] }>();
  for (const r of rows) {
    const g = by.get(r.collegeName) ?? { row: { college: r.collegeName, eligible: 0, sat1: 0, cleared: Array<number>(roundCount).fill(0), selected: 0, avgR1: null }, scores: [] };
    if (r.inRound1) g.row.eligible++;
    if (r.sat1) g.row.sat1++;
    r.cleared.forEach((c, i) => { if (c && i < roundCount) g.row.cleared[i]++; });
    if (r.selected) g.row.selected++;
    if (typeof r.r1Score === "number") g.scores.push(r.r1Score);
    by.set(r.collegeName, g);
  }
  return [...by.values()].map(({ row, scores }) => ({ ...row, avgR1: avg(scores) })).sort((a, b) => a.college.localeCompare(b.college));
}

export const DRIVE_TONE = { DRAFT: "gray", RUNNING: "green", CLOSED: "dark" } as const;
