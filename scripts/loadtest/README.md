# Load test

Simulates candidates taking a DSA + LLD test at the same time (specs/features/concurrent-load).

**A run against the live site needs the owner's go-ahead every time.** It adds 1,000 synthetic
candidates to the live database until cleanup runs, and the load is felt by real users while it runs.

## 1. Set up (inside the app container)
Creates college `LOADTEST`, candidates `LT-0…` (no usable password), and a DSA + LLD test with proctoring
off. It prints session tokens signed with the app's own `AUTH_SECRET`, so no password is ever used.

```bash
docker compose exec -T app node_modules/.bin/tsx scripts/loadtest/setup.ts setup 1000 > tokens.json
```
On Railway, run the same command over `railway ssh` and redirect the output to a local file.

## 2. Run (from any machine)
```bash
BASE=http://localhost:3100 node scripts/loadtest/run.mjs tokens.json 1000 summary.json
```
`RAMP_S` (default 60) spreads the starts; `THINK_MIN_MS`/`THINK_MAX_MS` (default 3000–8000) set the
pause between answers. It prints a table, then PASS/FAIL against the spec's targets, and exits 1 on a miss.
It stops itself if over 30% of requests fail. Each token works once: set up again before another run.

For a live run, generate load from a well-connected machine or from inside Railway's region: from a home
connection, ~1,900 open connections queue before reaching Railway and the result measures that instead.

## 3. Clean up (always)
```bash
docker compose exec -T app node_modules/.bin/tsx scripts/loadtest/setup.ts cleanup
```
Deletes the college, candidates, test and attempts, and takes back the "times served / correct" counts the
papers added to the questions. The DSA round-robin counter is not rewound (the spread stays even).
Delete `tokens.json`; the tokens are valid for 10 hours.
