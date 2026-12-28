/** How an opening is going (FR-B5, FR-B6). Everything is counted from the rows the list shows, so a number and its list can't differ (AC-B3). */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { filterFrom, matching, stepSql } from "./applicants";
import type { Reason } from "./state";

/** `step` is what the list's address carries; "" is everyone. `by`: the same by source. */
export type Step = { step: string; label: string; total: number; by: Record<string, number> };

export async function stepsOf(openingId: string): Promise<{ step: string; label: string }[]> {
  const rounds = await prisma.driveRound.findMany({ where: { drive: { opening: { id: openingId } } }, orderBy: { order: "asc" }, select: { id: true, title: true } });
  return [{ step: "", label: "Applied" }, { step: "moved", label: "Moved forward" }, ...rounds.map((r) => ({ step: `round:${r.id}`, label: `Passed ${r.title}` })),
    { step: "offered", label: "Offered" }, { step: "accepted", label: "Accepted" }, { step: "joined", label: "Joined" }];
}

/** `days`: from the job first opening to a person's first yes; the middle one of those who said yes. */
export async function numbersFor(openingId: string): Promise<{ steps: Step[]; sources: string[]; reasons: { reason: Reason; n: number }[]; days: { median: number; people: number } | null }> {
  const everyone = matching(filterFrom(openingId, {}));
  const steps = await stepsOf(openingId);
  const [counts, reasons, [days]] = await Promise.all([
    prisma.$queryRaw<{ source: string; n: number[] }[]>`SELECT a."source", ARRAY[${Prisma.join(steps.map((s) => Prisma.sql`count(*) FILTER (WHERE ${stepSql(s.step)})::int`))}] AS n FROM (${everyone}) a GROUP BY a."source" ORDER BY a."source"`,
    prisma.$queryRaw<{ reason: Reason; n: number }[]>`SELECT a."reason", count(*)::int AS n FROM (${everyone}) a WHERE a."reason" IS NOT NULL GROUP BY a."reason" ORDER BY n DESC, a."reason"`,
    prisma.$queryRaw<{ median: number | null; people: number }[]>`SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY t.days)::int AS median, count(*)::int AS people FROM (
      SELECT floor(extract(epoch FROM min(v."answeredAt") - min(p."openedAt")) / 86400) AS days
      FROM (${everyone}) a JOIN "Opening" p ON p."id" = a."openingId" JOIN "Offer" f ON f."driveId" = p."driveId" AND f."candidateId" = a."userId"
      JOIN "OfferVersion" v ON v."offerId" = f."id" AND v."answer" IN ('ACCEPTED', 'PAPER') GROUP BY a."id") t`,
  ]);
  return {
    steps: steps.map((s, i) => ({ ...s, total: counts.reduce((sum, c) => sum + c.n[i], 0), by: Object.fromEntries(counts.map((c) => [c.source, c.n[i]])) })),
    sources: counts.map((c) => c.source), reasons, days: days.people ? { median: days.median ?? 0, people: days.people } : null,
  };
}
