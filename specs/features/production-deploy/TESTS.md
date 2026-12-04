# TESTS — Production deploy

Run 2026-12-04 on the working tree.

| AC | Test | Result |
|---|---|---|
| AC-001 | `seed-mode.test.ts` "creates the bootstrap admin on an empty database"; DB run 2026-12-04 on throwaway project `iqprodcheck` (real prod override, image built from dc1ca7f, `ADMIN_EMAIL=Owner@Example.com`) | PASS. Log: "Created Super Admin owner@example.com; they must change the password at first sign-in." DB: 1 user (SUPER_ADMIN, "Platform Administrator", mustChangePassword=true), 0 colleges, 0 assessments, 0 attempts, 3,020 questions, 1 subject, 2 settings |
| AC-002 | `seed-mode.test.ts` "skips once any user exists"; DB: app restarted twice | PASS. Second start logged "0 new questions" and created no user; third start left users, counts and the admin's password hash byte-identical (`cmp`) |
| AC-003 | `seed-mode.test.ts` "skips once any user exists, even with new or invalid admin vars" | PASS |
| AC-004 | Browser (Playwright) on 127.0.0.1:3197 against `iqprodcheck` | PASS. Login page shows no demo accounts; sign-in as `OWNER@example.com` with the temporary password lands on `/account/password` ("Set your password"); `/console` redirects back there; session cookie `iqp_session` is Secure and HttpOnly |
| AC-005 | `seed-mode.test.ts` "demo mode unless SEED_DEMO is exactly 0"; full suite unchanged | PASS |
| AC-006 | `seed-mode.test.ts` "rejects a short password", "rejects an invalid email"; seed's `main().catch` exits 1 | PASS |
| AC-007 | `docker compose --env-file /dev/null -f docker-compose.yml -f docker-compose.prod.yml config` with each of AUTH_SECRET, SETTINGS_KEY, POSTGRES_PASSWORD, DOMAIN empty → exit 1 naming the variable; all set → exit 0, published ports only 80 and 443 (caddy) | PASS |
| AC-008 | Same merged config: app has `SEED_DEMO: "0"`, `COOKIE_SECURE: "true"`, `SHOW_DEMO_ACCOUNTS: "0"`; no mailpit service | PASS (login page is prerendered at build without SHOW_DEMO_ACCOUNTS, so no list) |
| AC-009 | `seed-mode.test.ts` error message does not contain the password; seed logs only the email | PASS |

Suite: `npm test` 211/211 pass; `npm run typecheck` clean (includes prisma/seed.ts); `npm run lint` clean; `npm run build` passes.

Docker checks run 2026-12-04: image built with the classic builder (`DOCKER_BUILDKIT=0`) because BuildKit timed out on the Docker credential helper while fetching the `# syntax` frontend; Caddy was not started (no public DNS locally), so HTTPS issuance is checked on the server at go-live. `iqprodcheck` was removed afterwards (`down -v`, project only).
