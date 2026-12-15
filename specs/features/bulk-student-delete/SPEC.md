# FEATURE SPECIFICATION

Status: Done (2026-12-15, live on Railway)

## 1. Feature Name
Bulk student delete

## 2. Problem
Students can only be deleted one at a time, by the Super Admin, from each student's page. Removing a whole
upload or a college's students (for example NIT Rourkela's 73, deleted by hand on 2026-12-09) takes a script.

## 3. User Story
As a Super Admin or HR, I want to select students on the Candidates page and delete them in one step, so that I can
remove a wrong upload or a college's students without opening each one.

## 4. Scope
### In Scope
- Candidates page: a "Delete selected" action next to the existing bulk actions, using the same selection
  (row checkboxes, "Select all" on the page, "Select all N matching" across pages, up to 5,000).
- Who: Super Admin and HR (owner's choice). College Admins, Interviewers and Viewers do not see it, and the server refuses them.
- What is deleted, per student, exactly as the single delete does today: the account, attempts with scores,
  certificates and proctoring data, profile, resume, comments about them, and email logs.
- Students who are mid-test (an attempt IN_PROGRESS) are skipped and listed as skipped.
- Confirmation: a dialog that names the count and asks the admin to type `DELETE <count>` (for example `DELETE 73`).
- One audit entry per bulk delete: actor, count, skipped count, and the deleted ids.
### Out of Scope
- Undo or soft delete: the delete is permanent, as the single delete is.
- Deleting colleges, staff accounts or assessments.
- Changing who can use the single-student delete (it stays Super Admin only).

## 5. Functional Requirements
FR-001: Super Admin and HR see "Delete selected" on the Candidates page; other roles do not.
FR-002: The server re-checks the role and accepts at most 5,000 ids; ids that are not candidates are ignored.
FR-003: The confirmation must match `DELETE <n>`, where n is the number selected; otherwise nothing is deleted.
FR-004: Students with an attempt IN_PROGRESS are skipped; everyone else selected is deleted in one transaction.
FR-005: The result says "Deleted N students." and, if any, "Skipped M mid-test." The list refreshes and the selection clears.
FR-006: One audit log entry records the bulk delete (actor, count, skipped, ids).

## 6. Business Rules
BR-001: Permanent. Results, certificates and proctoring evidence of deleted students are gone for good.
BR-002: The server decides what is deleted. The client's ids are a request, filtered to role CANDIDATE.
BR-003: A student mid-test is never deleted.

## 7. User Journey
1. HR filters Candidates by college NIT W and ticks "Select all 128 matching students".
2. HR clicks "Delete selected". A dialog says "Permanently delete 128 students and all their results? Type DELETE 128 to confirm."
3. HR types `DELETE 128` and confirms. The page shows "Deleted 127 students. Skipped 1 mid-test." and the list updates.

## 8. Edge Cases
- Nothing selected: the button is disabled.
- More than 5,000 match: "More than 5,000 students match. Narrow the filter." (existing rule).
- Wrong confirmation text: "Type DELETE 128 exactly to confirm." Nothing is deleted.
- Some selected students were already deleted by someone else: they are ignored; the count reflects what was deleted.
- Double click or retry: the second request deletes nothing more and reports 0.
- Unauthorized role calling the action directly: refused, nothing deleted.

## 9. Data Requirements
No schema change. Uses the existing cascades the single delete relies on, plus EmailLog cleanup.

## 10. API Requirements
One new server action, `deleteCandidates({ userIds, confirm })` → `{ ok, deleted, skipped }` or `{ error }`.

## 11. Acceptance Criteria
AC-001: Super Admin and HR can select students and delete them; the students and their attempts are gone from the database.
AC-002: A College Admin does not see the action, and calling it directly is refused.
AC-003: A student mid-test is skipped and reported; the others are deleted.
AC-004: A wrong confirmation deletes nothing.
AC-005: "Select all N matching" deletes exactly the filtered set, up to 5,000.
AC-006: One audit entry is written per bulk delete.
AC-007: Type check, lint, unit tests and build pass; the existing bulk actions still work.

## 12. Non-Functional Requirements
- Security: role checked on the server; entry in docs/SECURITY_REVIEW.md (HR gains delete rights for students).
- Performance: 5,000 deletes in one transaction within a few seconds.
- Accessibility: the dialog and confirm field are labelled and keyboard usable.

## 13. Dependencies
specs/features/data-cleanup (single delete), specs/features/bulk-credentials-export (selection).

## Decisions (from the owner, 2026-12-09)
- Who: Super Admin and HR.
- Students with results: deleted with their results; anyone mid-test is skipped.
