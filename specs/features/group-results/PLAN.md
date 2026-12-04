# Group targeting and group results Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HR and Super Admin tag an assessment to colleges, branches and batches in its form, manage colleges (with "+ Add college" in every college dropdown), upload students per college with branches/batches added automatically, and read results, export and analytics filtered and ranked by group.

**Architecture:** Pure helpers in `src/lib/groups.ts` (merge, expand, filter parsing) are unit-tested; one server module `src/lib/groups-server.ts` reads options from Postgres. The group filter goes into the existing `rankings()` query so rank and percentile become group-relative. No schema change.

**Tech Stack:** Next.js 14 (App Router, server actions), Prisma 6 / Postgres 16, TypeScript strict, node:test via tsx.

**Spec:** [SPEC.md](SPEC.md) (Approved 2026-12-04), [DESIGN.md](DESIGN.md) (approved 2026-12-04).

## Global Constraints
- No schema change, no migration.
- No new dependency.
- No commits or pushes unless the user asks; a task's last step is "stage" only.
- College Admin scope is enforced on the server in every action, page and route, whatever the form or URL says.
- UI label "Branch" on the assessment form, Assignments tab, Results, export header, Analytics and upload; storage stays `department`.
- "Not set" filter value is the literal `__none__`.
- Upload branch/batch values: trimmed, max 60 characters, case-insensitive match to an existing value keeps the existing spelling.
- "+ Add college" is the last option of every college dropdown shown to Super Admin and HR; never shown to College Admin.
- Follow docs/DESIGN_SYSTEM.md classes (`input`, `label`, `btn-*`, `Card`, `Empty`); dropdowns keyboard-usable.
- Commands: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.

## Review Focus
1. Branch typed differently across colleges or sheets ("CSE", "cse ", "Cse") → one option, existing spelling kept. Pinned in Task 1 (`mergeValues`, `canonical`) and Task 5 (upload).
2. A College Admin posting another college's id in `colleges`, `collegeId` or `?college=` → ignored, own college used. Pinned in Task 1 (`parseGroupFilter` forced college) and Tasks 5–7 checks.
3. Editing an assessment's groups after students have attempted → attempts and results stay; removing not-yet-attempted students needs the confirm tick. Pinned in Task 6.
4. A chosen branch no chosen college has (stale page, hand-edited form) → rejected with a message, nothing saved. Pinned in Task 1 (`expandGroups.unknown`) and Task 6.
5. Filter with no matching candidates or an unknown value → "No candidates match these filters.", export hidden, no other college's rows. Pinned in Task 7.

---

### Task 1: Pure group helpers

**Files:**
- Create: `src/lib/groups.ts`
- Test: `tests/unit/groups.test.ts`

**Interfaces:**
- Produces:
  - `NOT_SET = "__none__"`
  - `mergeValues(...lists: ReadonlyArray<ReadonlyArray<string | null | undefined>>): string[]` — trim, drop empty, de-duplicate ignoring case keeping the first spelling, sort with `localeCompare(b, undefined, { numeric: true, sensitivity: "base" })`.
  - `canonical(value: string, existing: readonly string[]): string` — the existing spelling if it matches ignoring case, else the trimmed value.
  - `type CollegeGroups = { id: string; name: string; code: string; branches: string[]; batches: string[] }`
  - `type GroupRow = { collegeId: string; department: string; batch: string }` ("" = All)
  - `expandGroups(colleges: CollegeGroups[], branches: string[], batches: string[]): { rows: GroupRow[]; skipped: string[]; unknown: string[] }` — per spec FR-002; rows ordered by college order, then branch order, then batch order as chosen; `skipped` entries exactly `"<CODE> has no <value>"`; `unknown` = chosen values no chosen college has.
  - `removedGroups(old: GroupRow[], next: GroupRow[]): GroupRow[]` — old rows with no equal row in `next`.
  - `type GroupFilter = { collegeId?: string; batch?: string | null; department?: string | null }` (`null` = Not set, `undefined` = All)
  - `parseGroupFilter(q: { college?: string | null; batch?: string | null; dept?: string | null }, forcedCollegeId?: string): GroupFilter` — `forcedCollegeId` wins over `q.college`; `__none__` → `null`; empty/absent → `undefined`.
  - `candidateWhere(f: GroupFilter): Record<string, unknown>` — `{}` for no filter; plain values as `{ collegeId, batch, department }`; each `null` value becomes an entry `{ OR: [{ <field>: null }, { <field>: "" }] }` inside `AND`.
  - `groupFileName(title: string, parts: (string | undefined)[]): string` — `<title>-<parts…>.xlsx`, undefined parts dropped, characters outside `[A-Za-z0-9._-]` become `-`, runs of `-` collapse, trimmed of `-`, base max 120 chars.

