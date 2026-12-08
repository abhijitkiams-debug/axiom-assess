# DESIGN: concurrent-load

Spec: SPEC.md (Approved 2026-12-08). Measurement (FR-1) is in TESTS.md; it drives the hot-path list.

## 1. Several Node processes in one container (FR-2)
- `scripts/serve.mjs` (new, plain Node): with `WEB_CONCURRENCY` > 1, a cluster primary forks that many
  workers, each running Next's own `next start` (via `cluster.setupPrimary({ exec: next bin })`). Workers
  share the one listening port through the primary. A worker that dies is replaced (at most once per
  5 s). SIGTERM/SIGINT go to every worker. With `WEB_CONCURRENCY=1` it just runs `next start`.
- Default `WEB_CONCURRENCY`: `min(os.availableParallelism(), 4)`. Each worker gets `WORKER_INDEX` (1..N).
- `scripts/docker-entrypoint.sh`: `exec node scripts/serve.mjs` instead of `exec npx next start`.
- Local `npm run dev` / `npm start` unchanged.

## 2. Database pool on purpose (FR-3)
- `src/lib/db.ts`: if `DATABASE_URL` has no `connection_limit`, add `connection_limit=${DB_POOL_SIZE ?? 10}`
  (via `datasourceUrl`). 4 workers × 10 = 40, under Postgres' default 100 with room for scripts and the
  seed. Documented in docs/DEPLOYMENT.md.

## 3. Shared state (FR-4)
- Rate limits: new table `RateLimit (key text PK, n int, resetAt timestamptz)` (Prisma model, so `db push`
  manages it; docs/DATA_MODEL.md). `rateLimit()` becomes `async` and does one statement:
  `INSERT … ON CONFLICT (key) DO UPDATE SET n = CASE WHEN resetAt < now() THEN 1 ELSE n + 1 END, resetAt = …
  RETURNING n`. `rateLimitRefund()` is one `UPDATE`. Expired rows are deleted by the hourly tick.
  The decision logic stays pure (`hit(prev, now, limit, windowMs)`) so unit tests need no database.
  All 15 call sites add `await`.
- Proctoring de-bounce: `lastEventAt` map is replaced by `rateLimit(\`evt:${attemptId}:${type}\`, 1, 10_000)`.
- Background work runs in one process only: `src/instrumentation.ts` starts its timers only when
  `WORKER_INDEX` is unset or `1` (the replacement for worker 1 keeps index 1).
- DSA sequence: done by bug dsa-variant-seq-race.

## 4. Client IP (spec decision 3): no change
Checked on live 2026-12-08: 21 failed logins, each sending a different faked `x-forwarded-for`, and the
21st was blocked (429). Railway's proxy writes the header, so reading its first value is safe there.
Off Railway (no proxy) the header is client-controlled; noted in docs/DEPLOYMENT.md.

## 5. Hot paths (FR-5)
Chosen from the profile; each gets a before/after number. Known suspects read in code:
- `/me` runs `sweepExpired()` (global scan + finalize) on every load → move to a 60 s tick in worker 1.
- `ownAttempt` (every answer and heartbeat) loads the whole attempt row, including the ID photo
  (up to ~135 KB) → select only the columns it uses.
- `assessmentsForCandidate` includes whole attempt rows → select the few fields the pages read.

## 6. Load script (FR-6)
`scripts/loadtest/` with `setup.ts` (runs inside the app container: college `LOADTEST`, N candidates with
no usable password, a DSA test with proctoring off, session tokens signed with the app's own code),
`run.mjs` (the virtual users, targets checked at the end) and `cleanup` (deletes everything and restores
question counters). README says how, and that a live run needs the owner's go-ahead each time.

## Security
No auth change. Shared rate limits are stricter than before (they now hold across processes). The IP
helper closes a suspected bypass. Session tokens for load users are signed only inside the container
and only for `LT-` users.

## Risks
- Memory: 4 Next workers use ~4 × 300 MB; check the Railway plan's limit.
- `next start` under `cluster` must be proven in the container (TESTS.md).
