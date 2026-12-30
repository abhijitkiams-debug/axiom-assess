/** When the hiring plan is sure (hiring-plan DESIGN section 3). Pure. Everything asks here: the moves, HR's list, the hold. None of it can turn anyone down. */
import type { RoundKind } from "../drives";
import type { Recommendation } from "../interviews";

/** What a round is set to. `moves`: PLAN, people move on by themselves; null, HR decides. */
export type RoundSettings = { mark: number | null; minutes: number | null; interviewerIds: string[]; proof: boolean; days: number | null; moves: "PLAN" | null };
export type RoundPlan = RoundSettings & { title: string; kind: RoundKind; assessmentId: string | null; criteria: string[] };

/** `first`: round 1 of a job, where the same setting also takes in whoever applies. */
export function willHappen(r: { kind: RoundKind; mark: number | null; moves: string | null }, last: boolean, first = false): string {
  if (!r.moves) return "HR decides who goes on.";
  const then = last ? "people are selected by themselves" : "people go to the next round by themselves";
  return (first ? "Whoever applies enters this round by themselves. " : "") + (r.kind === "TEST" ? `At ${r.mark} or more, ${then}.` : `If the interviewer says Hire and no rating is under ${LOWEST}, ${then}.`);
}

/** Who signs what the plan does, where a person's id would stand. */
export const PLAN = "plan";

/** Someone's current attempt at a round's test. `warnings`: its medium and high ones. `purged`: the recordings were deleted, so they can't be looked at any more. */
export type Sat = { status: string; score: number | null; warnings: ("PENDING" | "CONFIRMED" | "DISMISSED")[]; purged: boolean };
export type Verdict = "move" | "below" | "warning" | "unfinished";

const FINISHED = ["SUBMITTED", "AUTO_SUBMITTED"]; // time that ran out counts

export function verdict(a: Sat | null, mark: number): Verdict {
  if (!a || !FINISHED.includes(a.status) || a.score === null) return "unfinished";
  if (a.score < mark) return "below";
  return a.purged || a.warnings.some((w) => w !== "DISMISSED") ? "warning" : "move";
}

/** The plan moved them, and wouldn't now (FR-A5). Recordings are deleted for everyone after a while, which holds nobody. */
export const held = (a: Sat | null, mark: number) => verdict(a && { ...a, purged: false }, mark) !== "move";

const LOWEST = 3;
/** `ask`: a person decides. */
export function interviewSays(s: { recommendation: Recommendation; ratings: Record<string, number> } | null): "move" | "ask" | "none" {
  if (!s) return "none";
  const r = Object.values(s.ratings);
  return s.recommendation === "HIRE" && r.length > 0 && r.every((n) => n >= LOWEST) ? "move" : "ask";
}
