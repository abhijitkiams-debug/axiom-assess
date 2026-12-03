import { z } from "zod";

/** FR-016: a subject's name and its own scoring. */
export const SubjectInput = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500),
  marksCorrect: z.number().gt(0).max(100),
  marksWrong: z.number().min(0).max(100),
  passPercent: z.number().min(0).max(100).nullable(),
});
export type SubjectInput = z.infer<typeof SubjectInput>;

/** FR-023: subject drafting request. Requirements are free text from HR: capped, and sent only in the user message. */
export const SubjectDraftRequest = z.object({
  subjectId: z.string().min(1),
  count: z.number().int().min(1).max(20),
  difficulty: z.number().int().min(1).max(5),
  requirements: z.string().trim().max(2000),
});

/** Total questions a candidate sees: the IQ count plus every subject count. */
export function totalQuestions(iqCount: number, subjectMix: unknown): number {
  const m = (subjectMix ?? {}) as Record<string, number>;
  return iqCount + Object.values(m).reduce((a, n) => a + (Number(n) || 0), 0);
}

/** "10 IQ + 10 subject" for mixed tests; just the total for IQ-only tests. */
export function questionBreakdown(iqCount: number, subjectMix: unknown): string {
  const sub = totalQuestions(0, subjectMix);
  return sub > 0 ? `${iqCount} IQ + ${sub} subject` : String(iqCount);
}

/** Key-order-insensitive equality of two flat count maps (jsonb reorders keys). */
export function sameMix(a: unknown, b: unknown): boolean {
  const x = Object.entries((a ?? {}) as Record<string, number>).sort(([p], [q]) => p.localeCompare(q));
  const y = Object.entries((b ?? {}) as Record<string, number>).sort(([p], [q]) => p.localeCompare(q));
  return JSON.stringify(x) === JSON.stringify(y);
}

/** IQ question count rule: 0 only when subjects exist; otherwise a whole number 5..200. */
export function iqCountOk(n: number, hasSubjects: boolean): boolean {
  if (!Number.isInteger(n)) return false;
  return (hasSubjects && n === 0) || (n >= 5 && n <= 200);
}
