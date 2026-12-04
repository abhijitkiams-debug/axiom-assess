# DESIGN

Feature: group targeting and group results. Spec: [SPEC.md](SPEC.md) (Approved 2026-12-04).

## 1. Affected Modules
| Module | Change |
|---|---|
| `src/lib/groups.ts` (new, pure) | `mergeValues`, `expandGroups`, `GroupFilter` type. Unit-tested. |
| `src/lib/groups-server.ts` (new) | `collegeGroups(collegeIds)`: per college, branches and batches = College record lists ∪ distinct candidate values (one `groupBy` on `User`), merged with `mergeValues`. `groupOptions(where)`: distinct college/batch/branch of candidates with scored attempts, for filter dropdowns. |
| `src/lib/engine/attempt.ts` | `rankings(assessmentId, filter: GroupFilter)`: the filter goes into the attempt query's `candidate` where. Rank and percentile are already computed over the returned rows, so they become group-relative with no other change (FR-004). |
| `src/app/console/actions.ts` | `saveAssessment`: reads `colleges[]`, `branches[]`, `batches[]`, validates against `collegeGroups`, replaces assignments in the same transaction (FR-002). `addAssignment` removed. `saveCollege`: Super Admin or HR; returns `{ id, name, code }` in `data` so "+ Add college" can select it. `toggleCollege` stays Super Admin. `runImport`: takes `collegeId` for Super Admin/HR, drops the `college code` requirement, accepts new branches/batches and appends them to the college lists after the commit. |
| `src/lib/students.ts` | `validateStudentRows`: one college for every actor; unknown department no longer rejected, canonical spelling via `mergeValues`. Returns the new branch/batch values. |
| `src/lib/sheets.ts` | `STUDENT_COLUMNS` drops `college code`. |
| `src/components/CollegePicker.tsx` (new, client) | Single or multi mode. Dropdown of colleges; last item "+ Add college" opens an inline mini form that posts `saveCollege` via a programmatic `FormData` (no nested `<form>`), then selects the new college. Hidden inputs carry the selection. |
| `src/components/GroupPicker.tsx` (new, client) | "Who takes this" section: `CollegePicker` (multi) + Branch and Batch checkbox dropdowns built client-side from the `collegeGroups` map; live note of skipped colleges ("XYZ has no ECE"). |
| `src/components/AssessmentForm.tsx` | Renders `GroupPicker`; values `groups: { colleges, branches, batches }`. |
| `src/components/ImportCandidates.tsx` | `CollegePicker` (single) for Super Admin/HR; result shows new branches/batches. |
| `src/app/console/assessments/[id]/page.tsx` | Assignments tab: list + Remove only. Results: `college`, `batch`, `dept` filters (selects, GET form, kept in URL), group size shown, export link carries the filters. Labels "Branch". |
| `src/app/api/export/assessment/[id]/route.ts` | Reads `college`, `batch`, `dept`; College Admin's `college` forced; file name per FR-005. |
| `src/app/console/analytics/page.tsx` | Same three filters on the attempt query; "by college" / "by batch" bars when that filter is All. |
| `src/app/console/colleges/page.tsx` | `requireRole("SUPER_ADMIN","HR")`; Deactivate button hidden for HR. Sidebar shows Colleges to HR. |
| `src/app/api/templates/[kind]/route.ts` | Student template without `college code`. |

## 2. Data Changes
None. No schema change, no migration, no backfill. Branch/batch options for old data come from
`collegeGroups` (record lists ∪ existing students), so nothing needs rewriting.

## 3. API Contracts
- `saveAssessment` (server action): new fields `colleges` (repeated), `branches` (repeated),
  `batches` (repeated), `confirmRemoval` ("on"). Errors: "Choose at least one college.",
  "<value> isn't a branch of any chosen college.", "This removes <n> students who haven't attempted
  yet. Tick 'Remove them' to save." College Admin: `colleges` ignored, own college used.
- `saveCollege`: allowed for Super Admin and HR; success `data: { id, name, code }`.
- `addAssignment`: removed.
- `importStudents`: new field `collegeId` (required for Super Admin/HR, ignored for College Admin);
  `college code` column ignored. Success `data` gains `newBranches: string[]`, `newBatches: string[]`.
- `GET /api/export/assessment/[id]`: optional `college`, `batch`, `dept` (`dept` unchanged);
  `__none__` means "Not set". File name `<title>-<CODE>-<batch>-<branch>.xlsx`, sanitised.
- `GET /api/templates/students.xlsx`: columns name, roll number, email, department, batch.
Update docs/API_CONTRACTS.md (HR now edits colleges; the People-feature line changes).

## 4. UI / UX
- Assessment form, new card "Who takes this" after the window fields:
  College [dropdown, multi ▾] → checkbox list of active colleges, last row "+ Add college".
  Branch [▾] and Batch [▾] → checkbox lists of the union for chosen colleges; empty = "All".
  Below: "Creates 3 groups: ABC·CSE·2026, ABC·ECE·2026, XYZ·CSE·2026. XYZ has no ECE." Empty
  state when no college chosen: "Choose at least one college."
- Upload screen: College [dropdown ▾] above the file input, last option "+ Add college"; the file
  and Import button are disabled until a college is chosen.
- Results tab: three selects (College, Batch, Branch) + Apply, then "n candidates", table, Export.
- Reuses `input`, `label`, `btn-*`, `Card`, `Empty`; dropdowns are `<details>` with checkboxes so
  they work by keyboard; no new dependency.

## 5. Security Implications
- HR gains create/edit on colleges (role boundary change). Deactivate and College Admin logins stay
  Super Admin. Record in docs/SECURITY_REVIEW.md.
- Every scope rule re-checked on the server: College Admin's college forced in `saveAssessment`,
  `runImport`, Results, export and Analytics regardless of form or URL values.
- Branch/batch values from forms are only accepted if present in `collegeGroups` of the chosen
  colleges; upload values are trimmed, length-capped (60 chars) and stored as plain text (export
  already neutralises formula injection).
- `collegeId` on upload must be an active college; a College Admin's value is ignored.

## 6. Backward Compatibility
- Existing assignments, attempts and results are untouched. With no filters, rankings are
  identical (AC-006).
- Sheets that still have a `college code` column import fine; the column is ignored. HR uploads
  that mixed several colleges in one sheet now need one upload per college (spec BR-007).
- `?dept=` export links keep working.
- Consequence of removing "Add assignment": a College Admin can no longer narrow a platform-wide
  assessment (owned by Super Admin/HR) to their branches; only the owner can, in the form. A
  College Admin can still Remove their college's rows. Flagged for confirmation at plan approval.

## 7. Alternatives Considered
- **Re-rank in memory after filtering** vs **filter in the query**: the query filter is one line
  and reuses the existing rank/percentile code. Chosen.
- **Persist branch/batch options on College only, backfilled once** vs **union at read time**:
  union needs no migration and stays right for old data; costs one `groupBy` per page. Chosen.
- **Native `<select multiple>`** vs **checkbox dropdown**: native multi-select is awkward
  (Ctrl-click) for HR; checkbox `<details>` dropdown is keyboard-friendly with no library. Chosen.

## 8. Decisions
No ADR: no schema or architecture change. The HR role change is recorded in SECURITY_REVIEW.
