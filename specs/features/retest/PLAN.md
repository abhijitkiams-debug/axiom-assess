# PLAN: Re-test

Spec: specs/features/retest/SPEC.md (Approved 2026-12-10).

## Approach
- **Schema.** Attempt gains `round Int @default(1)` and `replacedAt DateTime?`. The unique key becomes
  (assessmentId, candidateId, round), with an index on (assessmentId, replacedAt). New `Retest { assessmentId, userId,
  openUntil, grantedById, updatedAt }`, unique per (assessmentId, userId).
- **"Current" attempt** means `replacedAt: null`. Every query that scores, ranks, certifies, counts or shows attempts to
  the student adds that filter. Admin history views (the student page, the attempt page) keep showing all attempts,
  labelled "Replaced by re-test".
- **Window.** `assessmentsForCandidate` loads the student's Retest. When `openUntil` is later than the test's `endsAt`,
  it raises `endsAt` to `openUntil` in that student's copy only, so `windowState`, the start check, the timer cap and
  the home page all work unchanged (FR-004, BR-004). It also exposes `retestUntil` for the "Re-test open until" line
  and for the "Your re-test closed on …" message.
- **Start.** A new attempt takes `round` = number of earlier attempts + 1. If two starts race, the fallback finds the
  current attempt.
- **Grant.** `allowRetest({ assessmentId, userIds, openUntil })` (Super Admin/HR):
  - It refuses a deadline outside (now, now + 30 days].
  - It skips IN_PROGRESS students and students the test is not set for.
  - For each remaining student, in one transaction: mark the current attempt `replacedAt = now`, upsert Retest
    (FR-006), and move a DSA + LLD student's variant to the next one (1→2→3→1).
  - One audit entry per grant.
- **UI.**
  - Results tab (hiring admins): a "Re-test" card lists Terminated, Invalidated, Finished and Did not start students,
    filterable by status, with checkboxes, the deadline (default now + 24 h) and "Allow re-test". It also lists
    granted re-tests that haven't been started yet.
  - Attempt page: an "Allow re-test" button for one student.
  - Student page: replaced attempts carry a "Replaced by re-test" badge.
  - Student home page: "Re-test open until …".

Ruling: bulk selection lives in its own "Re-test" card on the Results tab, not as checkboxes on the ranked table,
because the ranked table cannot list students who did not start (FR-002). Cost if wrong: one extra card to scroll to.

## Pure logic (tests/unit/retest.test.ts)
`parseRetestUntil(value, now)`, `nextVariant(v)`, `retestEndsAt(endsAt, openUntil)`.

## Rollback (review finding 1)
An older image runs `prisma db push` against a database that already has `Attempt.round` and `replacedAt`. That push
stops: dropping columns that hold data needs `--accept-data-loss`, and `set -e` exits. Before rolling back, run this
once against the database. Replaced attempts lose their history marker and students keep only their latest attempt.
```sql
DELETE FROM "Attempt" a USING "Attempt" b
  WHERE a."assessmentId" = b."assessmentId" AND a."candidateId" = b."candidateId" AND a."round" < b."round";
CREATE UNIQUE INDEX IF NOT EXISTS "Attempt_assessmentId_candidateId_key" ON "Attempt"("assessmentId", "candidateId");
DROP INDEX IF EXISTS "Attempt_assessmentId_candidateId_round_key";
DROP INDEX IF EXISTS "Attempt_assessmentId_replacedAt_idx";
ALTER TABLE "Attempt" DROP COLUMN IF EXISTS "round", DROP COLUMN IF EXISTS "replacedAt";
DROP TABLE IF EXISTS "Retest";
```
The DELETE removes the replaced attempts and their evidence. Take a backup first.

## Review rulings
- Ruling: the later deadline wins on a re-grant (spec edge case). An admin can't shorten a deadline; to end a re-test
  early, they wait for it or remove the student from the test. Cost if wrong: one extra action to undo a long grant.
- Ruling: moving the DSA variant changes the student's single variant, which also applies to other DSA tests they
  haven't started yet. Cost if wrong: those tests use the next variant too, which only matters if HR pinned one.
