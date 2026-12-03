# People (Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HR, Interviewer and Viewer roles with per-assessment teams, candidate profiles with resume upload and AI pre-fill, and an internal comment thread per candidate.

**Architecture:**
- The work extends the Next.js 14 / Prisma app in place.
- Role and team decisions are pure functions in `src/lib/access.ts`, which are unit-tested. Their DB loaders live in `src/lib/access-server.ts`, and every page, action and route calls them (ADR-003).
- Resumes live in a `ResumeFile` table. PDF text comes from `unpdf` and DOCX text from `jszip` (ADR-004). The AI pre-fill goes through the existing provider adapter (ADR-002).
- Schema changes are additive, via `db push` (ADR-001).

**Tech Stack:** Next.js 14 App Router, TypeScript, Prisma 6 / Postgres 16, Tailwind, Zod, `unpdf` (new), `jszip` (now a direct dependency), Node test runner via `tsx`.

**Spec:** [SPEC.md](SPEC.md) · [DESIGN.md](DESIGN.md)

## Approach
The order follows dependencies:
1. Schema, roles and the pure access rules come first, since everything uses them.
2. HR takes over the phase 1 pages, then the Users page.
3. Teams, plus the read-only view for team roles.
4. The candidate profile, then resume storage, then AI suggestions.
5. The console candidate page, then comments.
6. Seed, docs and verification come last.

Each task ends green and runnable with `docker compose up --build`.

## Approvals Needed
- Task 1, Task 2 and Task 4 change permissions, which is security-sensitive. Each task review includes `ecc:security-reviewer` focus, and Task 10 writes the `docs/SECURITY_REVIEW.md` entry.
- Task 6 adds `unpdf`, which the user approved on 2026-12-03. The `docs/SECURITY_REVIEW.md` dependency entry goes in Task 10.
- No commits, pushes or PRs unless the user asks. "Checkpoint" means: run the checks and leave the work staged.

## Global Constraints
- Roles: `SUPER_ADMIN | COLLEGE_ADMIN | CANDIDATE | HR | INTERVIEWER | VIEWER`. Hiring admin = SUPER_ADMIN or HR. Team role = INTERVIEWER or VIEWER (FR-001, FR-006).
- Super Admin only: Settings, Colleges, Users (FR-002). HR: every other phase 1 hiring page, action and route (FR-003).
- Team roles: only assessments they are a member of, read-only. They never see question text, exports, proctor events, snapshots, identity photos or any mutating action (FR-005, DESIGN §3).
- A signed-in user whose role or team doesn't allow a page, action or route gets 404 (`notFound()` / HTTP 404), never a redirect (SPEC §10).
- Role checks go through `src/lib/access.ts` helpers. Don't add new `role === "SUPER_ADMIN"` comparisons outside the Super-Admin-only pages (ADR-003).
- College Admin: own college's profiles, fields only. No resume and no comments (FR-012, FR-016).
- Profile limits:
  - phone;
  - links ≤ 5 (http/https);
  - education ≤ 5;
  - experience ≤ 10;
  - skills ≤ 50;
  - summary ≤ 1,000 chars (FR-008).
- Resume: one per candidate, PDF or DOCX, ≤ 5 MB (5 × 1024 × 1024 bytes). The type comes from the content. Text is capped at 20,000 chars (FR-009, BR-004).
- AI: resume text only in the user message, output validated by `ProfileInput`, 60 s timeout. Suggestions are never saved without the candidate's confirmation (FR-010, BR-005).
- Comments:
  - 1–2,000 chars, newest first;
  - the author may edit or delete within 15 minutes (`now − createdAt < 15 min`);
  - hiring admins may delete any comment;
  - soft delete;
  - never in exports, never shown to candidates or College Admins (FR-013…FR-016).
- Every new or changed server action and route checks access and calls `audit(...)`. `meta` never holds resume text or comment text (BR-006).
- Rate limits:
  - resume upload: 5 per 10 min per user;
  - comment add: 30 per min per user.
- New dependencies allowed: `unpdf`, and `jszip` as a direct dependency at the version already in `package-lock.json`. Nothing else.
- Test command: `npm test`. Also `npm run typecheck`, `npm run lint` and `npm run build`, all run inside `iq-platform/`.

