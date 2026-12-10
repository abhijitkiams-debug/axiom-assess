# FEATURE SPECIFICATION

Status: Done (shipped 2026-12-10)
<!-- Set to "Status: Approved" only after the human approves this spec.
     Code edits are blocked until then. Set "Status: Done" when shipped. -->

## 1. Feature Name
Update job roles from a roll-number file

## 2. Problem
HR wants to set students' job roles in bulk. Today the student upload needs a
name on every row, so HR must rebuild the whole roster just to change roles.

## 3. User Story
As HR (or Super Admin),
I want to upload a file of roll numbers and roles in the usual upload section,
So that existing students get those roles without retyping anything else.

## 4. Scope
### In Scope
- The existing "Import students" section on /console/candidates, same college picker.
- A file (CSV/XLSX or pasted) with `roll number` and `roles` columns and **no `name` column**.
### Out of Scope
- Changing roll numbers, names, emails, branches, batches or resume links this way.
- Creating students. College Admins (they can't set roles today either).

## 5. Functional Requirements
FR-001: A sheet with `roll number` + `roles` and no `name` column runs as a roles update.
FR-002: Each row is matched to an existing student of the chosen college by roll number.
FR-003: A matched student's job roles are **overwritten** with the roles in the row.
FR-004: The result says how many students were updated and lists rows skipped, with why.

## 6. Business Rules
BR-001: Nothing is deleted: no student, attempt or other field is removed or blanked.
BR-002: A blank roles cell leaves that student's roles as they are.
BR-003: Students not in the file are not touched.
BR-004: Roll numbers with no student are skipped and reported ("No student with this roll number"). Nothing is created.
BR-005: Unknown role names reject that row, with the same message as the normal upload.
BR-006: No passwords are generated or reset.
BR-007: Only Super Admin and HR. A College Admin gets "Only HR can update roles."

## 7. User Journey
1. HR opens Candidates, Import students, picks the college.
2. Uploads `roll number, roles` (e.g. `CSE101, SDE; Data Analyst`).
3. Sees "Roles updated for 120 students. 3 rows skipped" with the skipped rows listed.

## 8. Edge Cases
- File has `name` too: it is a normal import (today's behaviour).
- No `roles` column and no `name` column: "The sheet needs a "name" column." (unchanged).
- Same roll number twice: the later row wins, reported once as a duplicate.
- Concurrent uploads: same one-import-at-a-time guard and rate limit as today.
- Partial failure: batches commit independently, as today.

## 9. Data Requirements
No schema change. Writes only `UserJobRole` rows for matched students.

## 10. API Requirements
Same server action (`importStudents`); the result carries counts and skipped rows as today.

## 11. Acceptance Criteria
AC-001: Upload `roll number, roles` for existing students: their roles become exactly the file's roles; name, email, branch, batch, password, resume and attempts are unchanged.
AC-002: A roll number with no student is listed as skipped; no student is created.
AC-003: A blank roles cell leaves that student's roles unchanged.
AC-004: A College Admin cannot run a roles update.
AC-005: A normal upload with a `name` column works exactly as before.

## 12. Non-Functional Requirements
- Same limits as the student upload (row cap, rate limit, batch writes).
- Unit tests for the row rules (pure function).

## 13. Dependencies
Hiring drives Part 1 (job roles, `parseRoleCell`).

## 14. Decision to confirm
"Overwrite" here means a student's roles are **replaced** by the file's roles
(a role not in the row is removed from that student). If you meant "add these
roles and keep the old ones", say so and I'll change FR-003.
