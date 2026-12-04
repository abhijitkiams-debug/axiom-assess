# TASKS — Group targeting and group results

Each task is independently verifiable. Tick a task only after its check has passed. Details per task: [PLAN.md](PLAN.md).

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Pure group helpers (`src/lib/groups.ts`) | `groups.test.ts`: merge, canonical, expand (AC-002), filter parsing, file name | [x] |
| 2 | Group-relative `rankings()` + option queries | `candidateWhere` test; typecheck; unfiltered ranks unchanged (AC-006) | [x] |
| 3 | HR manages colleges | `access.test.ts`; HR adds/edits a college, no Deactivate; College Admin 404 (AC-002b) | [x] |
| 4 | `CollegePicker` with "+ Add college" last | typecheck, lint; behaviour checked in 5 and 6 | [x] |
| 5 | Upload per college, auto-add branches/batches | `students.test.ts`; AC-002c, AC-002e in browser | [x] |
| 6 | "Who takes this" in the assessment form; Assignments tab list-only | `removedGroups` test; AC-001, AC-002, AC-002a, AC-002d, AC-003 | [x] |
| 7 | Results and export filters, group rank | `export-columns.test.ts`; AC-004, AC-005, AC-006, AC-007, empty filter | [x] |
| 8 | Analytics filters | build; AC-008 | [x] |
| 9 | Docs, security review, full verification, reviews | test/typecheck/lint/build green; throwaway Docker run of all ACs in TESTS.md; REVIEW.md; SPEC Done | [x] |
