# TESTS: group targeting and group results

Spec: [SPEC.md](SPEC.md). Run date: 2026-12-04 (Task 9, verification only, no product code changed).
Code under test: the staged Tasks 1-8 (index tree 02ed628).

## 1. Commands and results

| Command | Result |
|---|---|
| `npm test` | PASS: 230 tests, 0 fail |
| `npm run typecheck` | PASS: `tsc --noEmit`, no errors |
| `npm run lint` | PASS: "No ESLint warnings or errors" |
| `npm run build` | PASS: exit 0, all routes built |

Throwaway stack: `docker compose -p grpcheck -f docker-compose.yml -f <scratchpad>/grpcheck.override.yml up -d --build`,
app on host port 3210 (override `ports: !override ["3210:3100"]`, merged config checked first), fresh
volume `grpcheck_pgdata`, demo seed (seed password from `prisma/seed.ts`). Removed afterwards with
`docker compose -p grpcheck ... down -v`; the live `iq-platform` app/db containers were not touched and
were still running afterwards.

Browser: Playwright MCP against http://localhost:3210. Forged requests: hidden inputs injected into the
real forms before submit, or server-action calls with `fetch` from the page (same encoding the client
uses). Cross-checks: `psql` in the grpcheck db container only.

Test data created in the stack: colleges XYZ (CSE, ECE then edited to CSE; 2026) and ABC (no lists)
via the HR Colleges page; NEWC via "+ Add college" on the upload screen; FORMC via "+ Add college" in the
assessment form. Students uploaded by HR: ABC (7 rows: CSE/ECE/`cse`/no branch, 2026/2027, plus an
ignored `college code` column with value XYZ), XYZ (2 CSE 2026), NEWC (xlsx, 2 MECH 2027). After the ABC
upload, ABC's record lists were blanked in SQL to reproduce AC-001's "record has no branches" case.
Scored attempts for the AC002 assessment were inserted in SQL. Seed benchmark "Orientation Reasoning
Benchmark" (60 scored attempts, NIT/RVU/WCAS, batches 2025-2027) used for AC-004/005/006/008.

## 2. Acceptance criteria

