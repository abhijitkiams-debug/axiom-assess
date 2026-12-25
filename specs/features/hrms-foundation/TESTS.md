# TESTS: HRMS foundation

## Release 1: migrations (2026-12-24, local only)

| Check | Result |
|---|---|
| Type check, lint | Clean |
| `npm test` with a test database | 378 of 378 pass |
| `npm test` without one | 6 database tests skipped; in CI this fails instead |
| Production image build | Passes |

**`tests/integration/migrate.test.ts`:** empty database; existing database adopted with its rows; sequence keeps its position; second run changes nothing; mismatched database refused and untouched; previous version's schema step still works afterwards.

**Rehearsal with the real images**, on a copy of the local test database (28 tables, 7,580 rows; `RateLimit` left out because it changes on its own). A checksum of every table was identical after each step:
1. Release 1 started and adopted the database.
2. Rolled back to the current version (`b537987`): started.
3. Release 1 again: started.
4. With a column added by hand: refused to start and named the problem.

**Live database, read-only (2026-12-24):**
- Backup taken; its checksum matches the one computed on the server, and it restored without errors.
- Postgres 18.7, 315 MB, 29 tables. The app's login is a superuser and bypasses row-level security, as DESIGN expects.
- Structure compared with `schema.prisma`: no differences. `dsa_variant_seq` exists.

**Rehearsal on that copy, on Postgres 18.7** (28 tables, 49,229 rows; `RateLimit` left out), on a network with no internet access. Every table's checksum and the sequence were identical after each step, and `/login` answered 200:
1. Release 1 adopted the database.
2. Rolled back to `b537987`.
3. Release 1 again: nothing left to apply.
4. A second copy with a column added by hand: refused to start, nothing changed.

**Also on Postgres 18:** 378 of 378 tests pass, and every company separation check in DESIGN section 1 gives the same result as on 16.

**CI** (commit `69c6115`, Postgres 18): 378 of 378 pass, none skipped.

**Live release, 2026-12-24 21:30 IST** (Railway deploy `962617ee`):
- Before: no test open or starting within three hours, no attempt in progress; a fresh backup taken and restored.
- `/login` was checked 43 times during and just after the deploy: 200 every time.
- The log shows "No difference detected", `0_init` adopted, `1_dsa_sequence` applied.
- Checksums of 28 live tables and the sequence position: identical before and after. The only addition is `_prisma_migrations`.
- Home and sign-in pages open; console, student and API pages refuse visitors; a made-up sign-in is refused; no errors in the log.

**Not covered:** pages behind sign-in were not opened on live. Certificates and share links could not be compared: no test has its results published, so every certificate is withheld by design, and there are no share links. Local development still uses Postgres 16.

## Release 2: columns (2026-12-24)

| Check | Result |
|---|---|
| Type check, lint | Clean |
| `npm test`, Postgres 18 | 387 of 387 pass |
| Database tests, Postgres 16 | 16 of 16 pass |
| Production image build | Passes |

**`tests/integration/companies.test.ts`:** the numbers script catches a deleted row and a changed score; every record becomes ours; old unique rules still hold; release 1 starts and writes on the new columns; undo restores release 1's structure exactly and can be applied again; undo refuses once another company exists; busy tables stop the release within 5 seconds in total, change nothing and block no later start; a start killed before or after the change is saved recovers; every migration records itself in its own transaction.

**Two traps found and fixed in `scripts/migrate.mjs`:**
- After a failed migration Prisma leaves a mark that stops every version from starting, release 1 included. Startup now clears it.
- A database from before migrations was compared with today's schema, so release 2 would have refused it. It is now compared with the schema of that time.

**Rehearsal on the live backup of 2026-12-24 21:25** (Postgres 18.7, no internet access; 28 tables, 49,229 rows, and the variant sequence), repeated in full after the review fixes. Every table identical after each step, and no record outside our company: release 1, release 2, back to release 1, undo script, release 2 again. The change itself took 38 ms.

**Behaviour, on three copies:** release 1 before the change, release 1 after it, release 2. Identical in all three:
- Admin sign-in and the main console pages.
- 19 test exports (673 ranked rows) and a combined ranking (175 rows).
- 20 certificates, with results published on the copies only.
- 20 simulated students per copy took a full test: all finished, 500 of 500 answers saved.

