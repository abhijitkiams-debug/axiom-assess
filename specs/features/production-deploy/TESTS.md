# TESTS — Production deploy

Run 2026-12-04 on the working tree.

| AC | Test | Result |
|---|---|---|
| AC-001 | `seed-mode.test.ts` "creates the bootstrap admin on an empty database" (plan); DB run on a throwaway project | Unit PASS. DB run NOT VERIFIED (Docker Desktop down: host disk full) |
| AC-002 | `seed-mode.test.ts` "skips once any user exists" (second run plans `skip`) | Unit PASS. DB re-run NOT VERIFIED |
| AC-003 | `seed-mode.test.ts` "skips once any user exists, even with new or invalid admin vars" | PASS |
| AC-004 | Existing flow: `mustChangePassword` → login returns `/account/password` (src/app/api/auth/login/route.ts:37) | By code; browser run NOT VERIFIED |
| AC-005 | `seed-mode.test.ts` "demo mode unless SEED_DEMO is exactly 0"; full suite unchanged | PASS |
| AC-006 | `seed-mode.test.ts` "rejects a short password", "rejects an invalid email"; seed's `main().catch` exits 1 | PASS |
| AC-007 | `docker compose --env-file /dev/null -f docker-compose.yml -f docker-compose.prod.yml config` with each of AUTH_SECRET, SETTINGS_KEY, POSTGRES_PASSWORD, DOMAIN empty → exit 1 naming the variable; all set → exit 0, published ports only 80 and 443 (caddy) | PASS |
| AC-008 | Same merged config: app has `SEED_DEMO: "0"`, `COOKIE_SECURE: "true"`, `SHOW_DEMO_ACCOUNTS: "0"`; no mailpit service | PASS (login page is prerendered at build without SHOW_DEMO_ACCOUNTS, so no list) |
| AC-009 | `seed-mode.test.ts` error message does not contain the password; seed logs only the email | PASS |

Suite: `npm test` 211/211 pass; `npm run typecheck` clean (includes prisma/seed.ts); `npm run lint` clean; `npm run build` passes.

Still to run once Docker is back: on `-p iqprodcheck` with SEED_DEMO=0 and admin vars, start twice; expect 1 user, 0 colleges/assessments/attempts, ~3,020 questions, same password hash after the restart; sign in and confirm the redirect to "Set your password". Then `down -v` that project only.
