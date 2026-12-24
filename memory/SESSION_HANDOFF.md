# Session handoff

Where the last session stopped. Overwritten at the end of every session.
Last updated: 2026-12-24

## Was working on
- HRMS foundation, Part A. Release 1 (migrations) is live: commit 69c6115, Railway deploy 962617ee.

## State
- Release 2 (companyId columns) is built and rehearsed on a live copy, with the notes for release 1. Nothing of it is committed.
- Live runs Postgres 18 and its login is a superuser.
- Live backups (real student data) are in `~/axiom-backups`, outside the repo. Delete them after release 4.

## Next step
1. Release 2: ask the owner, then commit, push, wait for CI, back up, deploy, compare `scripts/numbers.sql` before and after.
2. Before release 3 the owner adds `APP_DB_PASSWORD` on Railway; before release 4 they name the Platform Owner.

## Watch out for
- A local database older than release 1 (such as the `iq-platform_pgdata` volume) may be refused as "does not match". Start commit b537987 on it once, then the current version.
- `scripts/loadtest/run.mjs` expects 18 questions; the test has 25. Fix it before task 17.
- Throwaway stacks: this directory is named iq-platform, the same as the live compose project, so always pass `-p <name>` and use `ports: !override` to avoid port 3100.
- Never `down -v` the `iq-platform` project: its `pgdata` holds real data. Verify on a separate `-p` project.
- Keep 10+ GB free on the host: with ~1 GB free, `docker compose up --build` failed with an I/O error and Docker Desktop stopped.
- The login page is statically prerendered, so `SHOW_DEMO_ACCOUNTS=1` in docker-compose has no effect in the built image (pre-existing).
- A session cookie for a deactivated or deleted user loops /console <-> /login (pre-existing; P2-2 in SECURITY_REVIEW).
- Default `AUTH_SECRET` in docker-compose is public; set `AUTH_SECRET` and `SETTINGS_KEY` for real use.
- The seed adds staff demo users only on an empty database; existing databases need staff created on the Users page.
- The resume worker loads `src/lib/resume.ts` through Node type stripping: needs Node >= 22.18 (`engines` in package.json).
- Phase 2 "people" is Done and committed (9a59b50, pushed on axiom-assess).
