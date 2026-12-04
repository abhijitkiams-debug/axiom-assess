# REVIEW

Feature: group-results (group targeting and group results). Verdict: Ready; all findings below are fixed or recorded as open minors.

## Review process
- Per task (1-8): a spec-compliance review and a code-quality review. Tasks 5 (upload, security-scoped) and 6 (multi-file integration) used the strongest model. Important findings went back to the implementer for a fix round, and the controller re-read each fix diff.
- Whole change (staged tree vs pre-feature tree, 28 files): one review on the strongest model. It also counts as the repo code-reviewer, the TypeScript review and the security review (role scope, input validation). Result: 0 Critical, 3 Important (I1-I3), 12 Minor.
- Task 9 acceptance run on a throwaway Docker stack (`-p grpcheck`, port 3210; live stack untouched): 13 of 14 AC passed, AC-009 partial. Details in TESTS.md.
- Fix wave for I1-I3 and the Task 9 findings, then a scoped re-review of the fix diff: 7 of 7 addressed, no new Critical or Important.
- Final checks after the fix wave: `npm test` 236/236, typecheck, lint and build clean. A live re-check on a throwaway stack then passed for repeated params, the Analytics wording and the `cse`/`CSE` case (TESTS.md section 6).

## Code Review Findings
| Severity | File and location | Problem | Why it matters | Recommended fix | Resolved |
|---|---|---|---|---|---|
| Important (T2) | src/lib/groups-server.ts `groupOptions` | Non-distinct `findMany`; the not-set test trimmed differently from `candidateWhere` | Slow option query on large colleges; "Not set" could disagree with the filter | `groupBy` distinct plus one college lookup; unset is exactly null or "" | Yes (T2 fix 1) |
| Important (T5) | src/lib/students.ts, src/app/console/actions.ts `runImport` | College lists merged stale values (findUnique + update race window), and the email-collision message was changed for every role | Unrelated wording change (golden rule); College Admin message must stay neutral so accounts in other colleges are not revealed | Merge inside the tx; restore "Email is already used by another account." for HR and Super Admin through a ctx flag, neutral message for College Admin | Yes (T5 fix 1) |
| Important (T6) | src/app/console/actions.ts `saveAssessment` | A College Admin save deleted other colleges' assignment rows | Cross-college data loss | Read, count and `deleteMany` limited to the admin's own college rows | Yes (T6 fix 1) |
| Important (T6) | src/app/console/actions.ts `saveAssessment` | An unrelated Settings save rewrote the assignment grid | Legacy non-grid rows were reshaped by any save | `groupsChanged` flag; rows are rewritten only when the groups were edited | Yes (T6 fix 1) |
| Important (T7) | src/app/console/assessments/[id]/page.tsx | Results header still read "Dept · Batch" | FR-008 (Branch label) | Header and empty state reworded | Yes (T7 fix 1) |
| Important I1 | src/lib/groups.ts `parseGroupFilter`, Results and Analytics pages | Repeated params (`?batch=a&batch=b`) reached Prisma as arrays; HTTP 500 (confirmed in the Task 9 run) | BR-005: never an error | `firstParam` takes the first value; pages type `searchParams` as `string \| string[]`; unit test | Yes (fix wave) |
| Important I2 | src/lib/engine/attempt.ts, src/lib/groups.ts `candidateWhere`, saveAssessment removal count, src/lib/access.ts | Options merged without case but matched with case: a student stored as `cse` missed a test assigned to `CSE` | Students silently lose access; filters and the removal count miss them | Branch and batch match case-insensitively everywhere (`mode: "insensitive"`, `matchesAssignment`); upload canonicalises against the college record plus its students' values | Yes (fix wave) |
| Important I3 | docs/API_CONTRACTS.md, GLOSSARY.md, SECURITY_REVIEW.md, DATA_MODEL.md, PROJECT_MAP.md, CHANGELOG.md | Docs stated the old HR boundary; no security entry (spec section 13) | Next reviewer reads wrong access rules | Docs updated; SECURITY_REVIEW entry added | Yes (fix wave) |
| Minor (T9 F2/M1) | src/app/console/analytics/page.tsx | Filters matching nothing said "No scored attempts yet" | BR-005 wording | "No candidates match these filters." | Yes |
| Minor (T9 F3) | src/lib/engine/attempt.ts | No unit test for group percentiles or a group of one (AC-009) | Test gap | Pure `cohortPercentile(rank, n)` in engine/subjects.ts, three tests, formula unchanged | Yes |
| Minor (cosmetic) | actions.ts, ImportCandidates.tsx | "This removes 1 students"; file input enabled before a college is chosen | Polish | Singular message; input disabled until a college is chosen | Yes |
| Minor (T1) | src/lib/groups.ts | Four minors (duplicate rows would hit the unique index in Task 6) | Data integrity | Fixed with tests | Yes (T1 fix 1) |
| Minor | `ILIKE` wildcards | Prisma `equals` with `mode: "insensitive"` runs as `ILIKE` without escaping, so `_` and `%` in a branch or batch act as wildcards (groups.ts, attempt.ts, actions.ts removal count). College stays exact, so nothing leaks across colleges; `matchesAssignment` compares exactly, so the two could disagree | Only matters for branch names containing `_` or `%` | Escape before matching, or compare on `lower()`. Parked: real branch names do not use them | No (KNOWN_ISSUES) |
| Minor | trimming | `assessmentsForCandidate` and `matchesAssignment` trim the student's value; `candidateWhere` and the removal count cannot | Legacy untrimmed data only; uploads trim | Trim on write or in a data fix | No (KNOWN_ISSUES) |
| Minor | Results and Analytics filter select | A hand-typed `?dept=cse` filters correctly but the select shows "All" | Cosmetic | Match the default value case-insensitively | No (KNOWN_ISSUES) |
| Minor | src/app/console/assessments/[id]/page.tsx | "Unranked attempts" card ignores the group filters (M8) | Inconsistent with the filtered table; scope is still forced, so no leak | Apply the filter to the card | No |
| Minor | src/app/console/analytics, Results | Filter form duplicated across Results and Analytics; `groupOptions` queried with no form | Duplication | Shared component | No (TECH_DEBT) |
| Minor | src/app/console/colleges/page.tsx | HR sees College Admin emails on the Colleges page (M9, T3) | HR has no staff-user access elsewhere; low sensitivity | Hide the `admins:` part for non-Super-Admins | No (accepted-low, in SECURITY_REVIEW) |
| Minor | Legacy assignments (M2) | The first groups edit reshapes non-grid rows; groups gained get no warning | Only the live preview shows it | Note above the picker when stored rows differ from the grid | No |
| Minor | assessments/[id]/page.tsx | College Admin Settings props carry other colleges' branch and batch names (M3) | Low sensitivity | Build from visible rows | No |
| Minor | Misc (M4-M7, M10, M12, T3-T6 minors) | `candidateWhere` untyped; csv name via xlsx helper; new branches reported even if rows fail; HR edit drops inactive colleges' rows; "Remove them" checkbox below Submit; removal count outside tx; CollegePicker stale `selected`/focus/generic catch; export name no longer lowercases title; `access.ts` comment; college-list merge race; live summary shows the would-be grid | Polish or negligible | See final-review.md | No |
| Note | Owner sign-off (M11) | A College Admin can no longer narrow a platform-wide assessment to their branches (only Remove) | Design-flagged behaviour loss | Accepted with design approval (DESIGN section 6; user said "Approve design"); recorded in CHANGELOG | Accepted |