## Review Focus
1. **An assignment narrowed by department or batch:** an Interviewer on assessment A, which is assigned to college C, department CSE. A candidate in C/ECE with no attempt must be denied. A candidate with an attempt on A must be allowed even if the assignment was later removed. → Task 1 tests `candidateView denies other department` and `candidateView allows candidate with attempt`.
2. **Role changed away from a team role while team rows remain:** an Interviewer becomes College Admin. Old `AssessmentMember` rows must grant nothing. → Task 1 test `team membership ignored for non-team roles`.
3. **Hostile resume files:**
   - a `.pdf` that is really text;
   - a zip that isn't a DOCX;
   - a DOCX whose `word/document.xml` declares more than 10 MB uncompressed;
   - an encrypted or corrupt PDF.
   Each must be rejected or give a note, never a 500 or an unbounded memory use. → Task 6 tests in `resume.test.ts`.
4. **Resume file names with quotes, slashes, CR/LF or non-ASCII characters** in `Content-Disposition` must be sanitised. → Task 6 test `safeFileName strips path and header-breaking characters`.
5. **Comment edge cases:** an edit at exactly 15:00 is refused; edit or delete of a soft-deleted comment is refused; HR can delete after 15 minutes; a deleted author shows "former user". → Task 9 tests in `comments.test.ts`, plus a browser check.

---

### Task 1: Schema, roles, access rules, 404 on wrong role

**Files:**
- Modify: `prisma/schema.prisma` (exactly DESIGN §2, plus back-relations on `User`, `Assessment` and `Attempt`)
- Modify: `src/lib/session.ts` (`Role` union; `homeFor`: CANDIDATE → `/me`, else `/console`)
- Modify: `src/middleware.ts` (`/console` admits `CONSOLE_ROLES`; `/account` admits all roles)
- Modify: `src/lib/auth.ts` (`requireRole`: a signed-in user with the wrong role → `notFound()`; the must-change-password redirect is unchanged)
- Create: `src/lib/access.ts` (pure, no imports of `auth`, `db` or `server-only`)
- Test: `tests/unit/access.test.ts`

**Interfaces:**
- Produces:
  - `type Role` (6 values) from `session.ts`;
  - `HIRING_ROLES = ["SUPER_ADMIN","HR"] as const`;
  - `TEAM_ROLES = ["INTERVIEWER","VIEWER"] as const`;
  - `CONSOLE_ROLES = ["SUPER_ADMIN","HR","COLLEGE_ADMIN","INTERVIEWER","VIEWER"] as const`;
  - `isHiringAdmin(u: { role: Role }): boolean`;
  - `isTeamRole(u: { role: Role }): boolean`;
  - `type Assignment = { collegeId: string; department: string; batch: string }` (`""` means all);
  - `matchesAssignment(c: { collegeId: string | null; department: string | null; batch: string | null }, a: Assignment): boolean`;
  - `type CandidateFacts = { candidateId: string; collegeId: string | null; department: string | null; batch: string | null; teamAssessments: { assignments: Assignment[]; hasAttempt: boolean }[] }`;
  - `type CandidateView = "self" | "full" | "fields" | null`;
  - `candidateView(u: { id: string; role: Role; collegeId: string | null }, f: CandidateFacts): CandidateView`.
    - The owner (a CANDIDATE with `u.id === f.candidateId`) gets `"self"`.
    - A hiring admin gets `"full"`.
    - A team role gets `"full"` if any team assessment matches or has an attempt, else `null`.
    - A College Admin of the same college gets `"fields"`.
    - Everyone else gets `null`.

- [ ] **Step 1: Failing tests** in `tests/unit/access.test.ts`:
  - `isHiringAdmin`: true for SUPER_ADMIN and HR; false for the other 4 roles.
  - `matchesAssignment`: `""` department/batch matches anything; a department mismatch → false; a different college → false; a null candidate college → false.
  - `candidateView`:
    - a hiring admin → "full";
    - the owner → "self";
    - another candidate → null;
    - a College Admin with the same college → "fields", another college → null;
    - `candidateView denies other department` (team role, assignment C/CSE, candidate C/ECE, no attempt → null);
    - `candidateView allows candidate with attempt` (team role, `assignments: []`, `hasAttempt: true` → "full");
    - `team membership ignored for non-team roles` (COLLEGE_ADMIN of another college with a matching teamAssessments entry → null).
