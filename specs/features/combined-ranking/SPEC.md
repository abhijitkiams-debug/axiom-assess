# FEATURE SPECIFICATION

Status: Done (shipped 2026-12-10, rank by percentile)
<!-- Set to "Status: Approved" only after the human approves this spec.
     Code edits are blocked until then. Set "Status: Done" when shipped. -->

## 1. Feature Name
Combined ranking across colleges (several tests, one list)

## 2. Problem
Each college takes its own test (NIT Patna, NIT Delhi, MNNIT ... are separate tests). Rankings exist only inside one
test, so HR cannot see one list of the best students across colleges. Drives don't help: a drive round is one test.

## 3. User Story
As Super Admin or HR,
I want to pick several tests and see one ranked list of everyone who took them,
So that I can shortlist the best students across all colleges together.

## 4. Scope
### In Scope
- Results & Rankings page: a "Combined ranking" card. HR ticks two or more tests and clicks "Rank together".
- One list: Rank, Name, College, Roll, Branch, Batch, Roles, Test, Score, Percentile in own test, Test takers.
- Filters on the list: College, Branch, Batch, Role (same as a test's results).
- CSV export of the same list and filters.
### Out of Scope
- Saving a combination, sharing it by link, shortlisting from it (drives do that).
- Mixing a DSA + LLD test with aptitude tests is allowed but not adjusted for difficulty.
- College Admins (they only see their own college, so a cross-college list doesn't apply).

## 5. Functional Requirements
FR-001: The list holds each student's current finished attempt (Submitted or Auto-submitted, not replaced) in each picked test, the same rows as that test's own ranking.
FR-002: Order: percentile in own test (high to low), then score, then name. Rank 1..n with ties sharing a rank.
FR-003: Percentile in own test is the one the test's results page already shows (rank within everyone who finished it).
FR-004: A student who took two of the picked tests appears once, with their better percentile; the row names that test.
FR-005: The Test takers column shows how many finished that test, so a 100th percentile out of 3 is visible as such.
FR-006: The picked tests stay in the page address, so the view can be reloaded or bookmarked.

## 6. Business Rules
BR-001: Super Admin and HR only.
BR-002: Read-only; nothing is stored.
BR-003: At most 50 tests in one list.

## 7. User Journey
1. HR opens Results & Rankings, ticks NIT Patna, NIT Delhi, MNNIT Allahabad, clicks "Rank together".
2. Sees 215 students in one list, top first, filters Branch = CSE, downloads the CSV.

## 8. Edge Cases
- One or no test picked: "Pick at least two tests."
- Tests with no finished attempts: they add nobody; the card notes "No results yet: NIT Srinagar".
- Re-tests: only the current attempt counts. Invalidated or terminated attempts are not ranked (as on each test).
- Withheld results: staff still see them (visibility only affects students).

## 9. Data Requirements
None new. Reads Attempt, User, College, existing ranking.

## 10. API Requirements
Same page with query `?tests=<id>,<id>&college=&dept=&batch=&role=`; CSV at `/api/export/combined?tests=...` (same filters, same roles).

## 11. Acceptance Criteria
AC-001: Picking three college tests shows one list ordered by percentile in own test, with College and Test on each row.
AC-002: A student in two picked tests appears once, with the better percentile.
AC-003: Filters and CSV match the list on screen.
AC-004: College Admins don't see the card; the export refuses them.
AC-005: Type check, lint, unit tests (ordering, ties, de-duplication) and build pass.

## 12. Non-Functional Requirements
- Up to 50 tests and 10,000 rows render within a few seconds.

## 13. Dependencies
Existing per-test ranking (`rankings`), group filters, re-test (current attempt).

## 14. Decision to confirm
**Rank by percentile in own test (recommended)** or by raw score.
Tests differ by college (different questions, sometimes different difficulty), so raw scores aren't comparable;
percentile says "top 5% of their own college's test". The cost: a strong student at a college of strong students
can rank below an average student at a weaker one. Raw score avoids that only if the tests are equally hard.
