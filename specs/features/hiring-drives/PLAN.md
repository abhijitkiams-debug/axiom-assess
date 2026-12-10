# Hiring drives, Part 1 (roles and resumes) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Students carry the job roles they opted for (from the upload sheet or set by HR), HR filters by role everywhere students are listed, and HR can attach a resume file or a resume link.

**Architecture:** Two new tables (`JobRole`, `StudentJobRole`) and one column (`CandidateProfile.resumeUrl`), applied by `db push` at container start. Pure parsing lives in `src/lib/job-roles.ts`; the upload, filters, CSV and pages call it. The HR resume upload reuses the candidate upload's checks through one extracted helper.

**Tech Stack:** Next.js 14 App Router (server actions), Prisma 6, Postgres, zod, `node --test` with tsx.

**Spec:** `specs/features/hiring-drives/SPEC.md` (Approved), section 6 Part 1, section 10 AC-1.x.

## Global Constraints
- Code names: `JobRole` / `jobRole` (the word `Role` is already the staff-role enum). UI says "Roles" on student lists and "Job roles" in Settings.
- Upload columns: `roles` (several, separated by `;` or `,`) and `resume link`. Match role names case-insensitively against **active** roles only.
- Unknown role message, exact: `Unknown role 'SDE2'. Roles: SDE, Data Analyst.` (listed in name order).
- An empty `roles` cell leaves a student's roles unchanged; a non-empty cell replaces them.
- Role names: 2–60 characters, unique case-insensitively, must not contain `;` or `,`.
- Resume link: `http://` or `https://` only, max 500 characters. Message: `Resume link must start with http:// or https:// (max 500 characters).`
- Who edits roles, role list and resumes: `HIRING_ROLES` (Super Admin, HR), checked on the server. College Admins see roles read-only.
- College Admin uploads: `roles` and `resume link` cells are ignored, and the result message adds `Roles and resume links are set by HR; those columns were ignored.` (*my call*: their uploads keep working with the new template.)
- No commits or pushes unless the owner asks. Schema changes recorded in docs/DATA_MODEL.md.

## Review Focus
1. Role filter plus "Select all matching": the bulk id lookup (`matchingCandidateIds`) must apply the role filter, or a bulk reset/delete hits every student. Test in Task 5.
2. Re-upload for passwords with a blank `roles` cell must keep existing roles. Test in Task 3.
3. A role HR turned off, still named in a sheet, is rejected as unknown, but students who already hold it keep it and still show it. Test in Task 3.
4. Resume link `javascript:alert(1)` or `data:` is refused on the server, not only in the form. Test in Task 1.
5. A College Admin calling `setStudentJobRoles` or the HR resume upload directly is refused. Checked in Task 6's browser step and by the role guard in each action.

---

### Task 1: Schema and pure parsers

**Files:**
- Modify: `prisma/schema.prisma` (new `JobRole`, `StudentJobRole`; `CandidateProfile.resumeUrl String?`; `User.jobRoles StudentJobRole[]`)
- Create: `src/lib/job-roles.ts`
- Test: `tests/unit/job-roles.test.ts`

**Interfaces:**
- Produces:
  - `type KnownRole = { id: string; name: string; active: boolean }`
  - `parseRoleCell(cell: string, known: KnownRole[]): { ids: string[] } | { error: string }`: splits on `;`/`,`, trims, drops empties, de-duplicates; `""` gives `{ ids: [] }`.
  - `parseResumeUrl(s: string): { url: string | null } | { error: string }`: `""` gives `{ url: null }`.
  - `roleNameError(name: string): string | null` for the Settings form.
- Schema:
  - `model JobRole { id String @id @default(cuid()); name String @unique; active Boolean @default(true); createdAt DateTime @default(now()); students StudentJobRole[] }`
  - `model StudentJobRole { userId String; roleId String; user User @relation(onDelete: Cascade); role JobRole @relation(onDelete: Cascade); @@id([userId, roleId]); @@index([roleId]) }`
  - Store `name` as typed; case-insensitive uniqueness is enforced in the action (Task 2).

