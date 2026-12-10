# FEATURE SPECIFICATION

Status: Superseded by specs/features/hiring-drives (Part 2)

## 1. Feature Name
Shortlist link

## 2. Problem
After a campus drive HR has to tell the college who made the cut. Today that means exporting the CSV, trimming it and
emailing it. There is no shortlist in the app.

## 3. User Story
As a Super Admin or HR, I want to tick shortlisted students in a test's results and copy a link to a read-only
shortlist, so that I can send it to the college's placement officer without exporting anything.

## 4. Scope
### In Scope
- Test results page: a "Shortlist" checkbox column, plus "Add selected to shortlist" / "Remove selected" for bulk.
  "Shortlisted only" filter. A count, e.g. "Shortlist: 42".
- "Copy shortlist link" button: makes (first time) and copies a link `https://<site>/s/<random token>`.
- The link opens a public, read-only page with no sign-in: test name, date, and per shortlisted student:
  name, college, roll no. Sorted by college then name. Optional filter by college on the page. No scores, emails, phones or login IDs.
- "Turn off link" removes access immediately; "New link" replaces the token (old link stops working).
- The page reflects the current shortlist (adding or removing a student updates it).
- Who: Super Admin and HR. Server refuses everyone else.
- Audit entries: shortlist changes (count), link created, link turned off.
### Out of Scope
- Showing results to students (the existing "Publish results" switch is unchanged).
- Scores or ranks on the public page.
- Per-college separate links (one link per test; the page has a college filter).
- Emailing the link.

## 5. Functional Requirements
FR-001: Super Admin and HR can mark/unmark students as shortlisted on a test's results page, singly or in bulk.
FR-002: Only students with a current, finished attempt (SUBMITTED or AUTO_SUBMITTED) can be shortlisted.
FR-003: "Copy shortlist link" creates an unguessable token (at least 128 bits) if none exists and copies the full URL.
FR-004: `/s/<token>` shows the shortlist without sign-in; an unknown or turned-off token shows "This link isn't active." (404).
FR-005: The public page shows name, college and roll no only, and is marked noindex.
FR-006: Turn off / New link work immediately.
FR-007: Audit log entries for shortlist changes and link changes.

## 6. Business Rules
BR-001: The link exposes only names, colleges and roll numbers of shortlisted students. Anyone holding the link can see them.
BR-002: If a shortlisted student's attempt is invalidated, replaced by a re-test or deleted, they drop off the shortlist page.

## 7. User Journey
1. HR opens "Aptitude Dec" results, sorts by score, ticks the top 40, clicks "Add selected to shortlist".
2. HR clicks "Copy shortlist link" ("Link copied") and pastes it into an email to the NIT W placement officer.
3. The officer opens the link, filters to NIT W, and sees the 12 NIT W students.

## 8. Edge Cases
- Empty shortlist: the page says "No one has been shortlisted yet."
- Test deleted: the link stops working.
- Clipboard blocked by the browser: the link is shown in a text field to copy by hand.
- Brute-force guessing: tokens are random; the page is rate-limited per IP.

## 9. Data Requirements
Schema change (db push, docs/DATA_MODEL.md): `Attempt.shortlisted Boolean @default(false)`,
`Assessment.shortlistToken String? @unique`.

## 10. API Requirements
Server actions: `setShortlist({ assessmentId, attemptIds, value })`, `shortlistLink(assessmentId, "create" | "off" | "new")`.
Public page: `GET /s/[token]`.

## 11. Acceptance Criteria
AC-001: HR can shortlist 40 students in one action and the count shows 40.
AC-002: The copied link opens without sign-in and lists exactly the shortlisted students with name, college, roll no only.
AC-003: After "Turn off link" or "New link", the old link shows "This link isn't active."
AC-004: College Admins and other roles can't change shortlists or links (server refuses).
AC-005: An invalidated student no longer appears on the page.
AC-006: Type check, lint, unit tests and build pass; results page and CSV unchanged otherwise.

## 12. Non-Functional Requirements
- Security: public route exposes minimal fields; noindex; rate limit; entry in docs/SECURITY_REVIEW.md.
- Accessibility: checkbox labels; copy button announces "Link copied".

## 13. Dependencies
Results page (assessment detail), retest (replaced attempts), rate limiter.

## Decisions (from the owner, 2026-12-10)
- Shareable read-only shortlist page; shows name, college, roll no; Super Admin and HR only.