- [ ] **Step 1: Failing tests** in `tests/unit/groups.test.ts`:
```ts
test("mergeValues de-duplicates ignoring case and keeps the first spelling", () => {
  assert.deepEqual(mergeValues(["CSE", " ece"], ["cse", "Mech", "", null], ["ECE"]), ["CSE", "ece", "Mech"]);
  assert.deepEqual(mergeValues(["2026", "2025", "2027"]), ["2025", "2026", "2027"]);
});
test("canonical keeps the existing spelling", () => {
  assert.equal(canonical(" cse ", ["CSE", "ECE"]), "CSE");
  assert.equal(canonical("Civil", ["CSE"]), "Civil");
});
const ABC = { id: "a", name: "ABC College", code: "ABC", branches: ["CSE", "ECE"], batches: ["2026"] };
const XYZ = { id: "x", name: "XYZ College", code: "XYZ", branches: ["CSE"], batches: ["2026", "2027"] };
test("expandGroups makes one row per real college x branch x batch (AC-002)", () => {
  const r = expandGroups([ABC, XYZ], ["CSE", "ECE"], ["2026"]);
  assert.deepEqual(r.rows, [
    { collegeId: "a", department: "CSE", batch: "2026" }, { collegeId: "a", department: "ECE", batch: "2026" },
    { collegeId: "x", department: "CSE", batch: "2026" },
  ]);
  assert.deepEqual(r.skipped, ["XYZ has no ECE"]);
  assert.deepEqual(r.unknown, []);
});
test("empty branch or batch means All", () => {
  assert.deepEqual(expandGroups([ABC], [], []).rows, [{ collegeId: "a", department: "", batch: "" }]);
});
test("a college with none of the chosen branches gets no row", () => {
  assert.deepEqual(expandGroups([XYZ], ["ECE"], []).rows, []);
});
test("values no chosen college has are unknown", () => {
  assert.deepEqual(expandGroups([ABC], ["MECH"], ["2030"]).unknown, ["MECH", "2030"]);
});
test("matching ignores case and stores the college's spelling", () => {
  assert.deepEqual(expandGroups([ABC], ["cse"], []).rows, [{ collegeId: "a", department: "CSE", batch: "" }]);
});
test("removedGroups lists old rows not in the new set", () => {
  const cse = { collegeId: "a", department: "CSE", batch: "" }, ece = { collegeId: "a", department: "ECE", batch: "" };
  assert.deepEqual(removedGroups([cse, ece], [cse]), [ece]);
});
test("parseGroupFilter: forced college wins, __none__ is Not set, empty is All", () => {
  assert.deepEqual(parseGroupFilter({ college: "other", batch: "__none__", dept: "" }, "own"), { collegeId: "own", batch: null, department: undefined });
  assert.deepEqual(parseGroupFilter({ college: "a", batch: "2026", dept: "CSE" }), { collegeId: "a", batch: "2026", department: "CSE" });
});
test("candidateWhere maps All, value and Not set", () => {
  assert.deepEqual(candidateWhere({}), {});
  assert.deepEqual(candidateWhere({ collegeId: "a", batch: "2026" }), { collegeId: "a", batch: "2026" });
  assert.deepEqual(candidateWhere({ department: null }), { AND: [{ OR: [{ department: null }, { department: "" }] }] });
});
test("groupFileName drops All parts and unsafe characters", () => {
  assert.equal(groupFileName("Drive 1/Dec", ["ABC", undefined, "CSE"]), "Drive-1-Dec-ABC-CSE.xlsx");
});
```
- [ ] **Step 2:** `npm test` → FAIL (module not found).
- [ ] **Step 3:** Implement `src/lib/groups.ts` with the signatures above.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** `git add src/lib/groups.ts tests/unit/groups.test.ts` (stage only).

