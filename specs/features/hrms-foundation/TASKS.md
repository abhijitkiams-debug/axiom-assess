# TASKS: Part A

Each task is independently verifiable. Tick only after its check passed. Tests are written first and must fail before the code exists.

## Release 1: migrations

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Restore a live backup locally. Confirm the live Postgres version and that its login is a superuser. Compare schemas | Zero differences, or a listed fix | [x] zero differences; Postgres 18.7; superuser |
| 2 | Baseline migration `0_init`; `dsa_variant_seq` in its own migration, so adopted databases get it too | An empty database and the restored copy both end up identical to the schema | [x] |
| 3 | Startup uses migrations; marks the baseline on an existing database only when it matches | Test: empty, existing, already-migrated and drifted databases. The last one stops | [x] |
| 4 | Postgres in CI, and a helper that builds a fresh test database | CI runs one database test green | [x] |
| 5 | Rehearse, then release 1 (with your OK) | Numbers match; the site answers | [x] live 2026-12-24 |

## Release 2: columns

| # | Task | How it's verified | Done |
|---|---|---|---|
| 6 | Script that records and compares the numbers in PLAN | Catches a row deleted and a score changed on purpose | [x] |
| 7 | Migration: `Company`, `SupportAccess`, `companyId` on 27 tables, per-company unique keys beside the old ones, undo script | Apply, undo, apply on the copy; numbers match (AC-A3, AC-A8) | [x] |
| 8 | Release 1's version runs on the new columns | Its sign-in, test and export work on the migrated copy | [x] |
| 9 | Rehearse, then release 2 (with your OK) | Numbers match | [ ] rehearsed; release waits for your OK |

## Release 3: the lock

| # | Task | How it's verified | Done |
|---|---|---|---|
| 10 | `companyId` defaults become `dbgenerated(...)` (REVIEW, release 2). Migration: limited login, policies, link checks, database functions, undo script | Every case in DESIGN section 1, on all 27 tables (AC-A2) | [ ] |
| 11 | `db.ts`: current company, `runAs`, `sys`, client limits | Unit tests: no company throws; a forged or expired cookie throws; two companies at once never mix | [ ] |
| 12 | Session carries the company; sessions without one count as ours; suspended company refused | Existing session tests, plus AC-A6 | [ ] |
| 13 | Fix lookups that are now unique per company; seed and backfill scripts too | Type check clean; seeding twice changes nothing | [ ] |
| 14 | Background jobs, certificates and share links name their company | Purge touches only its own company; public pages open (FR-A12) | [ ] |
| 15 | Startup check for login and missing policies; owner login removed before serving | Refuses a superuser; refuses a table with no policy | [ ] |
| 16 | Isolation test: every page, action, export and download, each role, with another company's IDs | AC-A1. Removing one policy makes it fail; an unlisted route fails the build | [ ] |
| 17 | Load test at the test-day target; connection count | Pages at most 10% slower; under the limit | [ ] |
| 18 | A test started on release 2 finishes on release 3 | All answers kept (AC-A9) | [ ] |
| 19 | Security review, code review, rehearse, then release 3 (with your OK) | No open serious findings; numbers match; AC-A4 | [ ] |

## Release 4: second company

| # | Task | How it's verified | Done |
|---|---|---|---|
| 20 | Migration: remove the old unique-everywhere rules and the fallback to our company; undo script | Same email and login ID in two companies (AC-A5) | [ ] |
| 21 | `/c/[slug]/login`, sign-out address, neutral message | Unknown, suspended and wrong password look the same | [ ] |
| 22 | Shared question bank for other companies | A new company can run a test; our questions unchanged and still editable | [ ] |
| 23 | Platform Owner: create, suspend, restore, counts | A new company starts empty; its admin signs in; no record is reachable (AC-A7) | [ ] |
| 24 | Support access: request, approve, read-only viewing, end, log | AC-A7, including every form and action refused | [ ] |
| 25 | Browser check on desktop and 375 px, by keyboard; docs and glossary updated | TESTS.md complete; AC-A10 | [ ] |
| 26 | Second security review, rehearse, then release 4 (with your OK) | Numbers match | [ ] |