## Final Review
- Requirements satisfied? Yes. FR-001, FR-002, FR-002a-f, FR-003 to FR-008 and BR-001 to BR-007 are met. AC-001 to AC-008 and AC-002a-e passed in the Task 9 run; AC-009 was a partial fail, now covered by unit tests.
- Existing features preserved? Yes. AC-006: the unfiltered ranks and percentiles for 60 rows are identical to the pre-change SQL baseline, and `cohortPercentile` is the old formula unchanged.
- Security reviewed? Yes. Signed off in the whole-change review (role gates, server-forced College Admin scope on `saveAssessment`, `runImport`, Results, export and Analytics, form values re-derived from stored options). Entry: docs/SECURITY_REVIEW.md, "2026-12-04 - Group targeting and group results". Forged `collegeId`, `colleges`, `branches` and `?college=` checks passed live.
- Performance acceptable? Yes. One `groupBy` plus one `college.findMany` per option query, no N+1; ranking filters in the query. The `[collegeId, department, batch]` index serves the `collegeId` prefix.
- Documentation updated? Yes (API_CONTRACTS, GLOSSARY, DATA_MODEL, PROJECT_MAP, SECURITY_REVIEW, CHANGELOG, memory/).
- Known issues disclosed? Yes: memory/KNOWN_ISSUES.md and the open minors above.

### Requirement status
| Requirement | Status |
|---|---|
| FR-001 Who-takes-this options (merged, de-duplicated, case-insensitive) | Done (AC-001, AC-002) |
| FR-002, FR-002a Row derivation, replace in one tx, removal warning | Done (AC-002, AC-002a) |
| FR-002b Assignments tab list-only | Done |
| FR-002c HR edits colleges | Done (AC-002b) |
| FR-002d College picker with "+ Add college" last | Done (AC-002c, AC-002d) |
| FR-002e Upload to one chosen college | Done (AC-002c, AC-002e) |
| FR-002f Upload auto-adds branches and batches | Done (AC-002c, AC-002e) |
| FR-003, FR-004 Results filters, group rank and percentile | Done (AC-004) |
| FR-005 Export with filters and group in file name | Done (AC-005) |
| FR-006 Analytics filters | Done (AC-008) |
| FR-007 Filters in URL | Done |
| FR-008 "Branch" label | Done |
| BR-001 to BR-003 Scope and roles | Done (AC-007, Interviewer check) |
| BR-004 Not set | Done |
| BR-005 Unknown filters never error | Done after I1 and F2 fixes; re-checked live (TESTS.md section 6) |
| BR-006, BR-007 Colleges only created deliberately; one upload = one college | Done |
| AC-009 Unit tests | Done after the fix wave (236 tests) |

### Fix wave verified live
A live re-check on a throwaway stack passed I1 (repeated params on Results and Analytics, HTTP 200, first value used), F2 (the "No candidates match these filters." wording) and I2 (a student stored as `cse` sees a test assigned to `CSE`, and Results and Analytics include them). The singular message and the disabled file input are covered by code review and the build only.

## Report
Summary: group targeting (college x branch x batch) in the assessment form, HR-managed colleges, per-college upload that auto-adds branches and batches, group-relative rank and percentile on Results, export and Analytics.
Files changed: 28 in src/ plus docs, tests and specs (see the staged diff).
Tests: `npm test` 236/236, typecheck, lint and build clean; 14 AC run on a throwaway Docker stack (TESTS.md).
Known risks: the open minors above and memory/KNOWN_ISSUES.md.
Outstanding: HR "Notify students" button (next feature).
