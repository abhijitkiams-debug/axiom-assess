# TASKS — Assessment operations (phase 1)

Each task is independently verifiable. Tick only after its check passed. Details per task: [PLAN.md](PLAN.md).

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Test harness, schema, `makeLoginId`, backfill | `npm test`, typecheck; container starts on existing data, demo candidates get login IDs | [x] |
| 2 | Sign in with email or login ID | `identifier.test.ts`; sign in with lower-case login ID; security review entry | [x] |
| 3 | Secrets, settings store, Settings page | `secrets.test.ts`, `settings.test.ts`; no plain secret in `Setting` rows | [x] |
| 4 | AI provider adapters | `ai-provider.test.ts`; Test connection shows provider error on bad key; fallbacks intact | [x] |
| 5 | Sheets I/O and templates | `sheets.test.ts`; both templates open in Excel | [x] |
| 6 | Student import (HR + College Admin) | `students.test.ts`; AC-001, AC-002, AC-003 | [x] |
| 7 | Email + credentials delivery | `mail.test.ts`; AC-004, AC-005, AC-006 via Mailpit | [x] |
| 8 | Subjects CRUD | `subjects-validate.test.ts`; create/deactivate in browser; College Admin 404 | [x] |
| 9 | Question import + AI difficulty | `question-import.test.ts`, `rate-difficulty.test.ts`; AC-007, AC-008 | [x] |
| 10 | AI drafting for subjects | `draft-subject.test.ts`; AC-011 drafting | [x] |
| 11 | Assessments with subjects | `select.test.ts`, `client-paper.test.ts`; AC-010; no answers in network | [x] |
| 12 | Scoring, combined rank, results, export, certificate | `subjects-scoring.test.ts`, `rankings.test.ts`; AC-009, AC-009a | [x] |
| 13 | Seed, docs, full verification, reviews | test/typecheck/lint/build green; fresh `docker compose` journeys; AC-001…014 in TESTS.md; REVIEW.md | [x] |
