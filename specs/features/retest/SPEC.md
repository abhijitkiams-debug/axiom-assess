# FEATURE SPECIFICATION

Status: Done (shipped 2026-12-10)

## 1. Feature Name
Re-test

## 2. Problem
Each student gets one attempt per test. A student whose test was terminated for violations (or invalidated after
review), or who could not take it at all (missed the window, network or device failure), has no way back: the app
says "You've already taken this test" or "This test has closed". Today the only fix is deleting the student.

## 3. User Story
As a Super Admin or HR, I want to allow a student a re-test with its own deadline, so that a student who was cut
off or never got to sit the test can take it again, while I keep the record of what happened the first time.

## 4. Scope
### In Scope
- "Allow re-test" for one student: on the student's attempt page, and on the test's results for students who never started.
- Bulk: select students in the test's results (including "Did not start" and "Terminated") and allow a re-test for all of them.
- The admin sets "Re-test open until" (default: 24 hours from now; must be in the future, at most 30 days).
- The student sees the test on their home page again with "Re-test open until <time>" and can start it until then,
  even if the test's own window has closed. The duration stays the test's duration, cut short by the re-test deadline as normal.
- The old attempt is kept as history: its answers, score and proctoring evidence stay visible to admins, labelled
  "Replaced by re-test". It no longer counts in results, rankings, the CSV export, certificates or the student's own results.
- A new paper is drawn as for any start. For DSA + LLD the student's variant moves to the next one, so they get different questions.
- Who: Super Admin and HR. Server refuses everyone else.
- Audit entry per grant: actor, test, student ids, deadline.
### Out of Scope
- Students asking for a re-test themselves.
- Re-tests for a student mid-test (IN_PROGRESS): refused, as with delete.
- Limits on how many re-tests one student can get (admins decide case by case).
- Emailing the student (admins tell them, or use the existing credentials email).

## 5. Functional Requirements
FR-001: Super Admin and HR see "Allow re-test" on an attempt page (status SUBMITTED, AUTO_SUBMITTED, TERMINATED or INVALIDATED) and on the test's results page.
FR-002: The results page lists students assigned to the test who never started, as "Did not start", so they can be selected.
FR-003: Granting a re-test marks the student's current attempt (if any) as replaced, and records a re-test deadline for that student and test.
FR-004: The student can start the test until the re-test deadline, regardless of the test's own window; once started, the normal timer and proctoring apply.
FR-005: Replaced attempts are excluded from results, rankings, CSV export, certificates and the student's results, and shown to admins under "Earlier attempts" on the student's page.
FR-006: Granting again before the student starts only moves the deadline. Granting again after the re-test was taken replaces that attempt too.
FR-007: DSA + LLD: on grant, the student's variant moves to the next one (1→2→3→1).
FR-008: One audit entry per grant (single or bulk).

## 6. Business Rules
BR-001: A re-test never deletes data; the first attempt's evidence stays.
BR-002: Only the latest attempt per student per test counts.
BR-003: A student mid-test cannot be given a re-test.
BR-004: The re-test deadline is per student and per test; it does not change the test for anyone else.

## 7. User Journey
1. HR opens the "Aptitude Dec" results, filters status "Terminated", selects 6 students and 2 "Did not start".
2. HR clicks "Allow re-test", keeps the default deadline (tomorrow 5 pm), confirms.
3. The 8 students sign in, see "Re-test open until 10 Dec, 5:00 pm", and take the test. Their new scores replace the old ones in results.

## 8. Edge Cases
- Deadline in the past or over 30 days: "Pick a time between now and 30 days from now."
- Student was removed from the test's groups after the grant: they can't start ("This test isn't set for you").
- Student starts the re-test 10 minutes before its deadline: the attempt ends at the deadline (same rule as the test window).
- Test archived or unpublished: re-test can't be started until it is published again.
- Two admins grant at once: the later deadline wins; the attempt is replaced only once.
- Results already published: the student sees the new result once they finish; the replaced one is hidden from them.

## 9. Data Requirements
Schema change (via `db push`, recorded in docs/DATA_MODEL.md):
- Attempt: `replacedAt DateTime?`; the one-attempt-per-test rule becomes one *current* attempt per test
  (unique key gains a `round Int @default(1)`).
- New `Retest` record: assessment, student, open until, granted by, created at (unique per assessment and student).

## 10. API Requirements
Server actions: `allowRetest({ assessmentId, userIds, openUntil })` → `{ ok, granted, skipped }` or `{ error }`.

## 11. Acceptance Criteria
AC-001: A terminated student given a re-test can start and finish the test after the test window has closed, before the re-test deadline.
AC-002: After the deadline they can't start ("Your re-test closed on …").
AC-003: Results, rankings, CSV and certificates show only the new attempt; the old one shows as "Replaced by re-test" to admins with its evidence.
AC-004: A student who never started can be selected under "Did not start" and given a re-test.
AC-005: A DSA + LLD re-test uses a different variant.
AC-006: College Admins and other roles can't see or call it.
AC-007: A student mid-test is skipped and reported.
AC-008: Type check, lint, unit tests and build pass; existing start, resume and results behaviour is unchanged for students without a re-test.

## 12. Non-Functional Requirements
- Security: server-side role check; entry in docs/SECURITY_REVIEW.md.
- Performance: results and start queries stay indexed (replacedAt filter, Retest unique key).

## 13. Dependencies
dsa-lld (variants), data-cleanup (attempt evidence), bulk-student-delete (bulk selection pattern).

## Decisions (from the owner, 2026-12-10)
- Old attempt: kept as history. Window: admin picks a deadline. Who: Super Admin and HR. Where: single and bulk.
