# Session handoff

Where the last session stopped. Overwritten at the end of every session.
Last updated: 2026-12-03

## Was working on
Phase 1 "assessment operations", Task 13a: demo seed, docs, and the local checks.

## State
specs/features/assessment-operations: Tasks 1-12 implemented and staged; per-task reviews done (see REVIEW.md). Task 13a done: seed (login IDs, "Aptitude" subject with 20 questions), README, DATA_MODEL, API_CONTRACTS, SECURITY_REVIEW, TECH_DEBT, CHANGELOG, TESTS.md and REVIEW.md written. `npm test` (112 pass), typecheck, lint and build all passed. SPEC Status is unchanged. Nothing committed.

## Next step
Task 13b: fresh docker stack under a separate compose project name (never `down -v` the user's stack), walk the three SPEC section 7 journeys, fill the by-hand column of TESTS.md for AC-001..AC-014 and the carried QA items (subject question edit keeps subject and null category; "Java" create, rename, deactivate). Then the final whole-branch review into REVIEW.md. Set Status: Done only after the user confirms.

## Watch out for
- Seed was not run against a database in 13a (only typechecked). Verify idempotency (run twice) in 13b.
- Open product questions: subject questions visible on the candidate review page; no rank on certificates.
- Default `AUTH_SECRET` in docker-compose is public; set `AUTH_SECRET` and `SETTINGS_KEY` for real use.
- Parked security items are in memory/KNOWN_ISSUES.md.
