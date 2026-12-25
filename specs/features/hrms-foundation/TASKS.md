# TASKS: Parts A and B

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
| 9 | Rehearse, then release 2 (with your OK) | Numbers match | [x] live 2026-12-24 |

## Release 3: the lock

| # | Task | How it's verified | Done |
|---|---|---|---|
| 10 | `companyId` defaults become `dbgenerated(...)` (REVIEW, release 2). Migration: limited login, policies, link checks, database functions, undo script | Every case in DESIGN section 1, on all 27 tables (AC-A2) | [x] |
| 11 | `db.ts`: current company, `runAs`, `sys`, client limits | Unit tests: no company throws; a forged or expired cookie throws; two companies at once never mix | [x] |
| 12 | Session carries the company; sessions without one count as ours; suspended company refused | Existing session tests, plus AC-A6 | [x] |
| 13 | Fix lookups that are now unique per company; seed and backfill scripts too | Type check clean; seeding twice changes nothing | [x] |
| 14 | Background jobs, certificates and share links name their company | Purge touches only its own company; public pages open (FR-A12) | [x] |
| 15 | Startup check for login and missing policies; owner login removed before serving | Refuses a superuser; refuses a table with no policy | [x] |
| 16 | Isolation test: every page, action, export and download, each role, with another company's IDs | AC-A1. Removing one policy makes it fail; an unlisted route fails the build | [x] |
| 17 | Load test at the test-day target; connection count | Pages at most 10% slower; under the limit | [x] |
| 18 | A test started on release 2 finishes on release 3 | All answers kept (AC-A9) | [x] |
| 19 | Security review, code review, rehearse (done 2026-12-25), then release 3 (with your OK) | No open serious findings; numbers match; AC-A4 | [x] |

## Release 4: second company

**On hold** until there is a customer for it (owner, 2026-12-25). Releases 5 to 7 come first.

| # | Task | How it's verified | Done |
|---|---|---|---|
| 20 | Migration: remove the old unique-everywhere rules and the fallback to our company; undo script | Same email and login ID in two companies (AC-A5) | [ ] |
| 21 | `/c/[slug]/login`, sign-out address, neutral message | Unknown, suspended and wrong password look the same | [ ] |
| 22 | Shared question bank for other companies | A new company can run a test; our questions unchanged and still editable | [ ] |
| 23 | Platform Owner: create, suspend, restore, counts | A new company starts empty; its admin signs in; no record is reachable (AC-A7) | [ ] |
| 24 | Support access: request, approve, read-only viewing, end, log | AC-A7, including every form and action refused | [ ] |
| 24a | From the release 3 review: the hourly purge must reach a sixth company; a friendly page when all places are busy; decide whether a suspended company's share links and certificates stay open; run the isolation test in both directions | Each has a test, or your decision | [ ] |
| 25 | Browser check on desktop and 375 px, by keyboard; docs and glossary updated | TESTS.md complete; AC-A10 | [ ] |
| 26 | Second security review, rehearse, then release 4 (with your OK) | Numbers match | [ ] |

# Part B: Employees

Plan approved 2026-12-25: [PLAN-PART-B.md](PLAN-PART-B.md). Starts once release 3 is live.

## Release 5: records

| # | Task | How it's verified | Done |
|---|---|---|---|
| 27 | Migration `4_people`: the tables in DESIGN-PART-B section 2 with lock, links and undo script | `lock.test.ts` and `companies.test.ts` cover every new table; apply, undo, apply | [x] |
| 28 | `employees_as_of(date)`, measured with 10,000 made-up people | Search under 1 second; sees one company only | [x] |
| 29 | `src/lib/people/changes.ts`: dated changes, corrections, future changes, status from dates | AC-B2, AC-B3; a correction of a correction; both sides of midnight in the company's time zone | [x] |
| 30 | `src/lib/people/access.ts`: `seen` and `peopleWhere`; HR access setting, off by default | AC-B1, AC-B6; both functions agree for every viewer and person; counts included | [x] |
| 31 | Reporting line: loops on any date, leaving with reports, rehire | AC-B4, BR-3, BR-4, BR-7; a handover on one day; two changes at once | [x] |
| 32 | Structure page: add, rename, nest, retire | Retiring one in use, today or later, is refused with the names | [x] |
| 33 | Employees list, record, history, "as of", make a change, private details | AC-B8; second editor is told; nobody edits their own work details | [x] |
| 34 | Browser check at desktop and 375 px, by keyboard; security and code review; load test; rehearse; then release 5 (with your OK) | AC-B9 for these pages; no open serious findings | [x] |

## Release 6: moving in

| # | Task | How it's verified | Done |
|---|---|---|---|
| 35 | Read any sheet: choose the heading row, repeated headings, dates, leading zeros; encrypted storage and 7-day deletion | Awkward files in SPEC section 9; expired imports are gone | [x] |
| 36 | Match columns and words, saved for next time; preview with row problems | AC-B5; the same person twice is flagged, never merged | [x] |
| 37 | Confirm in one step, undo, re-upload with "changed here" and "changed there" | AC-B11; connection cut halfway saves nothing | [x] |
| 38 | Salary, bank and PAN columns never kept | AC-B13: searched for in the database, logs and files | [x] |
| 39 | Past job changes file; "not known here" before the import | AC-B12 | [x] |
| 40 | Check sheet; full export that reads back | AC-B14, AC-B15 | [x] |
| 41 | Keka, Darwinbox, greytHR and Zoho layouts with made-up people; 1,000 rows preview under 30 seconds | AC-B10 | [x] |
| 42 | Browser check, reviews, rehearse, then release 6 (with your OK). You move your data in | AC-B9; your check sheet matches | [ ] |

## Release 7: everyone

| # | Task | How it's verified | Done |
|---|---|---|---|
| 43 | Role `EMPLOYEE`; give, link and stop sign-ins; email already used by a candidate | A leaver's next click is refused; nothing is emailed | [x] |
| 44 | My record, My team, Directory | AC-B1, AC-B7; a manager loses access the day the line changes | [x] |
| 45 | Groups: rules and preview | Preview changes when a person moves; respects HR's scope | [x] |
| 46 | Hiring evidence on the record, HR only | FR-B12; manager and employee never see it | [x] |
| 47 | Browser check, reviews, rehearse, documents, then release 7 (with your OK) | Every AC-B recorded in TESTS.md | [ ] Built, reviewed and rehearsed; waiting for the OK to release |