### Task 2: Group-relative ranking and option queries

**Files:**
- Create: `src/lib/groups-server.ts`
- Modify: `src/lib/engine/attempt.ts` (`rankings`, ~line 224) and every caller (`grep -rn "rankings(" src`)

**Interfaces:**
- Consumes: `GroupFilter`, `candidateWhere`, `mergeValues`, `CollegeGroups` (Task 1).
- Produces:
  - `rankings(assessmentId: string, filter: GroupFilter = {})` — same return shape; the attempt query's `candidate` where is `candidateWhere(filter)`. Ranks, `cohortPercentile` and `cohortSize` are then over the group. Callers that passed `scope` now pass `{ collegeId: scope }`.
  - `collegeGroups(collegeIds?: string[]): Promise<CollegeGroups[]>` — active colleges (all when undefined), sorted by name; branches = `mergeValues(college.departments, candidate departments)`, batches likewise; one `prisma.user.groupBy({ by: ["collegeId", "department", "batch"], where: { role: "CANDIDATE", collegeId: { in } } })`.
  - `groupOptions(where: { assessmentId?: string; collegeId?: string }): Promise<{ colleges: { id: string; name: string; code: string }[]; batches: string[]; branches: string[]; notSetBatch: boolean; notSetBranch: boolean }>` — from candidates with a SUBMITTED/AUTO_SUBMITTED attempt (on that assessment when given, in that college when given).

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npm test && npm run typecheck` → pass.
- [ ] **Step 3:** AC-006: on a throwaway stack with attempts, Results with no filter shows the same ranks and percentiles as before the change (export before/after and diff).
- [ ] **Step 4:** stage.

### Task 3: HR manages colleges

**Files:**
- Modify: `src/lib/access.ts` (`SUPER_ONLY_PAGES` drops `/console/colleges`), `tests/unit/access.test.ts`
- Modify: `src/app/console/colleges/page.tsx` (`requireRole("SUPER_ADMIN", "HR")`; Deactivate button only for Super Admin), `src/components/Sidebar.tsx` (Colleges visible to HR)
- Modify: `src/app/console/actions.ts` — `saveCollege` allows Super Admin and HR and returns `data: { id, name, code }`; `toggleCollege` stays `superOnly()`

**Interfaces:**
- Produces: `saveCollege(_, f)` success `{ ok: true, message: string, data: { id: string; name: string; code: string } }` (used by Task 4).

- [ ] **Step 1:** In `access.test.ts`, expect `SUPER_ONLY_PAGES` to equal `["/console/settings", "/console/admins"]` and HR to be allowed `/console/colleges`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test`, typecheck → pass. Browser as HR (AC-002b): Colleges opens; add XYZ with branches CSE, ECE and batch 2026; edit it; no Deactivate button. As College Admin: `/console/colleges` still 404.
- [ ] **Step 5:** stage.

### Task 4: CollegePicker with "+ Add college"

**Files:**
- Create: `src/components/CollegePicker.tsx` (client)