| AC | How tested | Result | Evidence |
|---|---|---|---|
| AC-001 | ABC record lists empty in DB; students have CSE, ECE. HR: New assessment, tick ABC, open Branch/Batch, pick CSE + 2026, save | PASS | Branch options `CSE, ECE`, Batch `2026, 2027`; summary "Creates 1 group: ABC·CSE·2026"; DB: one row ABC/CSE/2026 |
| AC-002 | HR: ABC + XYZ, CSE + ECE, 2026, save. Then three forged posts (extra hidden `branches=MECH`, `batches=1999`, `colleges=does-not-exist`) | PASS | Live note "XYZ has no ECE" before save; option ECE labelled "ABC", CSE "ABC, XYZ"; DB rows exactly ABC/CSE/2026, ABC/ECE/2026, XYZ/CSE/2026. Forged: action returned `MECH isn't a branch or batch of any chosen college.`, `1999 isn't …`, `Choose at least one college.`; no assessment created; error shown, form kept |
| AC-002a | AC002 had attempts for A001, A002, A004 (ECE), X001. Settings: untick ECE, save; tick "Remove them", save. Then a description-only save | PASS | First save: `This removes 1 students who haven't attempted yet. Tick 'Remove them' to save.` (only A005; A004 attempted, so not counted). Second save OK; rows now ABC/CSE/2026, XYZ/CSE/2026; A004's attempt still SUBMITTED and still ranked (4th) on Results. Description-only save sent no `groupsChanged`, rows unchanged (audit has no `groups` key) |
| AC-002b | HR opens /console/colleges, creates XYZ (CSE, ECE / 2026) and ABC, then edits XYZ (city, then branches to CSE) | PASS | "College created." / "College updated."; DB updated; AuditLog has 2 `create` + 2 `update` college rows by hr@axiom.test; no Deactivate button for HR |
| AC-002c | HR upload screen: College dropdown options; choose "+ Add college", add NEWC (with text already typed in the CSV box); upload newc.xlsx (no college code column, MECH/2027); then New assessment, tick NEWC | PASS | Options: active colleges sorted by name, "+ Add college" last, inactive colleges absent; Import disabled until chosen. NEWC added and selected (hidden `collegeId` = NEWC id), typed text kept. Result "2 created … New branches: MECH / New batches: 2027"; DB students NEWC-N001/N002 under NEWC, NEWC lists {MECH}/{2027}. Form offers NEWC → Branch MECH, Batch 2027 |
| AC-002d | New assessment: fill title, description, duration 33, question count 7, a category weight, tick NEWC + MECH; "+ Add college" FORMC (IT / 2026), Save | PASS | All typed fields kept after the add (revalidatePath did not reset the form); FORMC checked and in hidden `colleges`; NEWC and MECH still checked; Branch now offers IT (FORMC) and MECH (NEWC); "+ Add college" is the last item |
| AC-002e | admin@nit.test on /console/candidates; upload nit-ca.csv with new branch AERO, with a forged hidden `collegeId` = XYZ injected into the form | PASS | No College select, no "+ Add college". Result "1 created … New branches: AERO"; DB: NIT-NA01 under NIT, NIT lists now include AERO; XYZ unchanged (forged id ignored) |
| AC-003 | AC001 (ABC/CSE/2026) published; signed in as students (passwords set in SQL) and opened /me | PASS | ABC-A001 (CSE 2026) sees "AC001 ABC CSE 2026"; ABC-A004 (ECE 2026), ABC-A006 (CSE 2027), ABC-A007 (no branch, 2026), XYZ-X001 do not |
| AC-004 | HR Results on the benchmark, College = NIT, Batch = 2026, Apply; compared with SQL `rank() over (order by round(ability*1000) desc)` and `(n-rank)/(n-1)` within NIT/2026 | PASS | "8 candidates"; ranks 1,2,3,4,5,5,7,8 (tie inside the group) with %ile 100, 85.7, 71.4, 57.1, 42.9, 42.9, 14.3, 0: identical to SQL. URL kept `college=…&batch=2026` (FR-007) |
| AC-005 | `GET /api/export/assessment/<id>?college=<NIT>&batch=2026` (the screen's Export href) | PASS | Same 8 rows, ranks and Cohort percentile as the screen; header uses "Branch"; file `Orientation-Reasoning-Benchmark-Autumn-2026-NIT-2026-results.csv` (All parts omitted). Unknown filters: 200, 0 rows; Results screen hides Export when 0 match |
| AC-006 | Results with no filters, all 60 rows, diffed against the SQL baseline of the pre-change rule; code diff checked | PASS | `diff` of (roll, rank, percentile) for 60 rows: identical. `rankings()` with no filter passes `candidate: {}` (same query as before) |
| AC-007 | admin@nit.test: Results `?college=<WCAS>`, export `?college=<WCAS>`, Analytics `?college=<WCAS>`, AC002 (not assigned to NIT) page/export; New assessment with forged hidden `colleges` = XYZ, WCAS, and with forged `branches=BBA` | PASS | Results: 24 candidates, all NIT, no College select. Export: 24 rows all NIT, file name `…-NIT-results.csv`. Analytics: "Your college's scored attempts", 24 attempts (NIT only). AC002: page 404, export 404. Forged colleges: assessment saved with a single NIT row. Forged BBA: `BBA isn't a branch or batch of any chosen college.` CA form shows NIT only, no "+ Add college" |
| AC-008 | Analytics, College = NIT, Batch = 2026, Apply; compared with SQL | PASS | Screen: 8 attempts, mean IQ 104, SD 7.6, accuracy 56%, integrity<80 25%, by branch MECH 112, CIVIL 103, CSE 102, ECE 98 (n=2 each). SQL: 8, 103.63, 7.6, 56, 25 and the same branch means. Unfiltered: 64 |
| AC-009 | Unit tests read and run | FAIL (partial) | Covered: `tests/unit/groups.test.ts` "mergeValues de-duplicates ignoring case and keeps the first spelling", "canonical keeps the existing spelling", "expandGroups makes one row per real college x branch x batch (AC-002)", "empty branch or batch means All", "a college with none of the chosen branches gets no row", "values no chosen college has are unknown", "matching ignores case and stores the college's spelling", "duplicate chosen values give one row", "empty-string choices mean All", "unknown values are not skipped; known-elsewhere values still are", "parseGroupFilter …", "candidateWhere …". Ranking: only `tests/unit/rankings.test.ts` "rankRows: ties share a rank, next rank skips" and "rankRows: empty" (generic `rankRows`). **No unit test covers group percentiles or a group of one**: the percentile rule lives inside the DB-bound `rankings()` (src/lib/engine/attempt.ts:236-238). Both were verified at runtime only (AC-004 tie; group of one below) |

## 3. Extra checks deferred from Tasks 3-8

| Check | Result | Evidence |
|---|---|---|
| `saveCollege` role gate | PASS | Server-action call with the saveCollege action id: HR → `{"ok":true,"message":"College created.",…data:{id,name,code,…}}`; College Admin, Interviewer, Viewer → not-found render, no college created (DB); College Admin editing XYZ by id → rejected, XYZ unchanged |
| "+ Add college" in the assessment form keeps other fields (revalidatePath) | PASS | See AC-002d |
| Forged `collegeId` on upload by a College Admin | PASS | See AC-002e |
| Forged/inactive `collegeId` on upload by Super Admin | PASS | Inactive college id and a non-existent id → "Choose a college." (HR hit the existing import rate limit "Too many imports" after 3 uploads, so this ran as admin@axiom.test) |
| Forged branch posted to `saveAssessment` | PASS | See AC-002 (HR) and AC-007 (College Admin) |
| Removal-warning count | PASS | See AC-002a: counts only active students in removed groups with no attempt (1). Wording "1 students" (plural) is a cosmetic nit |
| College Admin `?college=<other>` on Results / export / Analytics | PASS | See AC-007 |
| Unknown filter values (BR-005) | PASS on Results/export; FAIL (wording) on Analytics | Results `?college=nope`, `?batch=1999`, `?dept=ZZZ`, `?batch=__none__`: 200, "0 candidates / No candidates match these filters.", no Export link. Export: 200, header only. Analytics `?college=nope` / `?batch=1999`: 200 but says "No scored attempts yet — Analytics appear once candidates complete assessments." |
| Repeated filter params (`?batch=2026&batch=2027`, `?college=a&college=b`, `?dept=CSE&dept=ECE`) | **FAIL** | Results tab and Analytics: HTTP 500 "Application error", server log `PrismaClientValidationError … Argument department: … provided (String, String)`. Export is fine (uses `searchParams.get`, first value). Breaks BR-005 ("never an error") |
| `?dept=` legacy export links | PASS | `?dept=CSE` → 200, 6 CSE rows ranked 1..6 within CSE, percentiles 100..0, file `…-CSE-results.csv` |
| "Not set" (BR-004) and group of one | PASS | AC002 with ABC-A007 (no branch) attempt: Branch filter offers "Not set"; `?dept=__none__` → "1 candidate", rank 1, %ile 100; export `…-Not-set-results.csv` same row |
| Interviewer read-only results with filters (BR-003) | PASS | Interviewer (team member) on the benchmark with NIT/2026: filters shown, same 8 rows/ranks as HR, "Read-only"; export 404; non-member assessment 404 |
| Assignments tab (FR-002b, FR-008) | PASS | Lists College/Branch/Batch rows with Remove; no "Add assignment" card; column header "Branch" |
| Students template drops `college code` | PASS (code + served) | `/api/templates/students.xlsx` 200; route columns `name, roll number, email, department, batch` |
| Same branch typed differently (`cse` vs `CSE`) | PASS | ABC upload row `cse` stored as `CSE`; Branch options show CSE once |
| College with no branches/batches | PASS | Form shows "All. No branches yet: upload students or add them on the college." |

## 4. Not checked
- Keyboard-only use of the checkbox dropdowns and screen-reader labels (only role/label presence seen).
- Mobile/tablet layouts.
- Upload screen: the file input is not disabled before a college is chosen (DESIGN §4 says file and Import); Import is disabled, so nothing can be sent. Listed as a minor.

## 5. Fix wave (2026-12-04)
Fixes for final-review.md (I1-I3, M1) and task-9-ac-failures.md (F1-F3, cosmetics).

| # | Fix | Where | New / changed tests |
|---|---|---|---|
| I1 / F1 | Repeated params (`?batch=a&batch=b`, same for `college`, `dept`) take the first value instead of a 500; values trimmed | `firstParam` + `parseGroupFilter` in src/lib/groups.ts; page `searchParams` typed `string \| string[]` in assessments/[id]/page.tsx and analytics/page.tsx | groups.test.ts "parseGroupFilter: repeated params take the first value (BR-005), values are trimmed" |
| I2 | Branch/batch match candidates without case (college exact; Not set stays null-or-"" exactly) | `candidateWhere` (`{ equals, mode: "insensitive" }`), `assessmentsForCandidate`, saveAssessment removal count, `matchesAssignment` (team candidate view and credentials email test title) | groups.test.ts "candidateWhere maps All, value and Not set" (updated shape), "candidateWhere: branch and batch match without case, college stays exact"; access.test.ts "matchesAssignment: branch and batch compare trimmed and without case" |
| I2 (upload) | Upload canonicalises against the college record ∪ its students' existing values, so `CSE` reuses an existing `cse` | `runImport` in src/app/console/actions.ts (one `groupBy`, merged with `mergeValues`) | Covered by existing students.test.ts canonical tests (pure part unchanged); not run live |
| I3 | Docs: API_CONTRACTS, SECURITY_REVIEW (2026-12-04 entry), GLOSSARY, DATA_MODEL, PROJECT_MAP, CHANGELOG | docs/, CHANGELOG.md | n/a |
| M1 / F2 | Analytics with filters and no match says "No candidates match these filters." | src/app/console/analytics/page.tsx | not run live |
| F3 / AC-009 | Percentile rule extracted to pure `cohortPercentile(rank, n)`; `rankings()` uses it, formula unchanged | src/lib/engine/subjects.ts, src/lib/engine/attempt.ts | rankings.test.ts "cohortPercentile: a filtered group ranks 1..n with percentiles 100..0", "…ties share rank and percentile", "…a group of one is rank 1, percentile 100" |
| Cosmetic | "This removes 1 student who hasn't attempted yet." for n = 1; plural text unchanged for n > 1 | src/app/console/actions.ts | not run live |
| Cosmetic | Upload file input disabled until a college is chosen (Super Admin/HR) | src/components/ImportCandidates.tsx | not run live |

AC-009 is now covered by unit tests (was FAIL partial).

Commands (after all code edits):
- `npm test`: 236 tests, 236 pass, 0 fail (was 230).
- `npm run typecheck`: clean.
- `npm run lint`: "No ESLint warnings or errors".
- `npm run build`: compiled successfully, 28/28 static pages, exit 0.

Not re-run in a browser: the fix wave was verified by unit tests, typecheck and build only (no Docker stack in this wave). Re-run F1 (repeated params), F2 and a `cse`/`CSE` student check on the next live pass.

## 6. Fix-wave live re-check (2026-12-04)
Throwaway stack `-p grpcheck` on port 3210, built from the working tree; demo seed; Playwright (admin@axiom.test). Torn down with `down -v`.

| check | result | evidence |
|---|---|---|
| 1. Repeated params (`batch`, `college`, `dept`) on Results and Analytics | PASS | All 6 URL pairs returned HTTP 200; page text of `?x=a&x=b` is identical to `?x=a` (first value used). Results checked on the assessment that has attempts, Analytics on the platform page. |
| 2a. Analytics with an unknown filter (`?batch=1999`) | PASS | HTTP 200, text "No candidates match these filters." |
| 2b. Analytics, no filter, empty Attempt table | PASS | HTTP 200, text "No scored attempts yet" ("Analytics appear once candidates complete assessments."). Attempts were removed in the throwaway DB only. |
| 3. Case-insensitive branch: college ABC, students with department `cse` (psql), test assigned to ABC / "CSE" / All batches | PASS | `cse1@abc.test` dashboard (/me) lists "Quick Cognitive Screener" under Assigned. Results with `college=ABC&dept=CSE`: 1 candidate (cse2, scored, IQ 96). `dept=ECE`: "No candidates match these filters." Analytics `dept=CSE`: Scored attempts 1, Mean IQ 96, branch row `cse n=1`. |

Notes: the Branch dropdown lists the stored value `cse`; the URL value `CSE` still matched. Demo data was seeded, so check 2b needed the attempts deleted in the throwaway DB. The `?college=` param takes the college id.
