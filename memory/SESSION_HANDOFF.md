# Session handoff

Where the last session stopped. Overwritten at the end of every session.
Last updated: 2026-12-25

## Was working on
- HRMS foundation, Part A. Release 1 (69c6115) and release 2 (4bbafec, Railway deploy b8c023ec) are live.

## State
- Release 3 (the lock) is built, reviewed, tested and rehearsed. Nothing of it is committed, pushed or live.
- Live runs Postgres 18 and its login is a superuser.
- Live backups (real student data) are in `~/axiom-backups`, outside the repo. Delete them once release 3 has run cleanly for a week (owner, 2026-12-25).

## Next step
1. Release 3: with the owner's OK, commit, push, take a fresh backup, rehearse on it, check live for stray tables or views in `public` (they stop the start), then deploy outside test hours.
2. Employees (Part B) is approved: DESIGN-PART-B.md, PLAN-PART-B.md, tasks 27 to 47. Start it once release 3 is live. Release 4 waits for a customer.
3. Before release 3 goes live the owner adds `APP_DB_PASSWORD` on Railway; before release 4 they name the Platform Owner.

## Watch out for
- A local database older than release 1 (such as the `iq-platform_pgdata` volume) may be refused as "does not match". Start commit b537987 on it once, then the current version.
- Throwaway stacks: this directory is named iq-platform, the same as the live compose project, so always pass `-p <name>` and use `ports: !override` to avoid port 3100.
- Never `down -v` the `iq-platform` project: its `pgdata` holds real data. Verify on a separate `-p` project.
- Keep 10+ GB free on the host: with ~1 GB free, `docker compose up --build` failed with an I/O error and Docker Desktop stopped.
- The login page is statically prerendered, so `SHOW_DEMO_ACCOUNTS=1` in docker-compose has no effect in the built image (pre-existing).
- A session cookie for a deactivated or deleted user loops /console <-> /login (pre-existing; P2-2 in SECURITY_REVIEW).
- Default `AUTH_SECRET` in docker-compose is public; set `AUTH_SECRET` and `SETTINGS_KEY` for real use.
- The seed adds staff demo users only on an empty database; existing databases need staff created on the Users page.
- The resume worker loads `src/lib/resume.ts` through Node type stripping: needs Node >= 22.18 (`engines` in package.json).
- Phase 2 "people" is Done and committed (9a59b50, pushed on axiom-assess).