**CI** (commit `4bbafec`, Postgres 18): 387 of 387 pass, none skipped.

**Live release, 2026-12-24 23:13 IST** (Railway deploy `b8c023ec`):
- Before: no test open or starting within three hours, no attempt in progress; a fresh backup taken and restored.
- `/login` was checked 41 times during and just after the deploy: 200 every time.
- `scripts/numbers.sql` before and after: identical, and no record outside our company. `companyId` is on 27 tables and `SupportAccess`.
- Home and sign-in pages open; console, student and export pages refuse visitors; a made-up sign-in is refused; no errors in the log.

**Not covered:** pages behind sign-in were not opened on live. The load-test tool still expects 18 questions a test and the test now has 25; it was patched only inside the rehearsal containers (fixed in release 3).

## Release 3: the lock (2026-12-25)

| Check | Result |
|---|---|
| Type check, lint, production build | Clean |
| `npm test`, Postgres 18 and 16, after the review fixes | 427 of 427 pass on each |
| A release landing mid-test: 50 candidates start on release 2, finish on release 3 | No failed request, 50 of 50 submitted, 1,250 of 1,250 answers kept (AC-A9) |

**Rehearsal on the live backup** (taken 2026-12-24 23:08, 53,300 rows, no internet access). Release 3, release 2 on the locked database, undo, release 2, release 3 again: all 29 tables identical after each step, and no record outside our company.

**Behaviour on two copies, release 2 and release 3: identical** (AC-A4). Admin sign-in and the main console pages, 19 test exports (673 ranked rows), a combined ranking (175 rows) and 20 certificates. 20 simulated students per copy finished with 500 of 500 answers saved.

**Speed, side by side.** The same request to both releases, one at a time, alternating which goes first, 155 rounds:

| Request | Release 2, median | Release 3, median | Change |
|---|---|---|---|
| Candidate pages (home, test room, result) | 14.4 to 16.7 ms | 15.3 to 17.1 ms | 2.2 to 5.6% slower |
| Eight console pages | 14.8 to 38.9 ms | 14.9 to 39.5 ms | 1.1% faster to 5.0% slower |
| Save an answer | 2.4 ms | 2.5 ms | 4.4% slower |
| Submit | 4.9 ms | 5.2 ms | 6.7% slower |
| Start a test | 14.1 ms | 15.6 ms | 10.4% slower |

Every page is within the 10% limit. Starting a test is 1.5 ms over a request that is not a page.

**Load, 1,000 candidates at the test-day pace, two runs per release.**

| Run | Finished | Failed requests | Connections, most |
|---|---|---|---|
| Release 2, first | 832 | 0.72% | 43 |
| Release 3, first | 1,000 | 0 | 53 |
| Release 3, second | 1,000 | 0 | 53 |
| Release 2, second | 1,000 | 0 | 43 |

Release 3 dropped nobody and stayed under the limit of 100 connections. **The response-time targets were missed by both releases here.** This Mac runs the site, the database and 1,000 candidates at once, and stalls; two runs of release 2 differed by up to 11 times. So these runs show nothing about speed, which is why the side-by-side test was added.

**Not covered:** speed under load on Railway, where a round trip to the database takes longer than on this Mac.

**CI** (commit `1967d29`, Postgres 18): 427 of 427 pass, none skipped.

**Live release, 2026-12-25 12:15 IST** (Railway deploy `89b33474`):
- Before: no test open or starting within three hours, no attempt in progress. The backup of 09:58 was restored and the full rehearsal repeated on it; live was still identical to it just before the release.
- `/login` was checked 35 times during and just after the deploy: 200 every time.
- `scripts/numbers.sql` before and after: identical (53,301 rows), no record outside our company.
- Every connection from the site uses `axiom_app`: not a superuser, cannot bypass the lock, owns no tables. The lock is on for 30 tables.
- Home and sign-in pages open; console, student and export pages refuse visitors; a made-up certificate code and share link show nothing; a made-up sign-in is refused. No errors in the log beyond Railway's first health check, made before the site was up.

**Not covered:** pages behind sign-in were not opened on live.

## Release 5: records (live 2026-12-25)

