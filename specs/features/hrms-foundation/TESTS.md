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

**Not covered:** the CI run (needs a push). The rehearsal opened only the sign-in page of each version. Local development still uses Postgres 16.