**Interfaces:**
- Consumes: `saveCollege` (Task 3).
- Produces: `CollegePicker({ name, mode, colleges, value, onChange, canAdd })` where `name: string` (hidden input name), `mode: "single" | "multi"`, `colleges: { id: string; name: string; code: string }[]`, `value?: string[]`, `onChange?: (ids: string[], added?: { id: string; name: string; code: string }) => void`, `canAdd: boolean`.
  - Renders one hidden input `name=<name>` per selected id.
  - Single: native `<select>` (placeholder "Choose a college", colleges sorted by name as "Name (CODE)"), last option "+ Add college" when `canAdd`.
  - Multi: `<details>` dropdown with a checkbox per college, last row "+ Add college" when `canAdd`; summary shows "n selected" or "Choose colleges".
  - "+ Add college" shows an inline panel (name, code, city, branches, batches; Save, Cancel) that builds a `FormData` and calls `saveCollege`; error shown inline; on success the college is added, selected, and passed to `onChange` as `added`. No nested `<form>`; Enter in the panel saves the panel, not the outer form.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npm run typecheck && npm run lint` → pass (behaviour verified in Tasks 5 and 6).
- [ ] **Step 3:** stage.

### Task 5: Upload per college, auto-add branches and batches

**Files:**
- Modify: `src/lib/students.ts` (`StudentCtx`, `CollegeInfo`, `validateStudentRows`), `tests/unit/students.test.ts`
- Modify: `src/lib/sheets.ts` (`STUDENT_COLUMNS` without `"college code"`); `src/app/api/templates/[kind]/route.ts` example row
- Modify: `src/app/console/actions.ts` `runImport`
- Modify: `src/components/ImportCandidates.tsx`, `src/app/console/candidates/page.tsx` (pass active colleges and `canAdd`)

**Interfaces:**
- Consumes: `canonical`, `mergeValues` (Task 1); `CollegePicker` (Task 4).
- Produces:
  - `StudentCtx = { college: CollegeInfo; byCollegeRoll; byLoginId; emailsInUse }` (drops `actorRole`, `ownCollegeId`, `colleges`); `CollegeInfo` gains `batches: string[]`.
  - `validateStudentRows(rows, ctx)` returns `{ valid, rejected, newBranches: string[], newBatches: string[] }`. Every row uses `ctx.college`. Department and batch = `canonical(value, existing ∪ new values seen earlier in the sheet)`. Over 60 chars → rejected `"Branch is too long (max 60)."` / `"Batch is too long (max 60)."`. Unknown values are never rejected.
  - `importStudents` field `collegeId`: Super Admin/HR must send an active college id, else `{ error: "Choose a college." }`; College Admin always uses their own. The sheet no longer needs `college code`. After the commit loop, when `newBranches` or `newBatches` is non-empty: `college.update({ departments: mergeValues(old, newBranches), batches: mergeValues(old, newBatches) })`. Success `data` gains `newBranches`, `newBatches`.
  - `ImportCandidates({ isHr, colleges, canAdd })`: Super Admin/HR see `CollegePicker` single (`name="collegeId"`) above the file input, Import disabled until chosen. CSV placeholder `name,roll number,email,department,batch\nAsha Rao,CSE101,asha@college.edu,CSE,2026`. Help text: "Required: name, roll number. Optional: email, department (branch), batch. New branches and batches are added to the college." Result shows "New branches: …" and "New batches: …" when non-empty.

- [ ] **Step 1: Failing tests** in `students.test.ts` (replace the multi-college cases):
```ts
test("rows go to the chosen college; a college code column is ignored", () => {
  // cells include "college code": "OTHER"; expect valid[0].collegeId === ctx.college.id
});
test("unknown branch and batch are accepted and reported once", () => {
  // two rows with department "MECH", batch "2027"; college lists ["CSE"], ["2026"]
  // expect newBranches ["MECH"], newBatches ["2027"], rejected []
});
test("branch spelling follows the college", () => {
  // college departments ["CSE"], cell " cse " -> valid[0].department === "CSE", newBranches []
});
test("a branch over 60 characters is rejected", () => {
  // expect rejected[0].reason === "Branch is too long (max 60)."
});
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement library, action, template and component.
- [ ] **Step 4:** `npm test`, typecheck, lint → pass. Browser (AC-002c): as HR the College dropdown's last option is "+ Add college"; add NEWC; upload a sheet with branch MECH and batch 2027 and no college code → students under NEWC, MECH and 2027 on NEWC, result lists them. AC-002e: College Admin upload with a new branch adds it; no dropdown shown.
- [ ] **Step 5:** stage.

