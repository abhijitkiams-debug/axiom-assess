# Session handoff

Where the last session stopped. Overwritten at the end of every session.
Last updated: 2026-12-04

## Was working on
- Proctoring gates (specs/features/proctoring-gates), Task 4: docs and browser verification.
- Production deploy (specs/features/production-deploy): built 2026-12-04; seed run on a throwaway DB pending (TESTS.md). Not committed.

## State
Tasks 1-3 built and reviewed; Task 4 docs written (DATA_MODEL, API_CONTRACTS, SECURITY_REVIEW, CHANGELOG, TESTS.md, REVIEW.md). `npm test` 204 pass, typecheck, lint, build pass. Browser walk passed AC-001, 002, 004 (except LOOK_AWAY), 005, 007, 010-013. Docker Desktop stopped mid-walk because the host disk filled up, so AC-003, AC-006 and AC-008 are NOT VERIFIED. Nothing committed; feature code is staged, Task 4 docs are unstaged. SPEC Status still Approved.

## Next step
1. Free host disk space and restart Docker Desktop.
2. Remove the throwaway project: `docker compose -p iqpgverify down -v` (check the `-p`), and the unfinished `iqpgverify-app` image.
3. Restart the live stack with `docker compose start` from iq-platform/ and check the user count is 76.
4. Walk AC-003, AC-006, AC-008; decide REVIEW.md F-1 (reload re-records FACE_DETECTION_UNAVAILABLE).
5. Production deploy: run the seed twice on `-p iqprodcheck` with SEED_DEMO=0 (see its TESTS.md), then `down -v` that project only.

## Watch out for
- Never `down -v` the `iq-platform` project: its `pgdata` holds real data. Verify on a separate `-p` project.
- The host disk is nearly full; `docker compose up --build` fails with an I/O error and can take Docker Desktop down.
- The login page is statically prerendered, so `SHOW_DEMO_ACCOUNTS=1` in docker-compose has no effect in the built image (pre-existing).
- A session cookie for a deactivated or deleted user loops /console <-> /login (pre-existing; P2-2 in SECURITY_REVIEW).
- Default `AUTH_SECRET` in docker-compose is public; set `AUTH_SECRET` and `SETTINGS_KEY` for real use.
- The seed adds staff demo users only on an empty database; existing databases need staff created on the Users page.
- The resume worker loads `src/lib/resume.ts` through Node type stripping: needs Node >= 22.18 (`engines` in package.json).
- Phase 2 "people" is Done and committed (9a59b50, not pushed).
