# FEATURE SPECIFICATION

Status: Done (2026-12-04)
<!-- Set to "Status: Approved" only after the human approves this spec.
     Code edits are blocked until then. Set "Status: Done" when shipped. -->

## 1. Feature Name
Group targeting and group results: assign, filter, rank and export by college, batch and branch.

## 2. Problem
**Assigning.** The Assignments tab (Super Admin, HR) has College, Department and Batch dropdowns,
but in practice HR cannot target a branch or batch:
- Branch and batch options come only from the comma lists typed on each College record
  (Colleges page). Colleges created without them, or students uploaded with branches and batches
  that aren't in those lists, leave HR with "All" only.
- HR cannot edit colleges (Super Admin only), so HR cannot add the missing options.
- The dropdowns merge every college's branches and batches, not the chosen college's, so HR can
  pick a branch the college doesn't have and nobody sees the test.
- The field says "Department" while the business calls it "Branch".

Who can take a test is already enforced correctly from the assignment (`assessmentsForCandidate`).

**Results.** The Results tab and Excel export filter by branch only; there is no college or batch
filter. Super Admin and HR see all colleges mixed. Rank and percentile are always computed across
every candidate; filtering hides rows but keeps the overall ranks and percentile. Analytics groups
by branch only.

"Branch" is stored as `User.department` / `AssessmentAssignment.department`.

## 3. User Story
As HR, a Super Admin or a College Admin,
I want to assign an assessment to a college, batch and branch, and see results, rank and export
for exactly that group,
So that each college's placement list is correct.

## 4. Scope
### In Scope
- Assessment Create/Settings form: a "Who takes this" section with College, Branch and Batch
  multi-selects (Super Admin, HR; College Admin gets Branch and Batch for their own college).
  Saving the form writes the assignments. Branch and batch options per college come from its
  College record plus its uploaded students. Label "Branch".
- Assignments tab stays as the read-only-plus-remove list of the groups the form created.
- HR manages colleges: the Colleges page (add and edit college name, code, city, branches, batches,
  placement contact) opens to HR as well as Super Admin.
- College dropdowns end with "+ Add college": the student upload screen and the assessment form's
  "Who takes this" section. Choosing it opens a small inline form; the new college is then selected.
- Student upload: HR picks the college from that dropdown first; every row goes to that college.
  New branches and batches in the sheet are added to that college.
- Results tab: College, Batch, Branch filters, with rank and percentile within the group.
- Excel export: same filters and group rank.
- Analytics: College, Batch, Branch filters.

### Out of Scope
- HR creating College Admin logins or deactivating colleges (stay Super Admin, as today).
- Merging or deleting colleges, branches or batches created by mistake (rename only, via edit).
- Emailing students about a tagged assessment. Decided 2026-12-04: no email for now. Next feature:
  an HR "Notify students" button (send once per student, resend to those not yet notified), which
  needs an email route that works on Railway Hobby (HTTPS email API) or a Railway Pro plan.
- Snapshotting a candidate's group at attempt time (current record is used, as today).
- Candidate-facing result pages and certificates.
- Renaming "Department" outside the Assignments tab, Results, export header and Analytics.