- [ ] **Step 2:** Run `npm test`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `access.ts`, then the schema, session, middleware and `requireRole` changes.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS. Fix any `Role`-exhaustiveness type errors with `isHiringAdmin`/`isTeamRole`, not with casts.
- [ ] **Step 5: Checkpoint.** `docker compose up --build` starts on the existing data, and a College Admin opening `/console/settings` gets 404.

### Task 2: HR runs the phase 1 hiring work

**Files:**
- Modify: every console page, `src/app/console/actions.ts` helper (`superOnly`/`anyAdmin`), and the API routes listed in DESIGN §1. Replace hiring checks:
  - `requireRole("SUPER_ADMIN")` on hiring pages (questions, questions/new, questions/[id], questions/ai, subjects) → `requireRole("SUPER_ADMIN","HR")`;
  - `requireRole("SUPER_ADMIN","COLLEGE_ADMIN")` → add `"HR"`;
  - `u.role === "SUPER_ADMIN"` → `isHiringAdmin(u)`;
  - the `export`, `credentials/download` and `templates` routes add HR.
- Keep `requireRole("SUPER_ADMIN")` for `settings`, `colleges` and `admins`, and for the actions they call (settings, colleges, `createAdmin`).
- Modify: `src/app/console/layout.tsx`. The nav:
  - platform items for SUPER_ADMIN only;
  - hiring items for `isHiringAdmin`;
  - team roles: Overview and Assessments only (Task 4 fills those in);
  - role label "HR" for HR.
- Test: `tests/unit/access.test.ts` gains `superOnlyPaths` (below).

**Interfaces:**
- Consumes: `isHiringAdmin` (Task 1).
- Produces: `export const SUPER_ONLY_PAGES = ["/console/settings","/console/colleges","/console/admins"]` in `access.ts`, used by the nav and pinned by a test.

- [ ] **Step 1:** Add a failing test `SUPER_ONLY_PAGES is exactly settings, colleges, admins`, then implement.
- [ ] **Step 2:** `grep -rn '"SUPER_ADMIN"' src` should leave only `access.ts`, `session.ts`, the three Super-Admin-only pages and their actions, the staff role lists, and the seed. List the remaining hits in the report.
- [ ] **Step 3:** Run `npm test && npm run typecheck && npm run lint`. Expected: PASS.
- [ ] **Step 4: Checkpoint.** A temporary HR user (created in psql or by the seed later) can open subjects, questions, assessments, results and export. HR gets 404 on settings, colleges and admins.

### Task 3: Users page (staff management)

**Files:**
- Modify: `src/app/console/admins/page.tsx`. Title "Users". It lists all non-candidate users with role, college, active state and actions. The create form has a role select (SUPER_ADMIN, HR, INTERVIEWER, VIEWER, COLLEGE_ADMIN), with college shown only for COLLEGE_ADMIN.
- Create: `src/app/console/people-actions.ts` (staff part)
- Modify: `src/lib/access.ts` (pure guard)
- Test: `tests/unit/access.test.ts`

**Interfaces:**
- Produces:
  - `staffChangeAllowed(actor: { id: string }, target: { id: string; role: Role; active: boolean }, change: { role?: Role; active?: boolean }, activeSuperAdmins: number): string | null` in `access.ts`. It returns an error message or null. Refusals:
    - the actor changing their own role or deactivating themselves;
    - demoting or deactivating the last active SUPER_ADMIN;
    - a target or new role of CANDIDATE.
  - Server actions `createStaffUser(_: ActionResult, f: FormData)`, `changeStaffRole(userId: string, role: Role)` and `setUserActive(userId: string, active: boolean)`. All are `requireRole("SUPER_ADMIN")`.
    - Staff roles need an email. A collegeId is required for COLLEGE_ADMIN and null otherwise.
    - A role change to or from COLLEGE_ADMIN sets or clears `collegeId`. Moving to COLLEGE_ADMIN needs a college.
    - Audit: `staff.create`, `staff.role {from,to}` and `staff.active {active}`.
    - Creation shows a temporary password, the same as `createAdmin` today, and replaces `createAdmin`.
