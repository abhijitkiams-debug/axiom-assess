# DESIGN — Assessment operations (phase 1)

Spec: [SPEC.md](SPEC.md) (Approved). Decisions: [ADR-001](../../../docs/decisions/ADR-001-schema-changes-via-db-push.md), [ADR-002](../../../docs/decisions/ADR-002-ai-provider-adapters.md).

## 1. Affected Modules

| Area | Today | Change |
|---|---|---|
| `prisma/schema.prisma` | 3 roles, email login, 8 IQ categories | new fields/models (§2) |
| `scripts/docker-entrypoint.sh` | `db push` → seed → start | adds `tsx scripts/backfill.ts` after `db push` |
| `src/lib/session.ts`, `src/lib/auth.ts` | session carries `email: string` | `email: string \| null`, adds `loginId`; display falls back to login ID |
| `src/app/api/auth/login/route.ts`, `src/app/login/LoginForm.tsx` | `{ email, password }` | `{ identifier, password }`; lookup by lower-cased email **or** upper-cased login ID |
| `src/app/console/actions.ts` (451 lines) | all console server actions | stays the home for **thin** actions; new logic goes into the `src/lib/*` modules below |
| `src/lib/engine/select.ts` | IQ paper assembly | `assemblePaper` takes `subjectMix`; subject cells use the same difficulty/exposure logic (today's inner loop extracted as `pickFromPool`, not rewritten) |
| `src/lib/engine/attempt.ts` | finalize = IRT over all items; rankings by ability | IRT over IQ items only; subject scoring; `combinedScore`; rankings by `combinedScore` when the test has subjects |
| `src/lib/ai.ts` | Anthropic SDK only | provider adapters (ADR-002); new `rateDifficulty`, `draftSubjectQuestions` |
| `src/components/ImportCandidates.tsx` | CSV upload + inline credentials | xlsx/csv upload, result table, send panel |
| Console pages | — | new `/console/subjects`, `/console/subjects/[id]`; changes to candidates, colleges, questions, questions/ai, assessments new/[id], results, settings; candidate `me/results/[id]`, certificate |

**New modules** (pure logic separated from I/O so it can be unit-tested):

| Module | Responsibility |
|---|---|
| `src/lib/sheets.ts` | read .xlsx/.csv → `{ headers, rows: string[][] }` (cells as displayed text, trimmed); write .xlsx with formula-injection neutralising; build templates |
| `src/lib/students.ts` | `makeLoginId(code, roll)`, `validateStudentRows(rows, ctx)` → `{ valid, rejected[{row, reason}] }` (pure) |
| `src/lib/question-import.ts` | `validateQuestionRows(rows, existingStems)` → valid/rejected (pure); maps letters to the existing `{id,text}` option shape |
| `src/lib/engine/subjects.ts` | `scoreSubject(items, scoring)`, `combinedScore(iqPercentile, subjectPct, iqWeight)` (pure) |
| `src/lib/secrets.ts` | AES-256-GCM `seal(obj, ttl?)` / `open(token)`; key = `SETTINGS_KEY` or HKDF(`AUTH_SECRET`, "settings") |
| `src/lib/settings.ts` | typed `getSetting/saveSetting` for `email.smtp`, `ai.provider`, `app.baseUrl`; secrets sealed at rest; `redact()` for the browser (last 4 chars) |
| `src/lib/mail.ts` | nodemailer transport from settings; `sendCredentialsToStudent`, `sendCredentialsToCollege` (xlsx attachment), `sendTest`; writes `EmailLog` |

## 2. Data Changes

All additive or loosening (nullable), so `prisma db push` applies them without data loss (ADR-001). Update `docs/DATA_MODEL.md`.

```prisma
model User {
  email    String? @unique          // was required
  loginId  String? @unique          // required for CANDIDATE, enforced in app
  @@index([collegeId, rollNumber])
}
model College {
  placementContactName  String?
  placementContactEmail String?
}
model Subject {
  id           String   @id @default(cuid())
  name         String   @unique
  description  String   @default("")
  marksCorrect Float    @default(1)
  marksWrong   Float    @default(0)
  passPercent  Float?
  active       Boolean  @default(true)
  createdAt    DateTime @default(now())
  questions    Question[]
}
enum DifficultySource { AUTHOR AI DEFAULT }
model Question {
  category         QuestionCategory?   // was required; exactly one of category / subjectId (app-enforced)
  subjectId        String?
  subject          Subject? @relation(fields: [subjectId], references: [id])
  difficultySource DifficultySource @default(AUTHOR)
  @@index([subjectId, difficulty, active])
}
model Assessment {
  subjectMix Json @default("{}")    // { subjectId: count }
  iqWeight   Int  @default(50)      // 0..100; subjects weight = 100 - iqWeight
}
model Attempt {
  subjectScores Json?               // { subjectId: { name, correct, wrong, unanswered, score, max, percent, passed } }
  combinedScore Float?
  @@index([assessmentId, combinedScore])
}
model EmailLog {
  id        String   @id @default(cuid())
  kind      String   // credentials-student | credentials-college | test
  recipient String
  subject   String
  status    String   // sent | failed
  error     String?
  actorId   String?
  userId    String?
  collegeId String?
  batchKey  String?  // idempotency key for retries (§3)
  createdAt DateTime @default(now())
  @@index([batchKey])
}
```

- `Assessment.questionCount` keeps meaning "IQ questions"; total = questionCount + Σ subjectMix.
- `AttemptItem` JSON gains optional `s` (subjectId) and `k` (answer-key snapshot) for subject items. `clientPaper` already selects fields explicitly, so `k` never reaches the browser; a unit test guards this.
- `Question.category` nullable: every reader that assumes a category (`clientPaper`, `categoryBreakdown`, question-list filters, `CATEGORIES` lookups) gets a null-guard; IQ-only paths filter `category: { not: null }`.

**Backfill** (`scripts/backfill.ts`, idempotent, runs on every container start after `db push`): candidates with `loginId = null` get `makeLoginId(college.code, rollNumber)`; no college or roll → `<CODE|NA>-<id[0..8]>`; on a clash append `-2`, `-3`… It prints the fallback/suffixed ones. Nothing else needs backfilling (new columns have defaults).

## 3. API Contracts

Server actions (Zod-validated, `requireRole` re-checked, audited). Update `docs/API_CONTRACTS.md`.

| Action | Roles | Input | Output |
|---|---|---|---|
| `importStudents` | SUPER_ADMIN (any college), COLLEGE_ADMIN (own; college column ignored) | FormData: file (.xlsx/.csv ≤ 5 MB) or CSV text; `resetExisting` | `{ created, updated, skipped, rejected[{row,reason}] (first 200), credentials: sealed token (1 h, bound to actor id), preview[{name, loginId, email?}] }` |
| `sendCredentials` | same | `{ token?, userIds?, toStudents, toCollege }` (userIds ⇒ reset passwords first, FR-013) | `{ sent[], failed[{recipient,error}], batchKey }` |
| `retryCredentials` | same | `{ token, batchKey }` | sends only recipients without a `sent` EmailLog row for that batchKey |
| `saveSubject` / `toggleSubject` | SUPER_ADMIN | name, description, marks, passPercent | ActionResult |
| `importQuestions` | SUPER_ADMIN | subjectId, file | `{ imported, aiRated, rejected[{row,reason}] }` |
| `draftSubjectQuestions` | SUPER_ADMIN | subjectId, count 1–20, difficulty 1–5, requirements ≤ 2,000 chars | `{ drafts, dropped }` (review UI reuses `AiDraftPanel`) |
| `saveEmailSettings` / `sendTestEmail` | SUPER_ADMIN | SMTP fields (blank password = keep) | ActionResult |
| `saveAiSettings` / `testAiConnection` | SUPER_ADMIN | provider, key (blank = keep), model, baseUrl | ActionResult / `{ ok, error? }` |
| `saveCollege` (changed) | SUPER_ADMIN; COLLEGE_ADMIN for its own contact fields only | + placement contact | ActionResult |
| `saveAssessment` (changed) | as today | + subjectMix, iqWeight | ActionResult; publish blocked if a subject is short (FR-028) |

Routes:
- `GET /api/templates/students.xlsx`, `GET /api/templates/questions.xlsx`: staff only.
- `POST /api/credentials/download`: body `{ token }`, returns .xlsx; rejects expired or foreign tokens. POST so the token never sits in a URL.
- `POST /api/auth/login`: body `{ identifier, password }`; rate limits keyed on the normalised identifier; uniform error.
- `GET /api/export/assessment/[id]` (changed): adds subject columns, combined score, combined rank.

Email sending runs inside the action in batches of 20 with a per-message timeout (`shortcut:` in-process; move to a job queue if a send exceeds a few thousand). The UI disables the button while pending; `batchKey` makes retries idempotent.

## 4. UI / UX

Reuse `ui.tsx`/`forms.tsx` components and the console layout; follow `docs/DESIGN_SYSTEM.md`. Every new view has loading, empty, error and success states.

- **Candidates**: upload card (file, template link, "reset passwords for existing students") → result panel: counts, rejected-rows table, "Download credentials (.xlsx)", send panel (☐ each student with email · ☐ placement contact), then per-recipient sent/failed list with "Retry failed". The candidate list gains a Login ID column, row selection, and "Send credentials (resets passwords)" with a confirm dialog.
- **Colleges**: placement contact name and email.
- **Subjects** (new, under Question bank in the sidebar): table (name, scoring, active questions by difficulty, status) + create form. Subject page: edit scoring, template download, upload with result table (imported / AI-rated / rejected), link to the filtered question list, "Draft with AI" (shown with an explanation when AI is off).
- **Question bank**: filter by IQ category *or* subject; the difficulty badge shows "AI" when AI-rated.
- **AI drafting**: mode switch "IQ category / Subject"; subject mode shows subject, count, difficulty, requirements.
- **Assessment form**: "Subjects" section (add subject + count, showing available active questions), IQ count may be 0, IQ/subject weight slider when both parts exist. College Admins see active subjects (name, scoring, count), never their questions.
- **Results / rankings / attempt detail**: per-subject score, %, pass/fail; overall score and rank; sort by overall, IQ or a subject.
- **Candidate results & certificate**: subject results block; a subject-only test hides the IQ figure.
- **Settings**: Platform (existing + public base URL), Email (SMTP + test), AI (provider select pre-filling base URL/model, key field showing "saved ••••abcd", test connection).
- **Login**: label "Email or login ID".

## 5. Security Implications

Touches auth, credentials and crypto → entry in `docs/SECURITY_REVIEW.md` and a review with `ecc:security-reviewer`.
- Plain passwords: only in memory and inside the sealed token (AES-GCM, 1 h TTL, bound to the issuing actor id, never logged). EmailLog stores recipient/subject/status only.
- Secrets at rest: SMTP password and AI keys sealed with `SETTINGS_KEY` (new env var in `.env.example` and `docker-compose.yml`; falls back to HKDF from `AUTH_SECRET` with a startup warning). Never returned to the browser.
- Authorization: every new action re-checks the role and, for College Admins, the college of each target user (`userIds` filtered by `collegeId`), as today.
- Uploads: size and type checked (extension + xlsx magic bytes), parsed server-side, row cap, cell length caps (question 2,000, option 500 chars).
- Exports: the existing formula-injection neutraliser is reused for .xlsx and CSV.
- Login: identifier normalised before rate limiting, so `NIT-CSE101` and `nit-cse101` share a bucket; constant-work check kept.
- Self-hosted AI URL: HR-only, http(s) only. New AI calls send question text only, no candidate data.

## 6. Backward Compatibility

- Existing users keep email login; candidates also get a login ID (backfill). Staff keep `loginId = null`.
- Existing questions keep their category; existing assessments get `subjectMix {}`, `iqWeight 50` and rank exactly as today (combinedScore unused when there are no subjects).
- `ANTHROPIC_API_KEY` / `AI_MODEL` still work when no AI setting is saved (FR-034).
- Session JWTs issued before deploy lack `loginId`; it is optional, so nobody is logged out.
- Seed (`prisma/seed.ts`) sets login IDs for demo candidates and adds one demo subject with ~20 questions.

## 7. Alternatives Considered

- **Prisma Migrate instead of `db push`**: proper history, but no baseline exists and the boot process would change. Rejected for now (ADR-001).
- **`openai` npm SDK for OpenAI-compatible providers**: nicer types, but a dependency for one POST endpoint. Plain `fetch` (ADR-002).
- **SheetJS (`xlsx`) instead of `exceljs`**: the npm-registry version is stale with known advisories. `exceljs` chosen.
- **Server-side credential cache (memory/Redis)** instead of the sealed token: breaks with multiple instances or adds Redis. Rejected.
- **Separate question table for subjects**: duplicates the edit/retire/review screens. Reuse `Question` with `subjectId`.

## 8. Decisions

- [ADR-001: schema changes via `db push` + idempotent backfill](../../../docs/decisions/ADR-001-schema-changes-via-db-push.md)
- [ADR-002: AI provider adapters (Anthropic SDK + OpenAI-compatible fetch)](../../../docs/decisions/ADR-002-ai-provider-adapters.md)

New dependencies: `exceljs`, `nodemailer` (+ `@types/nodemailer`). Tests use Node's built-in `node:test` runner through the existing `tsx` dev dependency (no test framework added). A dev-only Mailpit service in `docker-compose.yml` under a `dev` profile covers AC-004/005.
