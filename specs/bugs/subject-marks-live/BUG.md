# BUG REPORT

Status: Done (2026-12-15)

## 1. Summary
Editing a subject's marking (marks per correct, marks per wrong, pass %) while a test is live scores students differently depending on when they submit.

## 2. Steps to Reproduce
1. Start a mixed test with a subject at +1 / 0.
2. Mid-test, change the subject to +4 / -1.
3. Students who submit before and after the edit are scored on different rules.

## 3. Expected vs Actual
- **Expected:** every attempt is scored on the rules in force when it started.
- **Actual:** rules are read at submit time.

## 4. Environment
All.

## 5. Impact and Severity
Medium: unfair results if HR edits marks during a live test.

## 6. Root Cause
`src/lib/engine/attempt.ts` (line ~182) reads `marksCorrect`, `marksWrong`, `passPercent` from the Subject table when the attempt is finalized.

## 7. Fix
Add `Attempt.subjectRules Json?` (additive). Save the rules for the attempt's subjects when the attempt starts; finalize uses them when present and falls back to the live row for attempts started before this change.

## 8. Regression Test
tests/regression/subject-marks-snapshot.test.ts: the scoring rules chosen for an attempt with a snapshot ignore a later edit; without one they use the live row.

## 9. Verification
typecheck, lint, build pass; `node --import tsx --test "tests/**/*.test.ts"` 364/364 (2026-12-15).
