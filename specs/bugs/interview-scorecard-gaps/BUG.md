# BUG REPORT

Status: Done (2026-12-15)

## 1. Summary
Four gaps left from the interview-scheduling final review (specs/features/interview-scheduling/REVIEW.md, deferred minors):
1. An interviewer whose booking was cancelled can still open the student's earlier-round scorecards.
2. A scorecard submitted before the interview time marks it Done and hides Cancel.
3. A scorecard HR writes on an interviewer's behalf shows as the interviewer's.
4. The student's drive trail shows only the recommendation, not the ratings.

## 2. Steps to Reproduce
1. Book interviewer A for round 2, cancel it; A opens /console/interviews/<id> and still sees round 1 scorecards.
2. Book an interview for tomorrow; the interviewer submits a scorecard today; Cancel disappears.
3. HR fills the scorecard; it reads as the interviewer's.
4. Open the student's page: the trail says only "Interviewer: Hire".

## 3. Expected vs Actual
1. A cancelled interviewer loses access to that student's scorecards.
2. The scorecard opens once the interview's start time has passed; until then the booking can still be cancelled or moved.
3. A scorecard shows who wrote it ("Written by <name>").
4. The trail shows the recommendation and the average rating, e.g. "Interviewer: Hire · 4.2 / 5".

## 4. Environment
All.

## 5. Impact and Severity
Low (1 is a small access leak to staff only).

## 6. Root Cause
1. `canSeeScorecard` counts every booking of the student, including CANCELLED ones.
2. `canEditScorecard` and the save action do not check `startsAt`.
3. `Scorecard` has no author field.
4. The trail renders only `recommendation`.

## 7. Fix
1. Ignore CANCELLED bookings in `canSeeScorecard`.
2. `canEditScorecard` and the save action require `startsAt <= now`; the form says "Opens at <time>" before that.
3. Add `Scorecard.authorId String?` (additive), set on save; show "Written by <name>" when it differs from the interviewer. Old scorecards show no line.
4. Trail adds the average of the ratings.

## 8. Regression Test
tests/unit/interviews.test.ts gains cases for 1 and 2 (pure helpers) and the average for 4.

## 9. Verification
typecheck, lint, build pass; `node --import tsx --test "tests/**/*.test.ts"` 364/364 (2026-12-15).