### Task 6: "Who takes this" in the assessment form

**Files:**
- Create: `src/components/GroupPicker.tsx` (client)
- Modify: `src/components/AssessmentForm.tsx`; `src/app/console/assessments/new/page.tsx`; Settings and Assignments tabs in `src/app/console/assessments/[id]/page.tsx`
- Modify: `src/app/console/actions.ts` — `saveAssessment`; delete `addAssignment`; keep `removeAssignment`

**Interfaces:**
- Consumes: `expandGroups`, `removedGroups`, `CollegeGroups`, `GroupRow` (Task 1); `collegeGroups` (Task 2); `CollegePicker` (Task 4).
- Produces:
  - `AssessmentFormValues.groups: { colleges: string[]; branches: string[]; batches: string[] }`; for an existing assessment derived from its assignments (distinct collegeIds; distinct non-empty departments and batches).
  - `GroupPicker({ options, value, collegeAdmin, canAdd })` with `options: CollegeGroups[]`, `value` as above, `collegeAdmin: boolean`. Hidden inputs `colleges`, `branches`, `batches` (repeated). College Admin: no College picker, own college preset. Branch/Batch: `<details>` checkbox dropdowns listing `mergeValues` of the chosen colleges' lists, each option suffixed with the college codes that have it when more than one college is chosen. Live summary from `expandGroups`: "Creates n groups: ABC·CSE·2026, …" then each `skipped` line; "Choose at least one college." when none. A college added via "+ Add college" joins `options` with its typed branches/batches.
  - `saveAssessment` order: existing validation → `colleges = collegeAdmin ? [u.collegeId] : f.getAll("colleges")`; `opts = collegeGroups(colleges)`; if `opts.length !== colleges.length` or 0 → `"Choose at least one college."`; `expandGroups(opts, f.getAll("branches"), f.getAll("batches"))`; `unknown` → `"<values> isn't a branch or batch of any chosen college."`; no rows → `"None of the chosen colleges has those branches and batches."`; on edit, `removedGroups(oldRows, rows)` → count candidates in removed groups who have no attempt on this assessment and are not covered by a kept row; if > 0 and `f.get("confirmRemoval") !== "on"` → `{ error: "This removes <n> students who haven't attempted yet. Tick 'Remove them' to save." }` (the form then shows a "Remove them" checkbox named `confirmRemoval`). Then one `prisma.$transaction`: assessment create/update, `assessmentAssignment.deleteMany({ where: { assessmentId } })`, `createMany({ data: rows })`. Audit adds `groups: rows.length`. Old College-Admin-only auto-assignment on create is replaced by this.
  - Assignments tab: table College, Branch, Batch, Remove; no add card; link "Edit groups" to `?tab=settings` when `canEdit`.

- [ ] **Step 1:** Implement (pure logic already tested in Task 1).
- [ ] **Step 2:** `npm test`, typecheck, lint → pass.
- [ ] **Step 3:** Browser: AC-001 (branch options come from students when the college record has none), AC-002 (ABC+XYZ, CSE+ECE, 2026 → exactly three rows and "XYZ has no ECE"), AC-002a (edit after an attempt: results stay; removing a not-yet-attempted group asks for the tick), AC-002d ("+ Add college" last, other fields kept, new college selected), AC-003 (ABC CSE 2026 student sees it, ABC ECE 2026 student does not). Review Focus 4: post a branch no chosen college has (devtools) → error, nothing saved.
- [ ] **Step 4:** stage.

### Task 7: Results tab and export filters