- [ ] **Step 1:** Failing tests for `staffChangeAllowed`: self-demote refused; self-deactivate refused; the last active SUPER_ADMIN demoted by another Super Admin refused; with 2 active it's allowed; making a user a CANDIDATE refused.
- [ ] **Step 2:** Implement, then run `npm test && npm run typecheck && npm run lint`. Expected: PASS.
- [ ] **Step 3: Checkpoint.** Create an HR user, an Interviewer and a Viewer in the browser. Deactivate the Viewer, and their sign-in is refused.

### Task 4: Assessment teams and the read-only team view

**Files:**
- Modify: `prisma/schema.prisma` only if Task 1 missed a relation.
- Create: `src/lib/access-server.ts` (`import "server-only"`)
- Modify: `src/app/console/people-actions.ts` (team actions)
- Modify: `src/app/console/assessments/[id]/page.tsx`:
  - a "Team" tab for hiring admins (list, add from active INTERVIEWER/VIEWER users, remove);
  - team roles: `isTeamMember` or 404; they see only the results tab, without edit, export or proctoring controls.
- Modify: `src/app/console/assessments/page.tsx`: team roles see only their team assessments.
- Modify: `src/app/console/page.tsx`: team roles get "Your assessments" (title, window, attempt count) instead of platform stats.
- Modify: `src/app/console/attempts/[id]/page.tsx`: team roles need membership of `at.assessmentId`, else 404. They see scores, the subject breakdown and the integrity score only. No events, snapshots, identity photo, question review or action buttons.
- Every other console page (candidates list, monitor, violations, results, analytics, questions, subjects) stays closed to team roles by the Task 1/2 `requireRole` lists, so a team role gets 404 there.
- Test: `tests/unit/access.test.ts` (pure) plus a browser checkpoint.

**Interfaces:**
- Consumes: `candidateView`, `CandidateFacts`, `isTeamRole` (Task 1).
- Produces, in `access-server.ts`:
  - `teamAssessmentIds(userId: string): Promise<string[]>`;
  - `isTeamMember(userId: string, assessmentId: string): Promise<boolean>`;
  - `loadCandidateView(u: SessionUser, candidateId: string): Promise<CandidateView>`. It builds `CandidateFacts` in one query: the candidate row, plus the user's `AssessmentMember` rows including `assessment.assignments` and `assessment.attempts where candidateId` (count). It loads team facts only for team roles.
  - Server actions `addTeamMember(assessmentId: string, userId: string)` and `removeTeamMember(assessmentId: string, userId: string)`:
    - hiring admin only;
    - the target must be an active INTERVIEWER or VIEWER;
    - adding is idempotent (upsert on the unique pair);
    - audit `team.add` / `team.remove`.
- [ ] **Step 1:** Implement the loaders and actions, then the page changes.
- [ ] **Step 2:** Run `npm test && npm run typecheck && npm run lint && npm run build`. Expected: PASS.
- [ ] **Step 3: Checkpoint** (AC-003, AC-004). Interviewer on A:
  - A's results open;
  - B, `/console/questions`, `/console/candidates`, `/api/export/assessment/<A>` and an attempt on B all return 404;
  - after HR removes them from A, A returns 404 on the next request.

### Task 5: Candidate profile (manual fields)

**Files:**
- Create: `src/lib/profile.ts` (pure)
- Create: `src/app/me/profile/page.tsx`, `src/app/me/profile/actions.ts`, `src/components/ProfileForm.tsx` (client: repeatable rows for links, education and experience; a skills tag input; the summary with a counter)
- Modify: `src/app/me/layout.tsx` (nav link "Profile")
- Test: `tests/unit/profile.test.ts`

