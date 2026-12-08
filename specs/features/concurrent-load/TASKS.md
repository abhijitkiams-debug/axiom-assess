# TASKS: concurrent-load

- [x] 1. Local baseline with CPU/DB sampling, limit named (AC-1)
- [x] 2. ~~`clientIp()`~~ Not needed: checked on live 2026-12-08, 21 failed logins each with a different faked `x-forwarded-for` → the 21st got 429. Railway's proxy sets the header itself, so the limit holds.
- [x] 3. Shared rate limiter in Postgres + de-bounce on it (AC-3)
- [x] 4. `scripts/serve.mjs` multi-process, one background worker, pool size (FR-2, FR-3)
- [x] 5. Hot paths: profile found none worth changing (3–26 ms per request); no code change (FR-5)
- [x] 6. `scripts/loadtest/` + README (FR-6)
- [x] 7. Local: all PASS. Live run 3 (commit 3766ca2): all 9 targets PASS. Local 1,000-user run meets targets (AC-2); AC-3 with 4 processes; 50-user score check (AC-4)
- [x] 8. Checks green; docs, TESTS.md, REVIEW.md