| Criterion | Test |
|---|---|
| AC-B1, AC-B2, AC-B6, BR-5, BR-6 | `people-access.test.ts`: what each role sees; the page rule and the list rule agree for every viewer, person and level; counts and searches |
| AC-B2, AC-B3, AC-B4, BR-2, BR-3, BR-4, BR-7 | `people-dates.test.ts`: dated values, corrections, loops, leaving, rehire, moving a team, 10,000 people |
| AC-B8, FR-B7 | `people-record.test.ts`: history, private details logged before they are shown; the database refuses to rewrite history |
| AC-A1 for the new pages and actions | `isolation.test.ts`: 4 pages and 17 action calls with another company's IDs, and who may open them |

| Check | Result |
|---|---|
| Type check, lint, production build | Clean |
| `npm test`, Postgres 18 | 473 of 473 pass, none skipped |
| Database tests, Postgres 16 | 105 of 105 pass |
| Browser, 1360 and 375 px, by keyboard | Every page and panel works; no sideways scrolling; no console errors. Changes, corrections, leaving, rehire, moving 28 people, two people editing at once, HR with no access and with one place |

**10,000 made-up people** (this Mac, while other tests ran): search 0.5 to 0.7 s, a page of the list 0.5 s, the same page for a past date 0.5 s, one record 6 ms, moving a team of 200 4.8 s.

**Rehearsal on the live backup** (2026-12-25 09:58, 53,301 rows, no internet access). Release 3 to 5, release 3 on the new database, undo, release 3, release 5 again: all 29 existing tables identical after every step, 9 new tables, no record outside our company. The change took 3 seconds including the start. With anything in the new tables, undo refuses and nothing changes.

**Behaviour on two copies, release 3 and release 5: identical.** Admin sign-in, the main console pages, 19 test exports (673 ranked rows), a combined ranking (175 rows), 20 certificates, and 20 simulated students per copy with 500 of 500 answers saved.

**Speed, side by side**, 102 rounds: candidate pages 1.7 to 4.3% slower, eight console pages 5.1% faster to 1.5% slower, saving an answer 0.8% slower, starting and submitting unchanged. Nothing is more than 0.7 ms slower.

**Load, 1,000 candidates at the test-day pace, one run:** 1,000 of 1,000 finished, 25,000 of 25,000 answers saved, no failed request, at most 29 connections, every response-time target met (slowest at p95: 22 ms). Password sign-in was not part of this run; it was checked in the behaviour comparison.

**CI** (commit `0ee236e`): passed.

**Live release, 2026-12-25 13:42 IST** (Railway deploy `44ce34cb`):
- Before: no test open or starting within three hours, no attempt in progress. The 13:28 backup matched live exactly and the full rehearsal was repeated on it.
- `/login` was checked 29 times during and just after the deploy: 200 every time.
- `scripts/numbers.sql` before and after: all 29 tables identical (53,301 rows), nine new empty tables, no record outside our company.
- The lock is on for 39 tables. The site connects as `axiom_app`, which cannot bypass it and owns no tables.
- The new pages send visitors to sign in. No errors in the log beyond Railway's first health check, made before the site was up.

**Not covered:** the new pages were not opened signed in on live; speed on Railway; a real spreadsheet of people (release 6).

## Release 6: moving in (live 2026-12-25)

| Criterion | Test |
|---|---|
| AC-B5, AC-B10 to AC-B15 | `people-import.test.ts`: preview, confirm, undo, re-upload, history file, pay and ID columns searched for in the database, check sheet, export into an empty company |
| AC-B10 | `people-import-layouts.test.ts`: Keka, Darwinbox, greytHR and Zoho layouts with made-up people |
| Awkward files (SPEC section 9) | `people-import-read.test.ts`, `sheets.test.ts` |
| 7-day deletion | `current-company.test.ts` |
| AC-A1 for the new page, routes and actions | `isolation.test.ts` |

| Check | Result |
|---|---|
| Type check, lint, production build | Clean |
| All tests, Postgres 18 | 523 of 523 pass, none skipped |
| Database tests, Postgres 16 | 126 of 126 pass (isolation included) |
| Browser, 375 and 1280 px, 1,000 made-up people | No sideways scrolling, no console errors. Upload to preview by keyboard. Each step up to the preview about 0.2 s; saving 943 people 1.8 s; 57 real problems explained. Second file, refused save, undo, history file, template and export all work; the export reads back as nothing to do |