## 5. Functional Requirements
FR-001: The assessment Create/Settings form has a "Who takes this" section: College (multi-select),
Branch (multi-select), Batch (multi-select). Branch and Batch options are the union over the chosen
colleges of each college's values: its College record lists plus the distinct non-empty
`department` and `batch` values of its candidates, sorted and de-duplicated (case-insensitive,
first spelling kept). Each option shows which colleges have it when more than one college is chosen.
Leaving Branch or Batch empty means "All".
FR-002: On save, the assignments of the assessment are replaced by: for each chosen college, every
chosen branch that college has × every chosen batch that college has ("" for All). A college that
has none of the chosen branches (or batches) gets no row, and the form says so before saving
("ABC has no ECE students"). The server re-derives the rows from the stored options and rejects
values a college doesn't have. Rows are replaced in one transaction.
FR-002a: Changing the groups after attempts exist is allowed; removed groups' students keep their
attempts and results, but can no longer start the test. The form warns when a removal affects
students who have not attempted yet.
FR-002b: The Assignments tab lists the resulting rows and keeps the Remove action; its separate
"Add assignment" card is removed (the form is the one place to tag).
FR-002c: HR can open the Colleges page and add or edit a college (name, code, city, branches,
batches, placement contact), with the same validation as today. Each save is audited.
FR-002d: Every college picker for Super Admin and HR (student upload, assessment form) is a
dropdown of active colleges sorted by name, with "+ Add college" as the last option. Choosing it
shows an inline form (name, code, city, branches, batches) with the same validation as the Colleges
page; on save the new college is added to the list and selected, without losing what was already
entered on the page.
FR-002e: Student upload (Super Admin, HR) requires choosing a college from that dropdown before
uploading; all rows are saved under it, the same way a College Admin's upload works today. The
`college code` column is no longer required and is ignored if present. College Admins keep their
fixed own college (no dropdown).
FR-002f: Student upload (all uploading roles) adds any new `department` (branch) or `batch` value to
the college's lists instead of rejecting the row. Values are trimmed; a value that matches an
existing one ignoring case uses the existing spelling. The upload result lists what was added:
"New branches: MECH. New batches: 2027." The `students.xlsx` template drops `college code` for
everyone.
FR-003: The Results tab shows College, Batch and Branch filters (each with "All"), with options from
candidates who have a scored attempt on this assessment. Filters combine (AND).
FR-004: Rank and percentile are computed within the filtered group using the existing ranking rule
(FR-031a, same tie rules). The group size is shown.
FR-005: The Excel export uses the same filters (query parameters) and writes the group rank and
percentile. The file name includes the selected group, omitting "All" parts.
FR-006: Analytics shows the same three filters; every chart and summary uses only the filtered
attempts.
FR-007: Filters are kept in the page URL.
FR-008: UI label "Branch" replaces "Department" on the Assignments tab, Results, export header and
Analytics.

## 6. Business Rules
BR-001: A College Admin's college is fixed to their own on Assignments, Results, export and
Analytics; the server enforces it whatever the request says.
BR-002: Super Admin and HR can choose any active college.
BR-003: Interviewer and Viewer keep their read-only results access, with the filters; no new access.
BR-004: Candidates without a batch or branch appear under "All", and under "Not set" when any exist.
BR-006: Colleges are created only deliberately (Colleges page or "+ Add college"); uploads never
create a college. A College Admin never sees "+ Add college".
BR-007: One upload = one college. Students from several colleges are uploaded one college at a time.
BR-005: Unknown filter values show "No candidates match", never an error or another college's data.

## 7. User Journey
1. HR creates an assessment. In "Who takes this" picks College = ABC, XYZ; Branch = CSE, ECE;
   Batch = 2026. Saves. Assignments tab now lists ABC/CSE/2026, ABC/ECE/2026, XYZ/CSE/2026
   (XYZ has no ECE, which the form said before saving).
2. Only ABC CSE 2026 students see and can take the test.
3. HR opens Results, picks ABC / 2026 / CSE: ranks 1..n and percentiles within that group.
4. Export gives the same rows and ranks. Analytics with the same filters shows only that group.

## 8. Edge Cases
- College with no branches or batches anywhere: only "All" is offered, with a hint to upload
  students or ask a Super Admin to add them on the college.
- Same branch typed differently (CSE / cse): shown once (FR-001).
- No scored attempts: existing empty state. Filter combination with no candidates: empty message,
  export disabled.
- Group of one: rank 1, percentile 100. Ties inside the group: current tie rule.
- College Admin changes the college in the URL or form: still only their own college.

## 9. Data Requirements
No schema change. Uses `College.departments`, `College.batches`, `User.collegeId`, `User.batch`,
`User.department`, `AssessmentAssignment`, `Attempt`.

