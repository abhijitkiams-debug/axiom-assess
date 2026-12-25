# BUG: DSA test start fails once after each deploy (sequence create race)

Status: Done (2026-12-08)
<!-- "Status: Approved" only after the human approves the fix scope. -->

## 1. Summary
Right after the server starts, two or more candidates starting a DSA + LLD test at the same moment can
collide while the server creates the `dsa_variant_seq` sequence. One of them gets HTTP 500 and must
click Start again.

## 2. Steps to Reproduce
1. Deploy (or restart) the app.
2. Before any DSA test has started on this process, have several candidates with no variant yet press
   Start on a DSA + LLD test at the same moment.
3. Seen on live 2026-12-07 in the load-test dry run: 1 of 5 near-simultaneous starts failed.

## 3. Expected vs Actual
- Expected: every start succeeds and gets a variant.
- Actual: one start returns 500 "Something went wrong"; the live log shows `P2010` / Postgres `23505`
  `Key (relname, relnamespace)=(dsa_variant_seq, 2200) already exists.` from `$executeRawUnsafe` in
  `POST /api/attempts/start`. A retry works.

## 4. Environment
Live Railway (`axiom-assess`), Postgres, commit f9ca752. Any environment with concurrent first starts.

## 5. Impact and Severity
Low–medium. Once per server start, only for the first concurrent DSA starts, recoverable by retry, but
it lands at the worst moment (exam start right after a deploy) and gets worse with more server copies.

## 6. Root Cause
`ensureVariant` (`src/lib/engine/dsa-server.ts:17-21`) runs `CREATE SEQUENCE IF NOT EXISTS dsa_variant_seq`
the first time each process needs it (`seqReady` is per process). `IF NOT EXISTS` is not safe under
concurrency in Postgres: two sessions can both see it missing, and the second insert into `pg_class`
fails with `23505` (or `42P07`). The error is not caught, so the request 500s.

## 7. Fix
`sequenceCreator(create)` in `src/lib/engine/dsa.ts` runs the create until it succeeds once and treats
"already exists" (`23505`, `42P07`) as success; `dsa-server.ts` uses it instead of the `seqReady` flag.
No schema, behaviour or API change.

## 8. Regression Test
**Superseded 2026-12-25:** the sequence now comes from migration `1_dsa_sequence`, so `ensureSequence` and its test were removed (hrms-foundation release 3). The race cannot happen: nothing creates the sequence while the app runs.

`tests/regression/dsa-variant-seq-race.test.ts`: `ensureSequence` with a fake `exec` that throws a
Prisma-shaped `P2010` / `23505` error resolves and marks ready (fails before the fix); any other error
still throws; a second call does not run `exec` again.

## 9. Verification
Run 2026-12-08.
- Regression test before the fix: 0 pass, 3 fail (no `sequenceCreator`). After: 3 pass.
- `npm test`: 286 pass, 0 fail. `tsc`, `next lint`: clean.
- Fresh throwaway `copycheck` stack, no `dsa_variant_seq` yet: 20 candidates pressed Start at the same
  moment → 20 × 200, variants 7/7/6, no `23505` / `42P07` / `P2010` in the app log.
- Not shown: the old code failing on that same stack (the race is timing-dependent); the live dry run
  (1 of 5 failed) and the regression test stand for it.