**Files:**
- Modify: Results in `src/app/console/assessments/[id]/page.tsx` (`searchParams` gains `college`, `batch`), `src/app/api/export/assessment/[id]/route.ts`, `tests/unit/export-columns.test.ts`

**Interfaces:**
- Consumes: `parseGroupFilter`, `groupFileName`, `NOT_SET` (Task 1); `rankings(id, filter)`, `groupOptions` (Task 2).
- Produces:
  - Results: GET form with College (hidden for College Admin), Batch, Branch selects ("All" first, "Not set" when present), Apply; line "<n> candidates"; empty state "No candidates match these filters." with Export hidden; Export link carries `college`, `batch`, `dept` (set values only). Rows from `rankings(id, parseGroupFilter(q, collegeScope(u)))`.
  - The read-only team view (Interviewer/Viewer, `readOnly` Results, ~line 32) passes the same three params (spec BR-003); no new access.
  - Export: same filter; file name `groupFileName(a.title, [collegeCode, batch, branch])`; header "Department" → "Branch".

- [ ] **Step 1:** Update `export-columns.test.ts`: header contains "Branch" and not "Department".
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Implement.
- [ ] **Step 4:** `npm test`, typecheck → pass. Throwaway stack: AC-004 (two colleges × two batches; College A + Batch X → only A/X, ranks from 1, percentile within A/X), AC-005 (export has the same rows, ranks, percentiles), AC-006 (no filters → unchanged), AC-007 (College Admin `?college=<other>` on Results and export → own college only), Review Focus 5 (unknown value → empty message, no export link).
- [ ] **Step 5:** stage.

### Task 8: Analytics filters

**Files:**
- Modify: `src/app/console/analytics/page.tsx`

**Interfaces:**
- Consumes: `parseGroupFilter`, `candidateWhere` (Task 1); `groupOptions({ collegeId })` (Task 2).
- Produces: page takes `searchParams: { college?, batch?, dept? }`; attempt query adds `candidate: candidateWhere(parseGroupFilter(q, scope))`; same three selects + Apply; "Mean IQ by branch" (renamed); "Mean IQ by college" when College is All and the user is Super Admin/HR; "Mean IQ by batch" when Batch is All; existing empty state for no matches.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** typecheck, lint, build → pass.
- [ ] **Step 3:** AC-008: one college + batch → counts and means match a psql count for that group.
- [ ] **Step 4:** stage.

### Task 9: Docs, security review, full verification

**Files:**
- Modify: `docs/API_CONTRACTS.md` (saveAssessment fields, saveCollege for HR, addAssignment removed, importStudents `collegeId`, export params; People line "except settings, colleges and staff users" → "except settings and staff users; HR edits colleges but cannot deactivate them"), `docs/SECURITY_REVIEW.md`, `docs/DATA_MODEL.md` (no change; options = record ∪ students), `docs/GLOSSARY.md` (Branch = department), `docs/PROJECT_MAP.md`, `CHANGELOG.md`, `memory/PROJECT_CONTEXT.md`, `memory/SESSION_HANDOFF.md`
- Create: `specs/features/group-results/TESTS.md`, `specs/features/group-results/REVIEW.md`

- [ ] **Step 1:** `npm test && npm run typecheck && npm run lint && npm run build` → green; summary in TESTS.md.
- [ ] **Step 2:** Throwaway Docker stack (`docker compose -p grpcheck …`; never the live `iq-platform` project or its volume; `DOCKER_BUILDKIT=0 docker build` if BuildKit hangs): run AC-001…AC-009 and AC-002a…e; record each in TESTS.md; remove the throwaway project after.
- [ ] **Step 3:** Reviews: repo code-reviewer skill, ecc:typescript-reviewer, ecc:security-reviewer (role scope and input touched); findings in REVIEW.md; fix Critical/Important.
- [ ] **Step 4:** SPEC `Status: Done`, CHANGELOG, memory files, tick TASKS.md. Stage only; commit when the user asks.