- [ ] **Step 1: Write the failing tests**
```ts
const known = [{ id: "a", name: "SDE", active: true }, { id: "b", name: "Data Analyst", active: true }, { id: "c", name: "Old", active: false }];
assert.deepEqual(parseRoleCell("sde; Data analyst", known), { ids: ["a", "b"] });
assert.deepEqual(parseRoleCell("SDE, SDE,", known), { ids: ["a"] });
assert.deepEqual(parseRoleCell("  ", known), { ids: [] });
assert.deepEqual(parseRoleCell("SDE2", known), { error: "Unknown role 'SDE2'. Roles: Data Analyst, SDE." });
assert.ok("error" in parseRoleCell("Old", known));            // inactive is unknown
assert.deepEqual(parseResumeUrl(""), { url: null });
assert.deepEqual(parseResumeUrl(" https://x.io/cv.pdf "), { url: "https://x.io/cv.pdf" });
for (const bad of ["javascript:alert(1)", "data:text/html,x", "ftp://x", "https://" + "a".repeat(500)]) assert.ok("error" in parseResumeUrl(bad));
assert.equal(roleNameError("SDE"), null);
for (const bad of ["S", "A;B", "A,B", "x".repeat(61)]) assert.ok(roleNameError(bad));
```
- [ ] **Step 2:** `node --import tsx --test tests/unit/job-roles.test.ts`: fails (module missing).
- [ ] **Step 3:** Implement `src/lib/job-roles.ts` and the schema. Use `new URL()` and check `protocol` for links.
- [ ] **Step 4:** Tests pass; `npx prisma validate`; `npx tsc --noEmit -p .` clean.

### Task 2: Job roles list in Settings

**Files:**
- Modify: `src/app/console/actions.ts` (two actions), `src/app/console/settings/page.tsx` (one `Card`)
- Create: `src/components/JobRolesCard.tsx` only if the form needs client state; otherwise plain server-action forms in the page.

**Interfaces:**
- Consumes: `roleNameError`.
- Produces:
  - `addJobRole(_: ActionResult, f: FormData): Promise<ActionResult>`, field `name`; refuses a case-insensitive duplicate with `A role named "SDE" already exists.`
  - `setJobRoleActive(id: string, active: boolean): Promise<void>`
  - Both `requireRole(...HIRING_ROLES)`, both audited (`jobrole.add`, `jobrole.active`), both `revalidatePath("/console/settings")`.

- [ ] **Step 1:** Settings gets a "Job roles" card for HR and Super Admin: the list with a student count each, an Add form, and a Turn off / Turn on button. No delete and no rename (out of scope; turning a role off hides it from new uploads and from the role pickers).
- [ ] **Step 2:** `tsc` and lint clean. Browser check comes in Task 6.

### Task 3: Upload sheet columns

