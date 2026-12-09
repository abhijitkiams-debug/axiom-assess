// Proctoring retention and delete-confirmation rules (specs/features/data-cleanup). Pure, no db.
export const RETENTION_DAYS = [7, 30, 60, 90, 180, 365] as const;

/** "off" or "" → null (keep forever); a listed number → that number; anything else → undefined (invalid). */
export function parseRetentionDays(v: string): number | null | undefined {
  if (v === "" || v === "off") return null;
  const n = Number(v);
  return (RETENTION_DAYS as readonly number[]).includes(n) ? n : undefined;
}

export const purgeCutoff = (days: number, now = new Date()) => new Date(now.getTime() - days * 86_400_000);

/** The admin typed the name exactly (outer spaces ignored). */
export const confirmMatches = (typed: string, expected: string) => expected.length > 0 && typed.trim() === expected;

/** What the admin types to confirm a bulk student delete (bulk-student-delete FR-003). */
export const bulkDeleteWord = (n: number) => `DELETE ${n}`;
