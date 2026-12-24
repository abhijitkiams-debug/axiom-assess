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

## Release 2: columns (2026-12-24, local only)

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

**Not covered:** live. The load-test tool still expects 18 questions a test and the test now has 25; it was patched only inside the rehearsal containers and needs fixing before task 17.
