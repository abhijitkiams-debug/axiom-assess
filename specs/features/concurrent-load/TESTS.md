# TESTS: concurrent-load

## FR-1 / AC-1: where the limit is (2026-12-08)

Same load in every run: 1,000 candidates, 60 s ramp, home → start → test room → 18 answers (3–8 s think
time) with 20 s heartbeats → submit → result. Generator: `load.mjs` on the owner's Mac (home connection, India).

### Live, one Node process (2026-12-07, before any change)
| Step | Client p50 / p95 | Server p50 / p95 / max (Railway `upstreamRqDuration`) |
|---|---|---|
| Save answer | 6.9 s / 33.5 s (248 × 60 s timeouts) | 0.30 s / 3.98 s / 10.6 s |
| Heartbeat | 6.9 s / 36.9 s | 0.35 s / 3.57 s / 10.4 s |
| Home `/me` | 5.2 s / 35.1 s | 1.16 s / 8.97 s / 10.8 s |
| Start | 4.6 s / 35.9 s | 0.99 s / 9.29 s / 10.8 s |
| Test room | 4.4 s / 32.5 s | 1.29 s / 10.2 s / 10.9 s |
748 / 1,000 finished. No server errors except one start 500 (bug dsa-variant-seq-race).

### Local copy, one Node process (Docker on an M-series Mac, 10 cores)
| Step | p50 / p95 / p99 |
|---|---|
| Save answer | 3 ms / 9 ms / 21 ms |
| Heartbeat | 4 / 9 / 18 ms |
| Home, start, test room, result | 13–14 / 20–28 / 28–55 ms |
1,000 / 1,000 finished, 0 errors, peak 25 requests in flight. App CPU 45–100% of one core; Postgres 1
active connection, 11–12 idle.

### Findings
1. The app's code is not slow: on a fast core one process serves this load in milliseconds.
2. On live the one Node process queues: server time p50 0.3 s, p95 4 s, max ~11 s, while a database round
   trip from the app is 3.7 ms (same region, `max_connections` 100). That is Node waiting for its single
   core, not the database: the limit is CPU in one process → FR-2 (several processes) is the right fix.
3. Most of the client's wait was outside the app: client p50 6.9 s vs server p50 0.3 s for the same requests,
   because ~1,900 concurrent connections from one home connection queue before reaching Railway's edge.
   The live re-run (AC-2) must run the generator from a well-connected machine or inside Railway's region,
   or the result measures the generator's network.
4. Client IP: 21 failed logins on live, each with a different faked `x-forwarded-for` → the 21st got 429.
   The suspected bypass is not real on Railway.

## AC-3: shared state with 4 processes (local copy, 2026-12-08)
- Login limit: 22 failed logins from one IP across 4 workers → 20 × 401, then 429, 429. PASS
- De-bounce: 6 identical `NO_FACE` events posted at once → 1 recorded, 5 ignored; 1 row in `ProctorEvent`. PASS
- Background work: retention purge marker set once (`lastRun` 19:06:18), 1 purge audit row. PASS

## FR-2 effect: one vs four processes, 5× the request rate (think 0.5–1.5 s, 30 s ramp)
| Step | 1 process p50 / p95 / p99 | 4 processes p50 / p95 / p99 |
|---|---|---|
| Save answer | 8 / 61 / 168 ms | 5 / 15 / 38 ms |
| Home | 26 / 253 / 420 ms | 17 / 53 / 261 ms |
| Start | 25 / 201 / 299 ms | 18 / 72 / 130 ms |
| Test room | 26 / 266 / 329 ms | 17 / 39 / 104 ms |
0 failures in both. On these fast cores one process copes; four cut the tail about 4×.

## AC-2 (local) and AC-4: 1,000 users, normal pace, 4 processes, `scripts/loadtest/run.mjs`
All targets PASS: 0 dropped, 0.00% failed; answer p95 13 ms / p99 85 ms; heartbeat 15 / 96 ms; pages p95
18–107 ms. All 1,000 attempts SUBMITTED with a score. `npm test` 286 pass, 0 fail; tsc, lint, build clean.

## AC-2 on live: not run yet
Needs the owner's go-ahead (BR-2) and a generator that isn't behind a home connection (finding 3).

