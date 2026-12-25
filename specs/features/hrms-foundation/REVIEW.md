# REVIEW: HRMS foundation

## Release 3: the lock (2026-12-25)
Three independent reviews: security, database and TypeScript. **No Critical or High findings.** Mediums and the practical Lows are fixed, each with a test seen failing first, except the purge test (the behaviour was already right).

| Finding | Outcome |
|---|---|
| A temporary table could shadow a real one inside the link check | Fixed: `app_check_link()` has a fixed search path |
| The app's database password was sent in readable form when set | Fixed: only a SCRAM verifier is sent |
| Views, materialized views and foreign tables could sidestep the lock | Fixed: startup refuses them |
| A connection that loses its company was not noticed at startup | Fixed: startup refuses it |
| Settings left on the app login could switch behaviour | Fixed: cleared at every start |
| Undo could wait 5 seconds per table | Fixed: one 5-second limit |
| An unsafe password failed after migrating | Fixed: checked before |
| One shared connection for sign-ins and test starts | Fixed: three |
| Certificate codes could be guessed quickly | Fixed: 60 tries a minute per address |
| `npm start` would run with the owner login | Fixed: refused |

**Left for release 4** (TASKS 24a), none reachable with one company: purge beyond five other companies, a busy page, a suspended company's public links, isolation tested in one direction.

**Accepted:** one install per Postgres server; `connection_limit` in the address is ignored; the migration can meet a deadlock under load, so it is released outside test hours.

## Release 2: columns (2026-12-24)
Independent database review of the migration, undo, startup and numbers scripts, and their tests. No data loss or row rewrite found.

| # | Finding | Severity | Outcome |
|---|---|---|---|
| 1 | A start killed mid-migration leaves a mark; release 1 cannot start until it is cleared | Medium | The next start of release 2 clears it (tested). Release 1 cannot be changed, so the manual step is in DEPLOYMENT section 4 |
| 2 | Killed after the change was saved but before Prisma recorded it: every start would apply it again and fail | Medium | Fixed. The migration records itself in its own transaction; a test requires this of every later migration |
| 3 | The 5-second limit applied to each table, so waits could add up | Low to medium | Fixed. All locks are taken in one statement with one 5-second limit |
| 4 | `numbers.sql` missed the variant sequence | Low | Fixed |
| 5 | Undo checks for other companies in `Company` only, not in each record | Low | Accepted. Nothing in release 2 can write another company |
| 6 | The tests' copy of release 1 would have picked up later migrations | Low | Fixed |
| 7 | Could one instance clear another's running migration? | Question | No. Clearing waits for Prisma's own lock (checked) |

**For release 3:** Prisma fills `@default("home")` itself, so it would override a default that follows the connection. Change these fields to `dbgenerated(...)` in release 3.
