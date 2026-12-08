# REVIEW: concurrent-load

Self-review, 2026-12-08.

- Correctness: `scripts/serve.mjs` forks N `next start` workers on one port (Node cluster); a dead worker
  is replaced with its own `WORKER_INDEX`, at most every 5 s; SIGTERM reaches every worker. Proven in the
  container (4 workers, each "Ready", requests served across them).
- Shared state: all 15 limiter call sites now `await` the Postgres-backed limiter; the in-memory map and the
  per-process de-bounce map are gone; timers run in worker 1 only. AC-3 checked with 4 workers.
- Security: limits are now stricter (they no longer multiply by process count). The suspected
  `x-forwarded-for` bypass was checked on live and is not real behind Railway's proxy; documented for other
  hosts. Load-test tokens are signed only inside the container, only for `LT-` users without passwords.
- Cost per request: each rate-limited request adds one small upsert. Proctoring events do two (`ev:` and
  the `evt:` de-bounce). Fine at measured load; revisit if event volume grows a lot.
- Failure mode: if Postgres is down, the limiter throws and the request fails, the same as the rest of
  the request would.
- Table growth: one row per key per window; expired rows deleted hourly.
- Hot paths (FR-5): the profile found none worth changing (3–26 ms per request on one fast core); the
  suspects in DESIGN §5 stay as they are. No change made, nothing to measure.
- Memory: the live container allows 8 GB (cgroup `memory.max`, 8 vCPU), ample for 4 workers (~1.2 GB).
- Not verified here: the live re-run (AC-2
  on live) — needs the owner's go-ahead and a generator that isn't behind a home connection.
