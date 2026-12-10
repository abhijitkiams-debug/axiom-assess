/** Re-test rules (specs/features/retest). */
export const RETEST_RANGE_ERROR = "Pick a time between now and 30 days from now.";
const MAX_MS = 30 * 24 * 60 * 60_000;

export function parseRetestUntil(value: unknown, now = new Date()): { ok: Date } | { error: string } {
  const d = new Date(typeof value === "string" ? value : "");
  if (isNaN(d.getTime()) || d.getTime() <= now.getTime() || d.getTime() > now.getTime() + MAX_MS) return { error: RETEST_RANGE_ERROR };
  return { ok: d };
}

export const nextVariant = (v: number) => (v % 3) + 1;

/** A student's own end of the test window: the later of the test's end and their re-test deadline. */
export const retestEndsAt = (endsAt: Date, openUntil: Date | null | undefined) => (openUntil && openUntil > endsAt ? openUntil : endsAt);

/** Statuses a re-test can replace (FR-001); IN_PROGRESS is refused (BR-003). */
export const REPLACEABLE = ["SUBMITTED", "AUTO_SUBMITTED", "TERMINATED", "INVALIDATED"] as const;