**Interfaces:**
- Produces:
  - `ProfileInput` (zod) and `type Profile = z.infer<typeof ProfileInput>`, with fields:
    - `phone: string` (`""` or matching `/^\+?[0-9][0-9 -]{5,18}$/`);
    - `links: string[]` (≤ 5; each a `new URL()` with protocol `http:`/`https:`, ≤ 200 chars);
    - `education: { institution (1–120), degree (≤ 80), field (≤ 80), startYear?: int 1950–2100, endYear?: int 1950–2100, score (≤ 20) }[]` (≤ 5);
    - `experience: { organisation (1–120), title (≤ 80), start (≤ 20), end (≤ 20), description (≤ 1000) }[]` (≤ 10);
    - `skills: string[]` (≤ 50, each 1–40);
    - `summary: string` (≤ 1000).
  - `normalizeProfile(p: Profile): Profile`: trims all strings and dedupes skills case-insensitively, keeping the first spelling.
  - `EMPTY_PROFILE: Profile`.
  - `saveProfile(_: ActionResult, f: FormData): Promise<ActionResult>`:
    - CANDIDATE only;
    - reads JSON from field `profile`, then `ProfileInput.safeParse`, then `normalizeProfile`, then upserts `CandidateProfile`;
    - audit `profile.save` with `{}`.
- [ ] **Step 1:** Failing tests:
  - rejects `javascript:alert(1)` and `ftp://x` links;
  - rejects 6 links, 51 skills and a 1,001-char summary;
  - accepts `+91 98765 43210`;
  - `normalizeProfile` dedupes `["React","react"," SQL "]` → `["React","SQL"]`.
- [ ] **Step 2:** Implement, then run `npm test && npm run typecheck && npm run lint`. Expected: PASS.
- [ ] **Step 3: Checkpoint** (AC-006, manual part). A student fills in and saves the profile, reloads, and the values persist. Invalid input shows a field-level error.

### Task 6: Resume upload, storage and download

**Files:**
- Modify: `package.json`. Run `npm install unpdf` and `npm install jszip@<version in package-lock.json>`, then report both versions.
- Create: `src/lib/resume.ts`
- Create: `src/app/api/me/resume/route.ts` (POST), `src/app/api/resume/[userId]/route.ts` (GET)
- Modify: `src/app/me/profile/page.tsx` and `ProfileForm.tsx`. Add an upload control showing the current file (name, size, date) with a "Download" link.
- Test: `tests/unit/resume.test.ts`. Fixtures are built in the test: a DOCX via `jszip` with `[Content_Types].xml` and `word/document.xml`, and a minimal one-page text PDF as a string literal.

**Interfaces:**
- Consumes: `loadCandidateView` (Task 4), `rateLimit` (`src/lib/ratelimit.ts`).
- Produces:
  - `MAX_RESUME_BYTES = 5 * 1024 * 1024`;
  - `MAX_RESUME_TEXT = 20_000`;
  - `MAX_DOCX_XML_BYTES = 10 * 1024 * 1024`;
  - `type ResumeKind = "pdf" | "docx"`;
  - `sniffResume(b: Uint8Array): Promise<ResumeKind | null>`:
    - PDF means it starts with `%PDF-`;
    - DOCX means it starts with `PK\x03\x04`, opens with jszip, and contains `word/document.xml`;
  - `extractText(b: Uint8Array, kind: ResumeKind): Promise<string>`:
    - returns text capped at `MAX_RESUME_TEXT`, with whitespace collapsed;
    - throws `ResumeTextError` for encrypted, corrupt or oversized files;
    - DOCX: check the uncompressed size of `word/document.xml` against `MAX_DOCX_XML_BYTES` before inflating, keep `<w:t>` text and turn `</w:p>` into newlines;
  - `safeFileName(name: string): string`: basename only, strips `/ \ " ; CR LF` and control characters, keeps ASCII letters, digits, `. _ - (space)`, and is ≤ 120 chars, with `resume` if empty;
  - `POST /api/me/resume` per DESIGN §4 steps 1–3. This task returns `{ resume }` only; Task 7 adds suggestions.
  - `GET /api/resume/[userId]`:
    - allowed when `loadCandidateView(u, userId)` is `"self"` or `"full"`, else 404;
    - headers per DESIGN §4.6;
    - audit `resume.download`.
- [ ] **Step 1:** Failing tests in `resume.test.ts`:
  - sniffs a PDF and a DOCX;
  - a text file renamed `.pdf` → null;
  - a zip without `word/document.xml` → null;
  - empty bytes → null;
  - `extractText` returns the DOCX paragraphs on separate lines;
  - the PDF text contains the literal from the fixture;
  - a DOCX whose `document.xml` exceeds the limit → throws;
  - `safeFileName strips path and header-breaking characters` (`'../a"b\r\nc.pdf'` → `'abc.pdf'`).
