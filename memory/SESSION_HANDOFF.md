# Session handoff

Where the last session stopped. Overwritten at the end of every session.
Last updated: 2026-12-04

## Was working on
Phase 2 "people": closure.

## State
specs/features/people is Done: Tasks 1-10, the final whole-branch review and its fix wave (server-action argument checks, role constants, comment label scoping, membership cleanup on role change), and the user's decision to hide candidate email from Interviewers/Viewers. `npm test` 186 pass, typecheck, lint, build pass. AC-005 signed off by the user on unit tests (no AI key). Everything is staged in the git index on branch claude/adoring-pasteur-icm58z; nothing committed.

## Next step
Commit when the user asks. Then the known limits in specs/features/people/REVIEW.md, or phase 3.

## Watch out for
- Never `down -v` the `iq-platform` project: its `pgdata` holds real phase 1 data. Verify on a separate `-p` project.
- The login page is statically prerendered, so `SHOW_DEMO_ACCOUNTS=1` in docker-compose has no effect in the built image (pre-existing).
- A session cookie for a deactivated or deleted user loops /console <-> /login (pre-existing; P2-2 in SECURITY_REVIEW).
- The seed adds staff demo users only on an empty database; existing databases need staff created on the Users page.
- Default `AUTH_SECRET` in docker-compose is public; set `AUTH_SECRET` and `SETTINGS_KEY` for real use.
- The resume worker loads `src/lib/resume.ts` through Node type stripping: needs Node >= 22.18 (`engines` in package.json).
