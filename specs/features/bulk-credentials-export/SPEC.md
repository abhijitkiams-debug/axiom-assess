# FEATURE SPECIFICATION

Status: Done (2026-12-15, live on Railway)

## 1. Feature Name
Bulk export of student logins (with select all)

## 2. Problem
Admins can reset passwords for chosen students and email them, but cannot download one file of logins to hand
to a college. Selecting students is one row at a time, so a whole college or batch takes many clicks.

## 3. User Story
As an admin, I want to select all students matching my filter and download their college, roll number, login ID,
email and a fresh password in one spreadsheet, so that I can hand a college its logins in one step.

## 4. Scope
### In Scope
- Candidates page: a "Select all" checkbox, and "Select all N matching" for students on later pages.
- A "Reset passwords and download" action next to "Reset passwords and send".
- The file: .xlsx, columns Name, College, Roll no, Login ID, Email, Password.
### Out of Scope
- Exporting without resetting (passwords are stored hashed; they cannot be read back).
- CSV or other formats. Changes to the email flow.

## 5. Functional Requirements
FR-1: A header checkbox selects every row on the page; when the filter matches more students than the page
shows, a line offers "Select all N matching", which selects every student matching the current search, college,
department and batch.
FR-2: "Reset passwords and download" sets a new temporary password for each selected student and downloads the
file. It reuses today's reset (sealed token) and download route; no password is stored in plain text.
FR-3: The file adds a College column (college name) to today's credentials sheet.
FR-4: The action asks for confirmation first, naming the count: "Reset N passwords? Their current passwords stop
working."
FR-5: Every export is written to the audit log with the actor and the count.

## 6. Business Rules
BR-1: Same roles as "Reset passwords and send" (Super Admin, HR, College Admin). A College Admin only ever
selects and exports students of their own college, enforced on the server.
BR-2: Students who have taken no action keep working logins only through the new password in the file.
BR-3: Same download limits as today: the link works 5 times, and students who already changed the new password
are left out of a later download.

## 7. User Journey
1. Admin filters Candidates (e.g. College NIT W). 2. Ticks the header box, then "Select all 128 matching".
3. Clicks "Reset passwords and download", confirms. 4. The .xlsx downloads.

## 8. Edge Cases
- Nothing selected: button disabled.
- Filter changes after "select all": the selection clears.
- Student with no email or roll number: cell left blank.
- Disabled students: skipped, as the existing reset and download already do; the summary counts them (changed in DESIGN.md).
- Double click: one reset only (the existing per-admin send lock).
- Very large selection: capped at the existing reset limit (5,000 students); above it, an error says to narrow the filter.

## 9. Data Requirements
No schema change.

## 10. API Requirements
Reuses `sendCredentials`-style reset (server action) and `POST /api/credentials/download`. "Select all matching"
sends the filter, not a list of IDs; the server resolves it within the admin's scope.

## 11. Acceptance Criteria
AC-1: With 128 NIT W students over several pages, "Select all 128 matching" then download gives a file of 128
rows with Name, College, Roll no, Login ID, Email, Password.
AC-2: Each password in the file signs that student in; their old password no longer does.
AC-3: A College Admin cannot export students of another college, even by editing the request.
AC-4: Cancelling the confirmation changes no password.
AC-5: The audit log shows the export with actor and count.

## 12. Non-Functional Requirements
- Security: the file holds live passwords; it is never cached (no-store), never logged, token never in a URL.
- Accessibility: header checkbox labelled; confirmation reachable by keyboard.

## 13. Dependencies
Existing credentials reset, sealed token and download route.

## 14. Open Questions
None.

## 15. Definition of Done
Every acceptance criterion verified locally in a browser; type check, lint, tests and build pass.
