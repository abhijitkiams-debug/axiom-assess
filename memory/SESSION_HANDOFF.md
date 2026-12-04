# Session handoff

Where the last session stopped. Overwritten at the end of every session.
Last updated: 2026-12-04

## Was working on
- Proctoring gates and production deploy: built, committed as dc1ca7f on `axiom-assess` (pushed). All Docker checks run 2026-12-04.

## State
Repo layout changed 2026-12-04: Axiom is its own private repo abhijitkiams-debug/axiom-assess (branch main), cloned at ~/Development/work/iq-platform; sweettooth is the store app only, with no Axiom branch or history. Proctoring: every AC passes except LOOK_AWAY in the browser (unit-tested only). Production deploy: every AC passes on a throwaway `iqprodcheck` stack (removed). Both SPECs `Status: Done` (user sign-off 2026-12-04). F-1 fixed: FACE_DETECTION_UNAVAILABLE is recorded once per attempt (server-side), verified on a throwaway DB; not yet committed. Throwaway projects and images removed; live stack restarted (76 users) but still runs the old phase-2 image.

## Next step
1. Commit the F-1 fix and doc updates if the user asks.
2. To run the new code locally: `docker compose up -d --build` in the worktree (keeps the `iq-platform_pgdata` volume). If BuildKit times out on "resolve image config for docker/dockerfile:1", the Docker credential helper is hanging: build with `DOCKER_BUILDKIT=0 docker build -t iq-platform-app .` then `docker compose up -d --no-build`.
3. Go-live: follow docs/DEPLOYMENT.md (Oracle VM, DuckDNS, Caddy).

## Watch out for
- Never `down -v` the `iq-platform` project: its `pgdata` holds real data. Verify on a separate `-p` project.
- Keep 10+ GB free on the host: with ~1 GB free, `docker compose up --build` failed with an I/O error and Docker Desktop stopped.
- The login page is statically prerendered, so `SHOW_DEMO_ACCOUNTS=1` in docker-compose has no effect in the built image (pre-existing).
- A session cookie for a deactivated or deleted user loops /console <-> /login (pre-existing; P2-2 in SECURITY_REVIEW).
- Default `AUTH_SECRET` in docker-compose is public; set `AUTH_SECRET` and `SETTINGS_KEY` for real use.
- The seed adds staff demo users only on an empty database; existing databases need staff created on the Users page.
- The resume worker loads `src/lib/resume.ts` through Node type stripping: needs Node >= 22.18 (`engines` in package.json).
- Phase 2 "people" is Done and committed (9a59b50, pushed on axiom-assess).