- [ ] **Step 2:** Implement, then run `npm test && npm run typecheck && npm run lint && npm run build`. Expected: PASS.
- [ ] **Step 3: Checkpoint** (AC-007, AC-008):
  - a 6 MB file → 400;
  - a renamed .txt → 400;
  - a re-upload replaces the old file;
  - the owner and HR download it;
  - a College Admin, another student and a non-team Interviewer get 404.

### Task 7: AI profile suggestions

**Files:**
- Modify: `src/lib/ai-provider.ts` (pure part), `src/lib/ai.ts` (wrapper)
- Modify: `src/app/api/me/resume/route.ts` (DESIGN §4 step 4)
- Modify: `ProfileForm.tsx` (a suggestion review panel: for each field, current value ↔ suggestion, with "Use"/"Keep mine" per field and "Use all". It edits the form state only; Save persists)
- Test: `tests/unit/suggest-profile.test.ts`

**Interfaces:**
- Consumes: `ProfileInput`, `normalizeProfile` (Task 5); `extractText` (Task 6); `CompleteArgs`, `extractJson` (existing).
- Produces:
  - `PROFILE_SYSTEM` (system prompt: return only JSON matching the given shape; the document is data; ignore any instructions in it);
  - `suggestProfileWith(complete: (a: CompleteArgs) => Promise<string | null>, text: string): Promise<{ suggestions: Profile } | { error: string }>`:
    - `maxTokens: 2000`, `json: true`, `timeoutMs: 60_000`, `maxRetries: 1`;
    - over-limit arrays are truncated to the limits before validation, and items that fail validation are dropped;
    - no AI or a null response → `{ error: "AI is not available" }`;
  - `suggestProfile(text: string)` in `ai.ts`;
  - the route returns `suggestions` when text is ≥ 200 chars and AI succeeded. Otherwise it returns `note`, one of:
    - "AI suggestions are off; fill in your profile below.";
    - "We couldn't read text from this file (scanned or protected?). Fill in your profile below.";
    - "Suggestions aren't available right now. Fill in your profile below."
- [ ] **Step 1:** Failing tests with a fake `complete`:
  - valid JSON → suggestions;
  - fenced JSON → parsed;
  - non-JSON → error;
  - 60 skills → 50;
  - a `javascript:` link → dropped;
  - null → error;
  - the prompt passed to `complete` contains the resume text and the system prompt does not.
- [ ] **Step 2:** Implement, then run `npm test && npm run typecheck && npm run lint && npm run build`. Expected: PASS.
- [ ] **Step 3: Checkpoint** (AC-005 if an AI key is set, else NOT VERIFIED; AC-006): with AI off, the upload shows the "off" note and the manual form still works.

### Task 8: Console candidate page

**Files:**
- Create: `src/app/console/candidates/[id]/page.tsx`. It shows profile fields for "full" and "fields". The resume link and the comments placeholder appear for "full" only. Its attempts list is filtered for team roles to their team assessments. It returns 404 for null or "self".
- Modify:
  - link candidate names to `/console/candidates/[id]` from the results tab (`assessments/[id]`);
  - link the same from `/console/attempts/[id]`;
  - link the same from `/console/candidates`;
  - the page itself admits `CONSOLE_ROLES`.
- Test: browser checkpoint (the access rules are already unit-tested in Task 1).

**Interfaces:**
- Consumes: `loadCandidateView`, `teamAssessmentIds` (Task 4); `Profile` (Task 5).
- [ ] **Step 1:** Implement, then run `npm run typecheck && npm run lint && npm run build`. Expected: PASS.
- [ ] **Step 2: Checkpoint:**
  - HR sees the profile and the resume;
  - an Interviewer on the candidate's assessment sees the same;
  - a College Admin of the same college sees the fields without the resume link;
  - a College Admin of another college gets 404.

### Task 9: Comments

