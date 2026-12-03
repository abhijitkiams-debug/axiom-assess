# REVIEW — Assessment operations

Summary of the per-task reviews, from the SDD ledger (.superpowers/sdd/PLAN/progress.md). Each task had a task review; Tasks 2, 3, 6, 7 and 11 also had a security review. Deferred items are in memory/KNOWN_ISSUES.md, docs/SECURITY_REVIEW.md and specs/technical-debt/TECH_DEBT.md.

| Task | Subject | Review result | Fix rounds | Notable findings |
|---|---|---|---|---|
| 1 | Schema, nullable email | Clean | 0 | loginId backfill has no unit test (accepted) |
| 2 | Login by email or login ID | Approved; security: fix before ship, then safe | 2 | Rate-limit key collision, lockout, `@` in login IDs, limiter memory, lockout race. Parked: X-Forwarded-For trust, no session revocation |
| 3 | Encrypted settings store | Needs fixes, then safe | 1 | Settings page 500 on undecryptable secret; endpoint-change exfiltration; key-change lockout; purpose binding |
| 4 | AI provider layer | Needs fixes, then clean | 2 | No audit on test connection; token limits; timeouts ignored on the Claude path |
| 5 | Sheet reader and writer | Needs fixes, then clean | 5 | Short xlsx RangeError; memory blow-up from whitespace rows and forged zip sizes (reproduced to 2.2 GB); guard now inflates every record under a cap |
| 6 | Student import, credentials token | Approved; security: fix before ship, then safe | 1 | Cross-college login ID collision (college codes now `^[A-Z0-9]{2,12}$`), partial-import credential loss, bcrypt CPU DoS, download cap bypass |
| 7 | Email sending | Needs fixes, then approved and safe | 1 | Reset-then-send lockout, College Admin bulk-mail abuse (6,000/day cap), Mailpit bound to all interfaces, College Admin own-contact edit |
| 8 | Subjects console | Approved | 0 | Subject name case-sensitive unique; saveSubject P2025 uncaught |
| 9 | Subject question upload | Approved | 0 | No overall AI time budget (fixed in Task 10); dedupe not atomic across admins |
| 10 | AI drafting for subjects | Needs fixes, then clean | 1 | Drafts accepted for inactive subject; SDK retries overran the 90 s rating deadline |
| 11 | Mixed-test assembly and candidate flow | Needs fixes (task and security), then clean | 1 | Editing a published test skipped the shortfall check; question count shown as total on 5 screens |
| 12 | Scoring, ranking, export | Needs fixes, then clean | 1 | Subject-only Overall unrounded; ranking by IQ / single subject; iqWeight locked once attempts exist |
| 13a | Seed and docs | Not reviewed separately | - | Covered by the final review |

## Open product questions (from the ledger)
- The candidate review page shows subject questions and answers when showReview is on, which exposes the shared bank. Current behaviour kept.
- Certificates carry no rank (FR-031a); IQ-only certificates are unchanged.

## Final whole-branch review
Pending. To be filled by the final review (repo code-reviewer skill, `ecc:typescript-reviewer`, `ecc:security-reviewer`):

- Reviewer / date:
- Findings and fixes:
- Items carried from per-task reviews to check: server-only import (breaks node:test), resetPassword temp-password formula guard, unbacked "key already scrubbed" comment in the AI code, live subject scoring rules.
- Verdict:

## Final-review fix wave
Source: `.superpowers/sdd/PLAN/final-review.md` (Important I1-I3, Minor M1-M9). Checks after the fixes: `npm test` 119/119 pass, `npm run typecheck` clean, `npm run lint` clean, `npm run build` succeeds.

| Item | Fix | Where | Test |
|---|---|---|---|
| I1 | Backfill fallback login IDs are fully upper-cased (`backfillLoginId`). The backfill first repairs earlier mixed-case IDs (`loginId <> upper(loginId)`), skipping and logging only the user id when the upper-case ID is already taken. | `src/lib/students.ts`, `scripts/backfill.ts` | `backfill login IDs are fully upper case…` |
| I2 | Re-upload matches by college + stored roll number (case-insensitive, whitespace collapsed), per SPEC §14 (`matchStudent`). A computed login ID held by anyone else (other college, other roll, non-student) rejects the row with the neutral "This login ID or email is already in use." The matched student's college must equal the row's college, also for Super Admin. Email ownership is compared by user id, so a student whose stored ID predates a code rename can keep their email. Stored login IDs are never rewritten. | `src/lib/students.ts`, `src/app/console/actions.ts` (runImport) | renamed code, `101-2` vs backfilled `NIT-101-2`, hyphenated `NIT-K` cross-college, `matchStudent` cases |
| I2 (related) | `saveCollege` accepts an unchanged legacy code (even with a hyphen); `^[A-Z0-9]{2,12}$` applies to new and changed codes only (`collegeCodeOk`). | `src/lib/students.ts`, `actions.ts` | `college code rule applies to new or changed codes only` |
| I3 | Ruling (default suggested by the final review; BR-008): subject items are left out of the candidate answer review entirely; a single line "Subject questions aren't shown in review." appears when the test had any. IQ review unchanged. Certificate, verify page, dashboard and attempt APIs checked: none render subject question text (the test room shows the paper during the test only, without answers). | `src/app/me/results/[id]/page.tsx` | build; manual QA pending |
| M1 | `resetPassword` and `createAdmin` use `generatePassword`; `tempPassword` deleted. Reset message names the login ID when there is no email. | `actions.ts` | - |
| M2 | `liveCredentials` filters `active: true`. | `src/lib/credentials.ts` | - |
| M3 | `importStudents` and `importQuestions` check in-flight before the rate limit (sends already did). | `actions.ts` | - |
| M4 | Calibration chart and Super Admin question count use IQ questions only (`category: { not: null }`); the count is labelled "active IQ questions". | `console/analytics/page.tsx`, `console/page.tsx` | - |
| M6 | Results CSV has a "Login ID" column after Name. | `api/export/assessment/[id]/route.ts`, `rankings()` selects `loginId` | - |
| M7 | One `neutralise` exported from `sheets.ts`, used by the export route. | `src/lib/sheets.ts`, export route | existing sheet tests |
| M8 | `aiSchema` rejects a base URL with userinfo (`user:pass@`). | `actions.ts` | - (schema lives in a "use server" file) |
| M5, M9 | Recorded debt, not fixed: TECH_DEBT #6 (server-only) and #7 (unused combinedScore index). | `specs/technical-debt/TECH_DEBT.md` | - |