## 10. API Requirements
- Assessment save action: takes `colleges[]`, `branches[]`, `batches[]`, writes assignments per FR-002
  in the same transaction as the assessment. `addAssignment` is removed; `removeAssignment` stays.
- `GET /api/export/assessment/[id]`: optional `college`, `batch`, `dept` query parameters (today only
  `dept`); `college` is ignored for College Admins. Same auth and 404 rules.

## 11. Acceptance Criteria
AC-001: For a college whose record has no branches but whose students have CSE and ECE, HR sees
CSE and ECE as Branch options after choosing that college in the form, and saving ABC / CSE / 2026
creates that one assignment.
AC-002: Choosing colleges ABC and XYZ, branches CSE and ECE, batch 2026, where XYZ has no ECE,
creates exactly ABC/CSE/2026, ABC/ECE/2026, XYZ/CSE/2026; a posted branch no chosen college has
is rejected.
AC-002a: Editing the groups replaces the old rows; students already attempted keep their results.
AC-002b: Signed in as HR, the Colleges page opens and HR can add college XYZ with branches CSE, ECE
and batch 2026, and edit it later.
AC-002c: On the upload screen HR opens the College dropdown, "+ Add college" is the last option;
HR adds NEWC, it becomes selected, and uploading a sheet with branch MECH and batch 2027 (no college
code column) creates the students under NEWC, adds MECH and 2027 to NEWC, and the result lists them.
NEWC / MECH / 2027 is then selectable in the assessment form.
AC-002d: In the assessment form, "+ Add college" is the last College option; adding a college there
keeps the rest of the form as entered and selects the new college.
AC-002e: A College Admin upload with a new branch adds it to their college; a College Admin sees no
College dropdown and no "+ Add college".
AC-003: After assigning ABC / CSE / 2026, an ABC CSE 2026 student sees the test and an ABC ECE 2026
student does not.
AC-004: With candidates from two colleges and two batches, Results filtered to College A, Batch X
shows only A/X candidates ranked from 1 with percentiles within A/X.
AC-005: The export with the same filters has the same rows, ranks and percentiles as the screen.
AC-006: Without filters, ranks and percentiles are unchanged from today.
AC-007: A College Admin cannot reach another college's candidates through the Results URL, export
URL or assignment form.
AC-008: Analytics filtered to one college and batch shows counts and means from only those attempts.
AC-009: Unit tests: the per-college option list (merge, de-duplicate, case), the college × branch ×
batch row expansion (FR-002), and group ranking (ranks 1..n, percentiles, ties, group of one).

## 12. Non-Functional Requirements
- Performance: one extra distinct query per Assignments page view; ranking stays one query.
- Security: college scope enforced on the server for every role.
- Accessibility: labelled selects, keyboard usable.

## 13. Dependencies
`src/app/console/assessments/[id]/page.tsx` (Assignments, Results), `addAssignment` in
`src/app/console/actions.ts`, `rankings()` in `src/lib/engine/attempt.ts`, the export route,
`src/app/console/analytics/page.tsx`, `saveCollege` and the Colleges page, the student upload
(`src/app/console/actions.ts`, `validateStudentRows` in `src/lib/students.ts`, `STUDENT_COLUMNS`
in `src/lib/sheets.ts`). Changes HR's role boundary from the People feature (docs/API_CONTRACTS.md
"HR … except settings, colleges and staff users"): needs a SECURITY_REVIEW entry.

## 14. Open Questions
None. Decided 2026-12-04: re-rank within the group; filters on Results, export and Analytics;
tagging in the assessment form with multi-selects; no student email in this feature; HR manages
colleges; college dropdowns end with "+ Add college"; upload is per chosen college and auto-adds
branches and batches. My calls (correct if wrong): HR does not create College Admin logins or
deactivate colleges; Branch and Batch pickers have no "+ Add" option (they fill from uploads and
the college form).

## 15. Definition of Done
Every acceptance criterion must be verified.