**Rehearsal on the live backup** (2026-12-25 13:28, and again on the 14:31 backup, which matched live exactly; 53,301 rows, no internet access). Release 5 to 6, release 5 on the new database, undo, release 5, release 6 again: all 38 tables identical after every step. The change took 3 seconds including the start. With anything imported, undo of the release refuses and nothing changes.

**Behaviour on two copies, release 5 and release 6: identical.** Sign-in, main console pages, 19 exports (673 ranked rows), a combined ranking (175 rows), 20 certificates, 20 simulated students per copy with 500 of 500 answers saved.

**Found while rehearsing:** a backup restored onto a new server needs the login `axiom_app` created first. Added to DEPLOYMENT section 6.

**CI** (commit `4cafba5`): passed.

**Live release, 2026-12-25 14:42 IST** (Railway deploy `dda37b80`):
- Before: no test open or starting within three hours, no attempt in progress, live unchanged since the 14:31 backup.
- `/login` was checked 29 times during and just after the deploy: 200 every time.
- `scripts/numbers.sql` before and after: all 38 tables identical (53,301 rows), no record outside our company. The lock is on for 39 tables.
- The new page sends visitors to sign in; the export and template answer 401 without a sign-in. No errors in the log beyond Railway's first health check, made before the site was up.

**Not covered:** the new pages were not opened signed in on live; a real export from any of the four products; the owner's own file; the 1,000-candidate load test (nothing in the test room changed); speed on Railway.

## Release 7: everyone (live 2026-12-25)

| Criterion | Test |
|---|---|
| AC-B1 | `isolation.test.ts`: every page and action, by role, with an employee and a manager; `people-everyone.test.ts`: the team and the directory's five fields |
| AC-B7 | `isolation.test.ts`: own contact details save; a date of birth sent with them is ignored; other people's records and HR's actions are refused. The sign-in ends on the last day, for the next click and the next login |
| FR-B8, FR-B23, BR-1, BR-5 | `people-signins.test.ts`: give, link, stop, new password; nothing emailed; the last Company Admin stays |
| FR-B10 | `people-everyone.test.ts`: the team changes the day the line does |
| FR-B11 | `people-everyone.test.ts`: group rules, preview, HR's own scope |
| FR-B12 | `people-everyone.test.ts`, `isolation.test.ts`: results and scorecards for HR only |
| Going back | `lock.test.ts`: undo is refused while anyone signs in as an employee |
| AC-B9 | Browser check below |

AC-B2 to AC-B6 and AC-B8 are under release 5, AC-B5 and AC-B10 to AC-B15 under release 6. They were run again here and pass.

| Check | Result |
|---|---|
| Type check, lint, production build | Clean |
| All tests, Postgres 18 | 542 of 542 pass, none skipped |
| Database tests, Postgres 16 | 145 of 145 pass (isolation included) |
| Browser, 375 and 1280 px, 133 made-up people | No sideways scrolling and no failed requests. Own details opened and saved, and a team row opened, by keyboard alone. A save from an old tab is refused. Give, new password, stop, switch on, link, several at once with the password file, groups: all work |

**Rehearsal on the live backup** (2026-12-25 14:31, 53,301 rows, no internet access). Release 6 to 7, release 6 on the new database, undo, release 6, release 7 again: all 38 tables identical after every step. The change took 3 seconds including the start. With one employee sign-in in place the undo is refused, as intended.

**Behaviour on two copies, release 6 and release 7: identical.** Sign-in, main console pages, 19 exports (673 ranked rows), a combined ranking (175 rows), 20 certificates, 20 simulated students per copy with 500 of 500 answers saved. On the release 7 copy the new pages open for a Company Admin and for an employee.

**CI** (commit `e088587`): passed. `/verify` had one red: "CI runs the database tests", which fails by design when no test database is set; the suite with a database is above.

**Live release, 2026-12-25 16:10 IST** (Railway deploy `38e26f39`):
- Before: no test open or starting within three hours, no attempt in progress, live unchanged since the 16:01 backup.
- `/login` was checked 33 times during and just after the deploy: 200 every time.
- `scripts/numbers.sql` before and after: all 38 tables identical (53,301 rows), no record outside our company.
- The new pages send visitors to sign in; the export answers 401. No errors in the log beyond Railway's first health check, made before the site was up.

**Not covered:** the new pages were not opened signed in on live; real employees; a screen reader; the 1,000-candidate load test (nothing in the test room changed); speed on Railway.
