# Session handoff

Where the last session stopped. Overwritten at the end of every session.
Last updated: 2026-12-25

## Was working on
- HRMS foundation, Part B, release 7 (everyone). Built, reviewed and rehearsed on this Mac. Not committed, not live.

## State
- Releases 1, 2, 3, 5 and 6 are live (release 6: 4cafba5, Railway deploy dda37b80, 2026-12-25). The notes recording release 6 as live are not committed yet; they go in with release 7.
- Live runs Postgres 18 and its login is a superuser.
- Live backups (real student data) are in `~/axiom-backups`, outside the repo. Delete them once release 3 has run cleanly for a week (owner, 2026-12-25).

## Next step
1. Ask the owner to release 7 (task 47): fresh backup, commit, push, CI, deploy outside test hours, compare `scripts/numbers.sql`.
2. The owner moves their own people in and compares the check sheet (task 42 stays open until then). The four HRMS layouts still need checking against real exports.
3. Delete the live backups in `~/axiom-backups` from 2027-01-01, if release 3 has run cleanly.
4. Release 4 waits for a customer; the owner names the Platform Owner before it.

## Watch out for
- Restoring a backup onto a new Postgres server: create the login `axiom_app` first (DEPLOYMENT section 6).
- Saving a variable in the Railway dashboard deploys whatever is on GitHub `main`. A push alone does not. Keep `main` releasable.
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
