/** Every move of one applicant, oldest first, read from the log (hiring-plan FR-A8). For HR only: it holds scores. */
import { prisma } from "../db";
import { advances, type Decision } from "../drives";
import { REC_LABEL, type Recommendation } from "../interviews";
import { isReason, REASONS } from "../openings/state";
import { PLAN } from "./rules";

const MOVES = ["create", "move", "decide", "stop", "back", "withdraw", "pause", "goOn", "keep-yes", "keep-no"].map((a) => `application.${a}`);
type Meta = { roundId?: string; decision?: Decision | "PENDING"; reason?: string; paused?: boolean; byHand?: boolean; waited?: string; keptFrom?: string; rule?: { score?: number; mark?: number; interview?: Recommendation; lowest?: number } };
export type Step = { id: string; at: Date; what: string; by: string };

const because = (r: Meta["rule"]) =>
  !r ? "By the plan" : r.interview ? `By the plan: ${REC_LABEL[r.interview]}, lowest rating ${r.lowest}` : `By the plan: ${r.score}, pass mark ${r.mark}`;

export async function trailOf(applicationId: string): Promise<Step[]> {
  const [log, a] = await Promise.all([
    prisma.auditLog.findMany({ where: { entity: "application", entityId: applicationId, action: { in: MOVES } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 200 }),
    prisma.application.findUnique({ where: { id: applicationId }, select: { opening: { select: { drive: { select: { rounds: { orderBy: { order: "asc" }, select: { id: true, title: true } } } } } } } }),
  ]);
  const rounds = a?.opening.drive.rounds ?? [];
  const names = new Map((await prisma.user.findMany({ where: { id: { in: log.flatMap((l) => l.actorId ?? []) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return log.map((l) => {
    const m = (l.meta ?? {}) as Meta;
    const i = rounds.findIndex((r) => r.id === m.roundId);
    const here = rounds[i]?.title ?? "a round that was removed";
    const why = isReason(m.reason) ? `: ${REASONS[m.reason]}` : "";
    const what = (() => {
      switch (l.action) {
        case "application.create": return m.keptFrom ? "Added, kept from another job" : m.byHand || m.waited ? "Added" : "Applied";
        case "application.keep-yes": return "Said yes to being kept for another job";
        case "application.keep-no": return "Took back their yes to being kept";
        case "application.move": return `Into ${rounds[0]?.title ?? "the rounds"}`;
        case "application.stop": return `Turned down${m.roundId ? ` at ${here}` : ""}${why}`;
        case "application.back": return "Brought back";
        case "application.withdraw": return "Withdrew";
        case "application.pause": return "The plan is paused for them";
        case "application.goOn": return "The plan may go on";
      }
      if (m.decision && m.decision !== "PENDING" && advances(m.decision)) return `From ${here} to ${rounds[i + 1] && i >= 0 ? rounds[i + 1].title : "selected"}`;
      return `Back to ${here}${m.paused ? ". The plan is paused for them" : ""}`;
    })();
    const by = l.actorId === PLAN ? because(m.rule) : l.actorId ? names.get(l.actorId) ?? "Someone who has left" : "They did";
    return { id: l.id, at: l.createdAt, what, by };
  });
}
