# REVIEW — Production deploy

Self-review 2026-12-04 (small change, executed inline).

| # | Finding | Severity | Decision |
|---|---|---|---|
| R-1 | `ADMIN_PASSWORD` stays in the app container's environment after the first start (`docker inspect`). | Low | Accepted: the password is one-use (forced change at first sign-in), and DEPLOYMENT.md and `.env.production.example` say to remove both lines after the first start. |
| R-2 | `POSTGRES_PASSWORD` only takes effect when the `pgdata` volume is created; changing it later breaks `DATABASE_URL`. | Low | Documented in the override and DEPLOYMENT.md (fresh VM only; rotate with `ALTER USER`). |
| R-3 | The `platform` setting ships `support@example.com` and the Aptitude subject says "Demo subject". | Info | Editable in the console; noted in the go-live checklist. |
| R-4 | Behind Caddy, client-sent `X-Forwarded-For` is replaced (Caddy does not trust it from clients), so the login rate-limit key is the real IP. | Positive | Closes the parked "X-Forwarded-For trusted as sent" issue for production; still open for any other proxy setup. |
| R-5 | `seed.ts --reset` still wipes everything regardless of SEED_DEMO. | Info | Pre-existing, manual-only flag; never run in production. |

No Critical or Important findings. Status: reviewed; DB-level checks pending (TESTS.md).