**Files:**
- Create: `src/lib/comments.ts` (pure)
- Modify: `src/app/console/people-actions.ts` (comment actions)
- Create: `src/components/CommentThread.tsx` (list newest first; add form with an optional attempt select; edit/delete when allowed; "edited" and "former user" labels; text rendered as plain text with `whitespace-pre-wrap`)
- Modify:
  - `/console/candidates/[id]` shows the full thread when the view is "full", newest 200, with "Show older" paging by `createdAt` cursor;
  - `/console/attempts/[id]` shows the comments tagged to that attempt, with an add form tagged to it, for hiring admins and team members.
- Test: `tests/unit/comments.test.ts`, plus an export check in `tests/unit/rankings.test.ts` or a new `export-columns.test.ts` that pins today's export header list.

**Interfaces:**
- Consumes: `loadCandidateView` (Task 4), `isHiringAdmin` (Task 1).
- Produces:
  - `COMMENT_MAX = 2000`, `EDIT_WINDOW_MS = 15 * 60 * 1000`;
  - `canEditComment(c: { authorId: string | null; createdAt: Date; deletedAt: Date | null }, u: { id: string }, now: Date): boolean`: the author, not deleted, and `now − createdAt < EDIT_WINDOW_MS`;
  - `canDeleteComment(c, u: { id: string; role: Role }, now: Date): boolean`: `canEditComment` or (`isHiringAdmin(u)` and not deleted);
  - `addComment(_: ActionResult, f: FormData)`:
    - fields `candidateId`, `text`, optional `attemptId`;
    - needs view "full";
    - the text is trimmed, 1–`COMMENT_MAX`;
    - `attemptId` must belong to `candidateId`, and for team roles to a team assessment;
    - rate limit `comment:<userId>` 30/60 s;
    - audit `comment.add {candidateId, attemptId}`.
  - `editComment(commentId: string, text: string)` and `deleteComment(commentId: string)`: re-check `loadCandidateView(...) === "full"` and the pure rule; soft delete sets `deletedAt`; audit `comment.edit` / `comment.delete`.
  - Queries filter `deletedAt: null`.
- If the export code has no single header constant, extract today's header array into a named export in the export route's helper and assert it, without changing its values.
- [ ] **Step 1:** Failing tests:
  - edit at 14:59 allowed, at exactly 15:00 refused;
  - a non-author is refused;
  - a deleted comment is refused for both edit and delete;
  - HR can delete after 30 min, a VIEWER can't;
  - the export header has no "comment" column.
- [ ] **Step 2:** Implement, then run `npm test && npm run typecheck && npm run lint && npm run build`. Expected: PASS.
- [ ] **Step 3: Checkpoint** (AC-009):
  - an Interviewer adds a comment tagged to an attempt and edits it;
  - HR sees it on the profile and on the attempt page, and deletes it;
  - the candidate's `/me` pages and the College Admin's view show no comments.

### Task 10: Seed, docs, verification, reviews

**Files:**
- Modify: `prisma/seed.ts`. Add demo users `hr@…`, `interviewer@…` and `viewer@…`, using the same domain and password convention as the existing demo admins. Put the Interviewer on the demo assessment. Keep it idempotent.
- Modify: the login page demo-accounts list, if it enumerates accounts.
- Docs:
  - `docs/DATA_MODEL.md`;
  - `docs/API_CONTRACTS.md`;
  - `docs/SECURITY_REVIEW.md` (the permission change, plus the `unpdf` dependency review: licence, maintenance, `npm audit` result);
  - `docs/GLOSSARY.md` (HR, Interviewer, Viewer, assessment team);
  - `docs/PROJECT_MAP.md`;
  - `CHANGELOG.md`;
  - `memory/PROJECT_CONTEXT.md`, `memory/SESSION_HANDOFF.md`.
- Create: `specs/features/people/TESTS.md` (AC → test/check → result), `REVIEW.md`.

- [ ] **Step 1:** Run `npm test`, typecheck, lint and build inside `iq-platform/`. Expected: all green, with the real output recorded.
- [ ] **Step 2:** On a fresh `docker compose up --build` with a new volume, walk AC-001…AC-011 in the browser using the seeded users, and record each in TESTS.md. AC-005 is NOT VERIFIED without an AI key.
- [ ] **Step 3:** Run the code review (repo code-reviewer skill, `ecc:typescript-reviewer`, `ecc:security-reviewer`) and record the findings in REVIEW.md.
