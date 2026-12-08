# PLAN: concurrent-load

Spec: SPEC.md (Approved). Design: DESIGN.md. Done inline, one task at a time, each checked before the next.
1. Baseline: 1,000 users on a local copy with CPU and DB sampling (FR-1). Record in TESTS.md.
2. Client IP: check on live which header Railway sets; write `clientIp()` with tests; use it in login,
   pilot form, attempt start.
3. Shared rate limiter: `RateLimit` model, async `rateLimit()` / `rateLimitRefund()`, pure `hit()` tested,
   all call sites awaited; proctoring de-bounce uses it.
4. Multi-process: `scripts/serve.mjs`, entrypoint, `WORKER_INDEX` gate in instrumentation, pool size in db.ts.
5. Hot paths from the profile (sweep off the home page, slimmer attempt reads), each measured.
6. Load script into `scripts/loadtest/` with README.
7. Local 1,000-user run against the targets; AC-3 checks with 4 processes; 50-user score check (AC-4).
8. tsc, lint, tests, build; docs (DATA_MODEL, DEPLOYMENT, PROJECT_MAP, CHANGELOG), TESTS.md, REVIEW.md.
A live re-run needs the owner's go-ahead (BR-2).
