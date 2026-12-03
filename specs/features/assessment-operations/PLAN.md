# Assessment Operations (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bulk student logins with login IDs and emailed credentials, HR-defined subject question banks (Excel + AI), subject scoring with one combined rank, and a choice of AI provider.

**Architecture:** Extends the existing Next.js 14 / Prisma app in place. Pure logic lives in new `src/lib/*` modules with `node:test` unit tests; server actions in `src/app/console/actions.ts` stay thin. Schema changes are additive and applied by `prisma db push` plus an idempotent backfill (ADR-001); AI goes through two adapters (ADR-002).

**Tech Stack:** Next.js 14 App Router, TypeScript, Prisma 6 / Postgres 16, Tailwind, Zod, `exceljs`, `nodemailer`, Node built-in test runner via `tsx`.

**Spec:** [SPEC.md](SPEC.md) · [DESIGN.md](DESIGN.md)

## Approach
Order follows dependencies: test harness + schema first (everything needs it), then login (smallest user-visible win), then the settings/crypto/AI/sheets foundations, then the three user features that use them (student import + email, subjects + questions, assessments + scoring), then seed/docs/verification. Each task ends green and runnable with `docker compose up --build`.

## Approvals Needed
- Before Task 2 lands: the login change (security-sensitive) — reviewed with `ecc:security-reviewer`, entry in `docs/SECURITY_REVIEW.md`.
- Before Task 3 lands: crypto for secrets and the sealed credentials token — same review.
- No commits, pushes or PRs unless the user asks (user's global rule). "Checkpoint" steps below mean: run the checks and leave the work staged.

## Global Constraints
- Login ID = `<COLLEGE CODE>-<ROLL NUMBER>`, upper-cased, spaces removed; fixed once issued (SPEC §14).
- Plain-text passwords never written to DB, logs, audit log or EmailLog (BR-004).
- SMTP password and AI keys sealed at rest; browser only sees "saved ••••<last 4>" (BR-005).
- College Admins: own college only for students/emails/exports; can list active subjects and use them in their own assessments; never see subject questions (BR-002, BR-008).
- IQ/ability/percentile computed from IQ-category items only (FR-030); `negativeMarking` applies to IQ only.
- Subject score = correct×marksCorrect − wrong×marksWrong, floored at 0; percent = score ÷ (n×marksCorrect) (FR-029).
- Combined score = iqWeight/100 × IQ normPercentile + (100−iqWeight)/100 × overall subject %; IQ-only tests rank exactly as today; subject-only tests rank by overall subject % (FR-031a).
- Uploads: .xlsx/.csv, ≤ 5 MB; ≤ 5,000 student rows, ≤ 2,000 question rows; 2–5 options A..E without gaps.
- AI drafting count 1–20, difficulty 1–5; blank uploaded difficulty → AI rating if AI on, else 3.
- Env `ANTHROPIC_API_KEY` / `AI_MODEL` remain the fallback when no AI setting is saved (FR-034).
- Every new or changed server action calls `requireRole` and `audit(...)` (no secrets or passwords in `meta`) (BR-006).
- New deps allowed: `exceljs`, `nodemailer`, `@types/nodemailer`. Nothing else.
- Test command: `npm test` → `node --import tsx --test "tests/**/*.test.ts"`. Also `npm run typecheck`, `npm run lint`, `npm run build`.

## Review Focus
1. **Excel cells that aren't plain text** (roll number typed as a number `101`, dates, formulas, rich text, leading apostrophes): expect the displayed text, trimmed. → test in Task 5 (`sheets.test.ts: reads numeric, formula and rich-text cells as displayed text`).
2. **Login ID collisions across case/spacing** (`nit-cse 101` vs `NIT-CSE101`, two colleges with codes that make the same ID): expect one normalised form and a rejected row, not a DB crash. → Task 1 (`makeLoginId normalises`), Task 6 (`rejects a row whose login ID already exists`).
3. **Sealed credentials token reused by another admin or after expiry**: expect a refusal, no passwords. → Task 3 (`open() rejects expired, tampered and wrong-actor tokens`).
4. **Answer key leaking to the browser** after adding `k` to attempt items: expect `clientPaper` output to contain no `k`/`answer`. → Task 11 (`clientPaper never includes answer keys`).
5. **AI provider returning junk** (non-JSON, out-of-range difficulty, wrong option count): expect fallback values and dropped drafts, never a 500. → Task 4 (`parses fenced JSON, rejects malformed`), Task 9 (`out-of-range rating falls back to 3`).

---

### Task 1: Test harness, schema, login-ID helper, backfill

**Files:**
- Modify: `package.json` (scripts: `"test": "node --import tsx --test \"tests/**/*.test.ts\""`)
- Modify: `prisma/schema.prisma` (exactly DESIGN §2)
- Create: `src/lib/students.ts` (only `makeLoginId` in this task)
- Create: `scripts/backfill.ts`; Modify: `scripts/docker-entrypoint.sh` (run it after `db push`)
- Test: `tests/unit/students.test.ts`

**Interfaces:**
- Produces: `makeLoginId(collegeCode: string, roll: string): string`; Prisma models `Subject`, `EmailLog`, enum `DifficultySource`, fields per DESIGN §2.

- [ ] **Step 1: Failing tests**
```ts
test("makeLoginId normalises", () => {
  assert.equal(makeLoginId("nit", " cse 101 "), "NIT-CSE101");
  assert.equal(makeLoginId("WCAS", "101"), "WCAS-101");
});
test("makeLoginId rejects empty parts", () => {
  assert.throws(() => makeLoginId("NIT", "  "));
});
```
- [ ] **Step 2:** `npm test` → FAIL (module not found).
- [ ] **Step 3:** Implement `makeLoginId`; apply schema changes; null-guard every reader of `Question.category` and `User.email` until `npm run typecheck` passes (`clientPaper`, `categoryBreakdown`, question filters, Sidebar, admins/candidates pages, export route).
- [ ] **Step 4:** `scripts/backfill.ts`: for candidates with `loginId: null`, set `makeLoginId(code, roll)` or `<CODE|NA>-<id.slice(0,8)>`, suffix `-2`, `-3` on clash; print fallback/suffixed rows; idempotent.
- [ ] **Step 5:** `npm test`, `npm run typecheck` → PASS. `docker compose up --build` on the existing volume → app starts, backfill prints, demo candidates have login IDs, no data loss.
- [ ] **Step 6:** Checkpoint.

### Task 2: Sign in with email or login ID

**Files:**
- Modify: `src/app/api/auth/login/route.ts`, `src/app/login/LoginForm.tsx`, `src/lib/session.ts`, `src/lib/auth.ts`, `src/components/Sidebar.tsx`
- Create: `src/lib/identifier.ts`
- Test: `tests/unit/identifier.test.ts`

**Interfaces:**
- Produces: `parseIdentifier(raw: string): { email: string } | { loginId: string }` (contains `@` → lower-cased email, else upper-cased login ID with spaces removed). `SessionUser.email: string | null`, `SessionUser.loginId?: string | null`.

- [ ] **Step 1: Failing tests** — `parseIdentifier("Asha@X.edu")` → `{ email: "asha@x.edu" }`; `parseIdentifier(" nit-cse101 ")` → `{ loginId: "NIT-CSE101" }`; `parseIdentifier("")` throws.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement; login body `{ identifier, password }` (Zod, max 200); rate-limit key `login:${normalised}`; error text `"Incorrect login or password."`; form label "Email or login ID".
- [ ] **Step 4:** `npm test` + typecheck PASS; in the browser sign in as `student@nit.test` and as that user's login ID in lower case → forced password change works for a fresh import later (AC-003 completes in Task 6).
- [ ] **Step 5:** Security review entry; checkpoint.

### Task 3: Secrets, settings store, Settings page (platform URL, Email, AI)

**Files:**
- Create: `src/lib/secrets.ts`, `src/lib/settings.ts`
- Modify: `src/app/console/settings/page.tsx`, `src/app/console/actions.ts` (`saveEmailSettings`, `saveAiSettings`, platform `baseUrl`), `.env.example`, `docker-compose.yml` (`SETTINGS_KEY`)
- Test: `tests/unit/secrets.test.ts`, `tests/unit/settings.test.ts`

**Interfaces:**
- Produces: `seal(data: unknown, opts?: { ttlSec?: number; actorId?: string }): string`; `open<T>(token: string, opts?: { actorId?: string }): T` (throws on expiry/tamper/actor mismatch); `getEmailSettings(): Promise<SmtpSettings | null>`; `getAiSettings(): Promise<AiSettings | null>`; `getBaseUrl(): Promise<string>`; `redact(secret?: string): string`.
- `SmtpSettings = { host; port; security: "tls"|"starttls"|"none"; user; password; fromName; fromAddress }`; `AiSettings = { provider: "off"|"claude"|"openai"|"gemini"|"grok"|"deepseek"|"kimi"|"selfhosted"; apiKey?; model; baseUrl? }`.

- [ ] **Step 1: Failing tests** — round-trip `seal/open`; `open` rejects: expired (ttl 0), one flipped byte, other `actorId`; `redact("sk-abcd1234")` → `"••••1234"`; saving with blank secret keeps the stored one.
- [ ] **Step 2:** FAIL → **Step 3:** implement (AES-256-GCM, key from `SETTINGS_KEY` else HKDF-SHA256(`AUTH_SECRET`, "settings"), warn once on fallback) and the three Settings cards (Email/AI forms post secrets only when changed).
- [ ] **Step 4:** PASS + typecheck; DB row for `email.smtp` contains no plain password.
- [ ] **Step 5:** Security review entry; checkpoint.

### Task 4: AI provider adapters

**Files:**
- Modify: `src/lib/ai.ts`; `src/app/console/actions.ts` (`testAiConnection`)
- Test: `tests/unit/ai-provider.test.ts`

**Interfaces:**
- Consumes: `getAiSettings()`.
- Produces: `aiEnabled(): Promise<boolean>` (now async — update callers); internal `complete({ system, prompt, maxTokens, json }): Promise<string>`; `extractJson(text: string): unknown` (accepts raw JSON or a ```json fence); `PROVIDER_DEFAULTS: Record<provider, { baseUrl: string; model: string }>`; existing `cognitiveProfile`, `proctorSummary`, `draftQuestions` keep their signatures and fallbacks.

- [ ] **Step 1: Failing tests** — `extractJson` on raw, fenced and garbage input; provider resolution: no setting + env key → claude; setting `off` → disabled even with env key; `selfhosted` without baseUrl → disabled.
- [ ] **Step 2:** FAIL → **Step 3:** implement; OpenAI-compatible = `fetch(baseUrl + "/chat/completions")` with `response_format: { type: "json_object" }` when `json`; 60 s timeout; Claude path keeps today's SDK calls.
- [ ] **Step 4:** PASS; "Test connection" against a wrong key shows the provider error; profile/summary still fall back.
- [ ] **Step 5:** Checkpoint.

### Task 5: Sheets I/O and template downloads

**Files:**
- Create: `src/lib/sheets.ts`, `src/app/api/templates/[kind]/route.ts`
- Modify: `package.json` (add `exceljs`)
- Test: `tests/unit/sheets.test.ts`, fixture `tests/fixtures/students-mixed.xlsx` (built by the test from code, not committed binary)

**Interfaces:**
- Produces: `readSheet(file: File | Buffer, name: string): Promise<{ headers: string[]; rows: { row: number; cells: Record<string, string> }[] }>` (headers lower-cased/trimmed; throws `SheetError` with user-facing message); `writeSheet(columns: string[], rows: string[][]): Promise<Buffer>` (neutralises `= + - @`); `STUDENT_COLUMNS`, `QUESTION_COLUMNS`.

- [ ] **Step 1: Failing tests** — reads .csv and .xlsx equally; numeric/formula/rich-text cells → displayed text trimmed; empty file / no header / > 5 MB / wrong extension → `SheetError`; `writeSheet` prefixes `'` to `=SUM(A1)`.
- [ ] **Step 2:** FAIL → **Step 3:** implement; template route = staff only (`apiUser("SUPER_ADMIN","COLLEGE_ADMIN")`), questions template SUPER_ADMIN only.
- [ ] **Step 4:** PASS; both templates download and open in Excel/Numbers.
- [ ] **Step 5:** Checkpoint.

### Task 6: Student import (HR and College Admin)

**Files:**
- Modify: `src/lib/students.ts` (add validation), `src/app/console/actions.ts` (`importStudents` replaces `importCandidates`), `src/components/ImportCandidates.tsx`, `src/app/console/candidates/page.tsx` (Login ID column)
- Create: `src/app/api/credentials/download/route.ts`
- Test: `tests/unit/students.test.ts`

**Interfaces:**
- Consumes: `readSheet`, `makeLoginId`, `seal/open`, `writeSheet`.
- Produces: `validateStudentRows(rows, ctx: { actorRole; ownCollegeId?; colleges: Map<code, {id, code, departments}> ; existingByLoginId: Set<string>; emailsInUse: Map<email, loginId> }): { valid: StudentRow[]; rejected: { row: number; reason: string }[] }`; `StudentRow = { name; rollNumber; collegeId; collegeCode; loginId; email?; department?; batch? }`; credentials token payload `{ students: { userId; name; loginId; email?; collegeId; password }[] }`.

- [ ] **Step 1: Failing tests** — HR row with unknown college code rejected; College Admin row with another college's code lands in own college; duplicate roll in file → second rejected; email used by another user rejected; missing name/roll rejected; 20 rows without email accepted.
- [ ] **Step 2:** FAIL → **Step 3:** implement; existing student (same college + roll) → update name/email/dept/batch, password untouched unless `resetExisting`; createMany/update in batches of 500 in transactions; result returns counts, first 200 rejections, sealed token (1 h, actorId), preview.
- [ ] **Step 4:** PASS; AC-001, AC-002, AC-003 by hand (100-row sheet, College Admin upload, login with lower-case ID → forced change).
- [ ] **Step 5:** Checkpoint.

### Task 7: Email sending and credentials delivery

**Files:**
- Create: `src/lib/mail.ts`
- Modify: `src/app/console/actions.ts` (`sendCredentials`, `retryCredentials`, `sendTestEmail`, `saveCollege` + contact fields), `src/components/ImportCandidates.tsx` (send panel), `src/app/console/candidates/page.tsx` (select + send with reset confirm), `src/app/console/colleges/page.tsx`, `docker-compose.yml` (Mailpit under `profiles: [dev]`, ports 8025/1025)
- Test: `tests/unit/mail.test.ts`

**Interfaces:**
- Consumes: `getEmailSettings`, `getBaseUrl`, `open`, `writeSheet`.
- Produces: `buildStudentEmail(s, baseUrl, testName?): { subject; text; html }`; `buildCollegeEmail(college, students, baseUrl): { subject; text; html; attachment: Buffer }`; `sendBatch(messages, { batchKey, actorId }): Promise<{ sent; failed }>` (skips recipients already `sent` for `batchKey`).

- [ ] **Step 1: Failing tests** — student email contains login ID, password, `${baseUrl}/login`; college email has one attachment with one row per student; `sendBatch` with a fake transport records `sent`/`failed` in an injected log and skips already-sent on retry; EmailLog payload never contains the password.
- [ ] **Step 2:** FAIL → **Step 3:** implement; `userIds` path resets passwords first (FR-013), College Admin scoped to own college; batches of 20, 20 s per-message timeout.
- [ ] **Step 4:** PASS; AC-004 with `docker compose --profile dev up` (Mailpit inbox shows both kinds), AC-005 with a bad host then retry, AC-006 grep DB/logs for a known temp password → none.
- [ ] **Step 5:** Checkpoint.

### Task 8: Subjects

**Files:**
- Create: `src/app/console/subjects/page.tsx`, `src/app/console/subjects/[id]/page.tsx`
- Modify: `src/app/console/actions.ts` (`saveSubject`, `toggleSubject`), `src/components/Sidebar.tsx`, `src/app/console/questions/page.tsx` (filter by subject, "AI" difficulty badge)
- Test: `tests/unit/subjects-validate.test.ts`

**Interfaces:**
- Produces: `SubjectInput` Zod schema `{ name 1–80, description ≤ 500, marksCorrect > 0 ≤ 100, marksWrong ≥ 0 ≤ 100, passPercent 0–100 | null }`.

- [ ] **Step 1: Failing tests** — schema accepts defaults (1/0/null), rejects marksCorrect 0 and passPercent 120.
- [ ] **Step 2:** FAIL → **Step 3:** implement pages (SUPER_ADMIN full; COLLEGE_ADMIN gets 404 on subject pages) with counts of active questions per difficulty.
- [ ] **Step 4:** PASS; create/rename/deactivate "Java" in the browser.
- [ ] **Step 5:** Checkpoint.

### Task 9: Question import with AI difficulty rating

**Files:**
- Create: `src/lib/question-import.ts`
- Modify: `src/lib/ai.ts` (`rateDifficulty`), `src/app/console/actions.ts` (`importQuestions`), `src/app/console/subjects/[id]/page.tsx` (upload + result)
- Test: `tests/unit/question-import.test.ts`, `tests/unit/rate-difficulty.test.ts`

**Interfaces:**
- Produces: `validateQuestionRows(rows, existingStems: Set<string>): { valid: QuestionRow[]; rejected }`; `QuestionRow = { stem; options: { id: "A".."E"; text }[]; answer: "A".."E"; difficulty: 1..5 | null; explanation }`; `rateDifficulty(qs: { stem; options: string[]; answer: string }[]): Promise<(1|2|3|4|5|null)[]>` (null = fallback).

- [ ] **Step 1: Failing tests** — gap in options (A,B,D) rejected; answer "E" with empty E rejected; duplicate options rejected; duplicate stem (case/space-insensitive) vs DB and within file skipped; difficulty "7" rejected, "" → null; `rateDifficulty` parser: out-of-range or missing → null.
- [ ] **Step 2:** FAIL → **Step 3:** implement; null difficulties rated in batches of 25 when AI on → `difficultySource: AI`, else 3 / `DEFAULT`; given → `AUTHOR`; imported `active: true`, `source: MANUAL`.
- [ ] **Step 4:** PASS; AC-007 and AC-008 by hand (AI off and on).
- [ ] **Step 5:** Checkpoint.

### Task 10: AI drafting for subjects

**Files:**
- Modify: `src/lib/ai.ts` (`draftSubjectQuestions`), `src/app/console/actions.ts` (`draftSubjectQuestions`, save drafts with `subjectId`), `src/app/console/questions/ai/page.tsx`, `src/components/AiDraftPanel.tsx`
- Test: `tests/unit/draft-subject.test.ts`

**Interfaces:**
- Produces: `draftSubjectQuestions(subject: { name; description }, count: 1..20, difficulty: 1..5, requirements: string): Promise<{ questions: DraftQuestion[]; dropped: number; error?: string }>` (reuses `DraftQuestion` and the existing validation, 2–5 options).

- [ ] **Step 1: Failing tests** — parser keeps valid drafts, counts dropped malformed ones; requirements > 2,000 chars rejected by the action schema.
- [ ] **Step 2:** FAIL → **Step 3:** implement mode switch; drafts saved `active: false`, `source: AI_DRAFT`, `difficultySource: AUTHOR`, with `subjectId`; AI off → explanation + Settings link.
- [ ] **Step 4:** PASS; AC-011 drafting part with a local or real provider.
- [ ] **Step 5:** Checkpoint.

### Task 11: Assessments with subjects (paper assembly + form)

**Files:**
- Modify: `src/lib/engine/select.ts`, `src/lib/engine/attempt.ts` (`startOrResume`, `clientPaper`), `src/app/console/actions.ts` (`saveAssessment`, `setAssessmentFlag` publish guard), `src/components/AssessmentForm.tsx`
- Test: `tests/unit/select.test.ts`, `tests/unit/client-paper.test.ts`

**Interfaces:**
- Produces: `pickFromPool(pool, perLevel): { id; options; answer? }[]` (today's loop, extracted); `assemblePaper(questionCount, categoryMix, difficultyMix, subjectMix: Record<string, number>, tx?)` returning `AttemptItem[]` where subject items carry `s` and `k`; `subjectShortfall(subjectMix): Promise<{ subjectId; name; requested; available }[]>`.

- [ ] **Step 1: Failing tests** — `pickFromPool` borrows from adjacent levels and never repeats; IQ count 0 + subject 10 → 10 subject items, all with `s` and `k`; `clientPaper` output has no `k` or `answer` key.
- [ ] **Step 2:** FAIL → **Step 3:** implement; form section per DESIGN §4 (College Admin sees active subjects' name/scoring/count); `iqWeight` 0–100 shown only when both parts exist; publish refused with the shortfall message (FR-028).
- [ ] **Step 4:** PASS; AC-010 by hand; start a mixed test as a candidate and inspect the network response for answers → none.
- [ ] **Step 5:** Checkpoint.

### Task 12: Scoring, combined rank and results everywhere

**Files:**
- Create: `src/lib/engine/subjects.ts`
- Modify: `src/lib/engine/attempt.ts` (`finalizeAttempt`, `rankings`), `src/app/console/results/page.tsx`, `src/app/console/attempts/[id]/page.tsx`, `src/app/me/results/[id]/page.tsx`, `src/components/Certificate.tsx`, `src/app/api/export/assessment/[id]/route.ts`
- Test: `tests/unit/subjects-scoring.test.ts`, `tests/unit/rankings.test.ts`

**Interfaces:**
- Produces: `scoreSubject(items: { correct: boolean | null }[], s: { marksCorrect; marksWrong; passPercent | null }): { correct; wrong; unanswered; score; max; percent; passed: boolean | null }` (`correct: null` = unanswered); `combinedScore(iqPct: number | null, subjectPct: number | null, iqWeight: number): number | null`; `rankRows(rows, key)` shared tie logic.

- [ ] **Step 1: Failing tests** — 14 right / 4 wrong / 2 blank at 1/0.25 → score 13, max 20, 65%, pass at 60; all wrong with negative → 0; `combinedScore(80, 50, 40)` → 62; IQ-only → returns iqPct path unchanged; subject-only → subjectPct; ties share rank; IQ from a mixed paper equals IQ from the same IQ answers alone (AC-009).
- [ ] **Step 2:** FAIL → **Step 3:** implement; IRT only over items without `s`; subject items scored against `k`; `rankings` orders by `combinedScore` desc when `subjectMix` non-empty, else today's order; export adds `<Subject> score/%/pass`, `Overall`, `Rank`; candidate pages + certificate per FR-031.
- [ ] **Step 4:** PASS; AC-009, AC-009a by hand (40/60 test, College Admin view).
- [ ] **Step 5:** Checkpoint.

### Task 13: Seed, docs, full verification

**Files:**
- Modify: `prisma/seed.ts` (login IDs; demo subject "Aptitude" with 20 questions), `README.md`, `docs/DATA_MODEL.md`, `docs/API_CONTRACTS.md`, `docs/SECURITY_REVIEW.md`, `specs/technical-debt/TECH_DEBT.md` (Prisma Migrate, in-process email), `CHANGELOG.md`, `specs/features/assessment-operations/TESTS.md`, `REVIEW.md`, `memory/SESSION_HANDOFF.md`

- [ ] **Step 1:** `npm test && npm run typecheck && npm run lint && npm run build` → all pass (read the output).
- [ ] **Step 2:** `docker compose down -v && docker compose --profile dev up --build` → fresh seed works; walk the three journeys in SPEC §7 in the browser; AC-001…AC-014 ticked in TESTS.md.
- [ ] **Step 3:** Code review (repo code-reviewer skill + `ecc:typescript-reviewer` + `ecc:security-reviewer`) → findings fixed and recorded in REVIEW.md.
- [ ] **Step 4:** Set SPEC `Status: Done` only after the user confirms; update CHANGELOG.

## Risks and Mitigations
- **`db push` refuses a change** (e.g. unique `loginId` with duplicates): loginId stays nullable; backfill de-duplicates before any constraint is relied on.
- **Email nullable ripples through 13 files**: Task 1 makes typecheck the gate before anything else moves.
- **Provider JSON differences**: every structured output goes through `extractJson` + Zod; failures fall back.
- **Large uploads hit bcrypt cost**: hash in parallel chunks; cost 10 for generated temp passwords (as seed).

## Rollout
No flags. Deploy = rebuild container: `db push` applies additive schema, backfill fills login IDs, existing tests/assessments unchanged. Set `SETTINGS_KEY` before first saving SMTP/AI secrets (changing it later makes saved secrets unreadable; re-enter them). Rollback: previous image still works against the new schema (extra columns ignored), except candidates created without email can't log in on the old version.
