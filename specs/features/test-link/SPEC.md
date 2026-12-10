# FEATURE SPECIFICATION

Status: Done (shipped 2026-12-10)

## 1. Feature Name
Test link per college

## 2. Problem
HR tells colleges "sign in and find the test on your home page". There is no single link to forward to a college's
students that takes them straight to the right test.

## 3. User Story
As a Super Admin or HR, I want to copy a link for one college and one test, so that the college can forward it and
its students land on that test after signing in.

## 4. Scope
### In Scope
- On a test's page, in the list of assigned colleges (groups): a "Copy link" button per college.
  Named students on the test (no college group) share one "Copy link" without a college.
- Link form: `https://<site>/me/assessments/<testId>?college=<CODE>`.
- Opening the link: not signed in → sign-in page → after sign-in, straight to that test's start screen (existing redirect).
  Already signed in → straight there.
- Signed in as a student of another college, or not assigned to the test: "This link is for <College> students.
  Sign in with your own login, or ask your placement officer." with a Sign out button. Nothing is started.
- Staff opening the link go to their own console home (existing rule).
- Who copies: Super Admin and HR.
### Out of Scope
- Self-registration; students must already be uploaded.
- Tracking clicks on the link.
- Short links / QR codes.

## 5. Functional Requirements
FR-001: Super Admin and HR see "Copy link" for each assigned college on the test page; it copies the full URL and shows "Link copied".
FR-002: The link opens the test's start screen for an assigned student of that college, after sign-in if needed.
FR-003: A student of a different college, or one not assigned, sees the mismatch message and cannot start.
FR-004: An unknown `college` code is ignored (normal assignment rules apply).
FR-005: Window rules are unchanged: upcoming/closed tests show the existing messages.

## 6. Business Rules
BR-001: The link grants nothing by itself; sign-in and assignment still decide access.

## 7. User Journey
1. HR opens "Aptitude Dec", clicks "Copy link" next to NIT W, pastes it into WhatsApp to the placement officer.
2. A student taps it, signs in with their login, and lands on "Check my setup" for Aptitude Dec.

## 8. Edge Cases
- Student's password must be changed on first sign-in: they change it, then go home (existing rule), and can tap the link again.
- Test unpublished or archived: "This test isn't set for you" (existing).
- Clipboard blocked: the link is shown to copy by hand.

## 9. Data Requirements
None.

## 10. API Requirements
None new; a client copy button and a college check on the test page.

## 11. Acceptance Criteria
AC-001: HR copies the NIT W link; a signed-out NIT W student opening it lands on the test start screen right after sign-in.
AC-002: A student from another college opening it sees the mismatch message.
AC-003: College Admins don't see "Copy link".
AC-004: Type check, lint, unit tests and build pass.

## 12. Non-Functional Requirements
- Accessibility: button announces "Link copied".

## 13. Dependencies
Login `next` redirect, assignments (groups).

## Decisions (from the owner, 2026-12-10)
- Sign in, then straight to the test; Super Admin and HR only.
