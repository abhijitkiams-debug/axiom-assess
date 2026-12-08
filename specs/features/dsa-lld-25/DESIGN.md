# DESIGN: DSA + LLD, 25 medium questions

Spec: SPEC.md (Approved 2026-12-08).

## Data
- `Assessment.dsaCount Int @default(20)`: new column, the DSA questions on a DSA + LLD paper (0–25); LLD = 25 − dsaCount.
  The default makes every existing assessment switch to 20 + 5 (FR-006) with no data script.
- `Assessment.perSection` stays in the schema but is no longer read. Dropping it with `db push` would need
  `--accept-data-loss`, so it is left as debt (TECH_DEBT.md).

## Rules (src/lib/engine/dsa.ts, pure)
- `DSA_PAPER_SIZE = 25`, `DSA_POINTS = 4`.
- `paperSections(dsaCount)` → `[{ key: "MEDIUM_DSA", n: dsaCount }, { key: "LLD", n: 25 − dsaCount }]`, dropping n = 0.
- `DSA_SECTIONS` loses its fixed `points`; it stays the bank's taxonomy (Medium DSA, Hard DSA, LLD), so old
  results and the Question Bank still label Hard DSA.
- `dsaSubjects`: 4 marks per correct answer. `finishDsaScores`: section cap = its max (4 × count), total ≤ 100.

## Server
- `assembleDsaPaper(variant, dsaCount)` and `dsaShortfall(dsaCount)` walk `paperSections`.
- `startOrResume` passes `a.dsaCount`. Timer and auto-submit: unchanged (already deadline-based).
- `saveAssessment`: reads `dsaCount` (whole number 0–25), sets the question count to 25, locks it once started.

## UI (existing look)
- AssessmentForm: "DSA questions" (0–25) and a live line "LLD questions: 25 − N · 25 questions · 4 points each · 100 points".
  Duration default stays 30.
- Assessment page summary, the test-room section label and the DSA question page drop fixed points for "4 points each".

## Bank
- New medium families in `src/lib/bank/dsa/medium-extra.ts`: strings (first unique character, longest substring without
  repeats) and graphs (BFS order, connected components). They are built as their own block of 1,000 (code tag `MEDX`,
  section MEDIUM_DSA, difficulty 3), so the existing 3,000 codes and contents do not change.
- The seed stays insert-only. Its skip check compares against the full bank size, so live gains the 1,000 on the next deploy.