**Files:**
- Modify: `src/lib/students.ts` (`StudentCtx.jobRoles: KnownRole[]`, `StudentCtx.hrFields: boolean`; `StudentRow.jobRoleIds?: string[]`, `StudentRow.resumeUrl?: string`)
- Modify: `src/app/console/actions.ts` `importStudents` (load roles; nested writes)
- Modify: `src/app/api/templates/[kind]/route.ts` (columns add `"roles", "resume link"`; example `"SDE; Data Analyst", ""`)
- Test: `tests/unit/students.test.ts` (extend; create the file if it doesn't exist)

**Interfaces:**
- Consumes: `parseRoleCell`, `parseResumeUrl`.
- Produces: `validateStudentRows` rejects a row on a role or link error (the parser's message); sets `jobRoleIds` only when the cell is non-empty and `ctx.hrFields`; sets `resumeUrl` only when non-empty and `ctx.hrFields`.
- Write: in `write()`, when `jobRoleIds` is set, `jobRoles: { deleteMany: {}, create: ids.map((roleId) => ({ roleId })) }` on update, and `{ create: ... }` on create. When `resumeUrl` is set, `profile: { upsert: { create: { resumeUrl }, update: { resumeUrl } } }` on update, and `{ create: { resumeUrl } }` on create.
- `hrFields = u.role !== "COLLEGE_ADMIN"`; when it is false and any row had a non-empty `roles` or `resume link` cell, append the ignored-columns sentence (Global Constraints) to `message`.

- [ ] **Step 1: Failing tests**:
  - roles cell `"SDE;Data Analyst"` gives `jobRoleIds: ["a","b"]`;
  - empty cell gives `jobRoleIds === undefined`;
  - `"SDE2"` is rejected with the exact message;
  - `"Old"` (inactive) is rejected;
  - a bad link is rejected;
  - with `hrFields: false`, both fields are `undefined` and the row is valid.
- [ ] **Step 2:** Run, see them fail. **Step 3:** Implement. **Step 4:** Tests and `tsc` pass.

### Task 4: Student page (roles editor, HR resume upload and link)

**Files:**
- Create: `src/lib/resume-upload.ts`: `readResumeUpload(req: Request): Promise<{ data: ResumeData } | { error: string; status: number }>`. Moved verbatim from `src/app/api/me/resume/route.ts` lines doing the length checks, formData, size, sniff and the `data` object. The candidate route then calls it; its behaviour is unchanged.
- Modify: `src/app/api/resume/[userId]/route.ts`: add `POST` for `apiUser(...HIRING_ROLES)`, target must be a CANDIDATE, rate limit `resume-hr:${u.id}` 20 per 10 minutes, upsert like the candidate route, audit `resume.upload.hr`. No AI suggestions.
- Modify: `src/app/console/actions.ts`: `setStudentJobRoles(userId: string, roleIds: string[]): Promise<ActionResult>` (ids filtered to existing roles; replaces the set; audit `jobrole.assign`), and `saveResumeUrl(_: ActionResult, f: FormData): Promise<ActionResult>` (fields `userId`, `url`; empty clears it; audit). Both use `requireRole(...HIRING_ROLES)`.
- Modify: `src/app/console/candidates/[id]/page.tsx`:
  - Roles shown for everyone who can open the page.
  - An editor (checkboxes: active roles plus any inactive role the student holds) for HIRING_ROLES only.
  - Resume card: "Upload resume" (file input posting to the new route) and a "Resume link" form, both HIRING_ROLES only.
  - The link renders as `<a target="_blank" rel="noopener noreferrer">` for anyone who sees the resume card today.

- [ ] **Step 1:** Extract `readResumeUpload`; run the existing resume tests (`grep -l resume tests/unit`) and confirm they still pass.
- [ ] **Step 2:** Add the POST route and the two actions. `tsc` and lint clean.
- [ ] **Step 3:** Page changes. The browser check comes in Task 6.

### Task 5: Role filter and Roles columns

**Files:**
- Modify: `src/lib/students.ts` `CandidateFilter.jobRole?: string` and `candidateWhere`: add `jobRoles: { some: { roleId } }`.
- Modify: `src/lib/groups.ts` `GroupFilter.jobRole?: string`, `parseGroupFilter` reads query param `role` (first value; trimmed; empty means none), `candidateWhere(f)` adds the same clause.
- Modify: `src/app/console/actions.ts` `filterSchema`: add `role: z.string().max(40).optional()`, and map it to `jobRole` in `matchingCandidateIds`.
- Modify: `src/app/console/candidates/page.tsx`:
  - Role `<select name="role">` with "All" plus the active roles, after Batch.
  - Pass `role` into `filter` (so `SendSelected` gets it).
  - Roles column after College (names joined by ", ", or "—").
- Modify: `src/app/console/assessments/[id]/page.tsx` `Results`: the same Role select in its filter form, and a Roles column after College.
- Modify: `src/lib/engine/attempt.ts` `rankings`: candidate select adds `jobRoles: { select: { role: { select: { name: true } } } }`.
- Modify: `src/app/api/export/assessment/[id]/route.ts` and `src/lib/export-columns.ts`: append a `Roles` column (names joined by "; "); pass `role` from the query string to `parseGroupFilter`.
- Test: `tests/unit/groups.test.ts` (extend).

- [ ] **Step 1: Failing tests**:
  - `parseGroupFilter({ role: "r1" })` gives `jobRole: "r1"`;
  - `parseGroupFilter({ role: ["r1", "r2"] })` gives `"r1"`;
  - `candidateWhere({ jobRole: "r1" })` includes `jobRoles: { some: { roleId: "r1" } }`;
  - `students.candidateWhere(undefined, { jobRole: "r1" })` includes the same clause;
  - a College Admin scope still wins over `college`.
- [ ] **Step 2:** Run, see them fail. **Step 3:** Implement. **Step 4:** Full test suite, `tsc`, lint pass.

### Task 6: Docs and verification

**Files:** `docs/DATA_MODEL.md`, `docs/SECURITY_REVIEW.md` (hiring-drives Part 1 entry: who edits, link scheme check, HR resume route, College Admin upload ignores HR fields), `CHANGELOG.md`, `specs/features/hiring-drives/TASKS.md`, `specs/features/hiring-drives/TESTS.md`.

- [ ] **Step 1:** `node --import tsx --test "tests/**/*.test.ts"`, `npx tsc --noEmit -p .`, `npm run -s lint` and `npm run -s build` all pass.
- [ ] **Step 2:** Local browser check on the copycheck stack (port 3210), as admin:
  - add roles SDE and Data Analyst;
  - upload a 3-row sheet (two roles, one role, blank), then re-upload with blank roles and confirm the roles are kept;
  - filter Candidates by role, then "Select all matching" and confirm the count;
  - results Role filter and Roles column; CSV has Roles;
  - HR uploads a PDF and saves a link on a student;
  - signed in as a College Admin, no editors, and the upload ignores HR fields with the message.
- [ ] **Step 3:** Record the results in TESTS.md and tick TASKS.md. Stop before commit; the owner decides on commit and deploy.
