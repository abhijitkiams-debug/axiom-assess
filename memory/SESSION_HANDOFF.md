# Session handoff

Where the last session stopped. Overwritten at the end of every session.
Last updated: 2026-12-04

## Was working on
- Group results (group targeting and group results): built, reviewed, fix wave applied, closed out (SPEC Status: Done, REVIEW.md written). Everything is staged and NOT committed.

## State
All changes are `git add`ed on main; nothing committed or pushed. `npm test` 236/236, typecheck, lint and build clean. 14 ACs were walked on a throwaway `grpcheck` stack before the fix wave; a live re-check of the fix wave passed (specs/features/group-results/TESTS.md section 6). Details: specs/features/group-results/REVIEW.md.

## Next step
1. The user reviews and commits the staged group-results change (and pushes).
2. Railway deploy follow-ups:
   - Apply the staged healthcheck change (`/login`, in railway.json) in the Railway dashboard and deploy.
   - Sign in as admin, then delete the ADMIN_EMAIL and ADMIN_PASSWORD variables.
   - Install Railway's GitHub app on the abhijitkiams-debug account so pushes auto-deploy.
   - The Hobby plan blocks SMTP, so email sending will not work there.
3. Next feature: an HR "Notify students" button (students have no email yet). Write its SPEC first.
4. To run the new code locally: `docker compose up -d --build` (keeps the `iq-platform_pgdata` volume). If BuildKit hangs on "resolve image config", build with `DOCKER_BUILDKIT=0 docker build -t iq-platform-app .` then `docker compose up -d --no-build`.

## Watch out for
- Throwaway stacks: this directory is named iq-platform, the same as the live compose project, so always pass `-p <name>` and use `ports: !override` to avoid port 3100.
- Never `down -v` the `iq-platform` project: its `pgdata` holds real data. Verify on a separate `-p` project.
- Keep 10+ GB free on the host: with ~1 GB free, `docker compose up --build` failed with an I/O error and Docker Desktop stopped.
- The login page is statically prerendered, so `SHOW_DEMO_ACCOUNTS=1` in docker-compose has no effect in the built image (pre-existing).
- A session cookie for a deactivated or deleted user loops /console <-> /login (pre-existing; P2-2 in SECURITY_REVIEW).
- Default `AUTH_SECRET` in docker-compose is public; set `AUTH_SECRET` and `SETTINGS_KEY` for real use.
- The seed adds staff demo users only on an empty database; existing databases need staff created on the Users page.
- The resume worker loads `src/lib/resume.ts` through Node type stripping: needs Node >= 22.18 (`engines` in package.json).
- Phase 2 "people" is Done and committed (9a59b50, pushed on axiom-assess).
