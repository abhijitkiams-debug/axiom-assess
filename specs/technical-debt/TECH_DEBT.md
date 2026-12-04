# Tech debt

Shortcuts, compromises and refactoring opportunities. Remove an entry when it
is paid off.

| # | Added | Where | Shortcut taken | Why | Fix when | Effort |
|---|---|---|---|---|---|---|
| 1 | 2026-12-03 | prisma/, scripts/docker-entrypoint.sh | Schema applied with `prisma db push` plus a login-ID backfill; no Prisma Migrate history | Additive changes only; fastest path for a local Docker product | Before a production deployment with data that must survive destructive schema changes, or when a second environment needs a reviewed migration trail | M |
| 2 | 2026-12-03 | src/lib/mail.ts, console actions | Email is sent in process inside the server action (batches of 20, per-message timeout); no queue, no background job | Volumes are small (5,000 cap, 6,000/day per college); avoids new infrastructure | Sends regularly outlive the HTTP response, or a lost response loses reset passwords (see KNOWN_ISSUES) | M |
| 3 | 2026-12-03 | src/lib/ratelimit.ts, mail, import and AI-rating actions | Rate limits and "one in flight per actor" guards are in-memory, per process | Single container today | Before running more than one instance: move to Redis or a DB-backed limiter (the college daily mail cap is already DB-backed) | M |
| 4 | 2026-12-03 | src/lib/settings.ts | No "clear saved secret" option; settings read-modify-write without a transaction | Rare edits by one admin | When two admins edit settings concurrently or a clear is requested | S |
| 5 | 2026-12-03 | src/lib/engine (subject scoring) | Subject marks are read live at finalize, not snapshotted at attempt start | HR rarely edits marks mid-test | When a rule edit during a live test is a real use case | S |
| 6 | 2026-12-03 | src/lib/secrets.ts, settings.ts, mail.ts, credentials.ts | No `server-only` import (final review M5); today no `"use client"` module imports them | `server-only` throws under plain `node:test` | Run tests with `node --conditions=react-server --import tsx --test …` so `server-only` resolves to its empty module, then add the import to all four | S |
| 7 | 2026-12-03 | prisma/schema.prisma (Attempt) | `@@index([assessmentId, combinedScore])` is unused and the stored `combinedScore` is written but never read; `rankings()` recomputes combined scores in memory (final review M9) | Ranking cohorts are small; in-memory is simple | Rank in SQL from the stored column when cohorts grow, or drop the index and column | S |
| 8 | 2026-12-04 | src/app/console/assessments/[id]/page.tsx, src/app/console/analytics/page.tsx | The College/Batch/Branch filter form is duplicated across Results and Analytics | Shipped the two screens separately to keep the diff small | Next change to the filters: extract one shared filter component | S |
| 9 | 2026-12-04 | src/app/console/actions.ts (`runImport`, `saveAssessment`) | No DB-backed tests for `runImport` and `saveAssessment`; only their pure helpers are unit-tested (the AC run covered them by hand on a throwaway stack) | Test suite is pure `node:test` with no database | When a test database is added to CI, or before the next change to either action | M |
