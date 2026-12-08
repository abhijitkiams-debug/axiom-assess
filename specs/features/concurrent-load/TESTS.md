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

## AC-2 on live, run 1 (2026-12-08, commit 4ea16a9, 4 processes)
Owner's go-ahead: "Yes, run it". Generator: temporary Railway service `loadgen-temp` in Southeast Asia
(same region as the app), 1,000 users, 60 s ramp, normal pace. Deleted after the run, with all test data.

| Step | p50 / p95 / p99 ms | Before (1 process, home generator) |
|---|---|---|
| Save answer | 41 / 511 / 1,834 | 6,900 / 33,500 / 60,000 |
| Heartbeat | 50 / 631 / 1,624 | 6,900 / 36,900 / 60,000 |
| Home | 92 / 3,081 / 5,351 | 5,200 / 35,100 / 47,700 |
| Start | 192 / 1,137 / 7,987 | 4,600 / 35,900 / 39,500 |
| Test room | 83 / 768 / 944 | 4,400 / 32,500 / 38,400 |
| Submit / result p95 | 140 / 105 | 20,900 / 23,100 |
999 / 1,000 finished (before 748). Targets: 7 PASS, 2 FAIL — one candidate dropped, and home p95 3.08 s (> 3 s).

Cause of the drop: one start failed with P2028, its transaction ran 7.5 s, past Prisma's 5 s limit. The start
transaction also bumped `timesServed` on its 18 questions; ~330 starts per test share those rows, so a
burst queued on row locks while holding pool connections (likely also the home page's slow tail).
Fix (FR-5): the counter bump runs after the transaction as its own statement. Re-run pending.


## AC-2 on live, run 2 (2026-12-08, commit fb1b353, 4 processes)
Owner's go-ahead: "Yes, deploy and re-run". Same generator and settings as run 1. Deleted after the run, with
all test data (1,000 users, 997 attempts, 1 assessment, 1 college; 3,046 question counters restored).

| Step | p50 / p95 / p99 ms | Run 1 |
|---|---|---|
| Home | 478 / 8,035 / 10,277 | 92 / 3,081 / 5,351 |
| Start | 399 / 3,285 / 7,443 | 192 / 1,137 / 7,987 |
| Test room | 255 / 7,279 / 10,704 | 83 / 768 / 944 |
| Save answer | 63 / 2,370 / 6,806 | 41 / 511 / 1,834 |
| Heartbeat | 120 / 3,332 / 6,927 | 50 / 631 / 1,624 |
| Submit / result p95 | 1,058 / 830 | 140 / 105 |
997 / 1,000 finished, peak in-flight 1,053. Failure rate 0.01%. Worse than run 1.

Cause of the 3 drops: P2028 again, now in `ensureVariant`'s interactive transaction (advisory lock + nextval +
insert), 5.03-5.27 s against the 5 s limit. Prisma's timer includes waiting for a pool connection, so any
interactive transaction can starve in a start burst.

Server time (Railway HTTP log `upstreamRqDuration`, load-test requests only; the 5,000-line cap kept 2 minutes):
05:09 p95 315 ms, 05:10 p95 1,901 ms, max 4,420 ms. The generator saw p95 up to 8 s, so part of the delay sits
outside the app process (Railway edge or the generator itself). Not yet proven; database CPU was not measured.

Next fix (FR-5): assign the variant in one SQL statement, no interactive transaction. Next run: sample
pg_stat_activity and database CPU, and size the generator, to split app, database and edge time.

## AC-2 on live, run 3 (2026-12-08, commit 3766ca2, 4 processes) — PASS
Owner's go-ahead: "Yes, fix and re-run". Fix: `ensureVariant` runs as one batch transaction (advisory lock +
`INSERT … SELECT … WHERE NOT EXISTS`), no interactive transaction and no 5 s timer. Local first: 1,000/1,000,
no errors, variants 334/333/333, one row per user. Same live generator and settings as runs 1-2; all test data
(1,000 users and attempts, 1 assessment, 1 college; 3,048 question counters restored) and the service deleted after.

| Step | p50 / p95 / p99 ms | Run 2 |
|---|---|---|
| Home | 70 / 648 / 1,598 | 478 / 8,035 / 10,277 |
| Start | 168 / 346 / 610 | 399 / 3,285 / 7,443 |
| Test room | 66 / 236 / 408 | 255 / 7,279 / 10,704 |
| Save answer | 40 / 792 / 1,874 | 63 / 2,370 / 6,806 |
| Heartbeat | 44 / 912 / 1,677 | 120 / 3,332 / 6,927 |
| Submit / result p95 | 288 / 152 | 1,058 / 830 |
1,000 / 1,000 finished, 0 failed requests, peak in-flight 568, 175 s. All 9 targets PASS.

Database (pg_stat_activity every 10 s from the app container): at most 3 busy connections, rest idle in the pool;
the database is not the limit. Generator CPU stayed under one core (load average ≤ 0.6), so its numbers are real.
