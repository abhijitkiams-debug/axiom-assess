# SPEC: 1,000 candidates taking a test at the same time

Status: Approved (2026-12-08)

## Problem
Load test on live, 2026-12-07: 1,000 candidates started a DSA + LLD test within one minute and answered
18 questions with 3–8 s think time. Only 748 finished. 248 dropped out when an answer save got no reply
within 60 s. Median wait was 5–7 s on every step and the slowest 5% waited 32–37 s. The server logged no
crashes or database errors: requests queued.

Likely cause (not yet profiled): the app runs as one container with one Node process. Node runs page
rendering and API logic on one CPU core, though the container has 8. Prisma's pool defaults to about 17
database connections because `DATABASE_URL` sets no `connection_limit`.

## Goal
A batch of 1,000 candidates can start within a minute and take a test without anyone dropping out, and
every click feels quick.

## Targets
Measured with the same load script, 1,000 users, 60 s ramp, against live or a sized copy:
- 0 candidates fail to finish; under 0.5% of requests fail.
- Save answer and heartbeat: p95 under 1 s, p99 under 3 s.
- Home, start, test room, submit, result: p95 under 3 s.
- No new errors in the server log.

## Scope
In: how the app is run (processes, server copies, database pool), anything that breaks when more than one
process serves traffic, and fixes for the hot paths the profile points to. Re-run the load test as proof.
Out: new features, proctoring media (camera snapshots are off in the load test), the Postgres plan unless
the profile shows the database is the limit.

## Functional requirements
- FR-1 Measure first: rerun at 1,000 users while recording container CPU, memory and database
  connections and slow queries, and say which one is the limit before changing anything.
- FR-2 Use more than one CPU core by running several Node processes inside the one container (one per
  core the container is given, bounded by the database pool budget in FR-3).
- FR-3 Set the database pool size on purpose, so that (processes × pool) stays under the database's
  connection limit.
- FR-4 Make per-process state correct across processes:
  - Rate limits (`src/lib/ratelimit.ts`, in memory): login 20/min per IP, start 10/min per user and the
    others must hold across all processes (shared store in Postgres; no new service).
  - The proctoring event de-bounce (`lastEventAt` in `src/lib/engine/attempt.ts`) must not let the same
    event be recorded once per process.
  - The hourly retention purge (`src/instrumentation.ts`) must run once, not once per process.
  - The DSA sequence create (see `specs/bugs/dsa-variant-seq-race`) must tolerate several processes.
- FR-5 Fix the hot paths the profile finds (for example answer save rewriting the whole answers JSON,
  or the candidate home query), each with its own before/after number.
- FR-6 Keep the load script in `scripts/` (setup, run, cleanup) with a README, so it can be re-run.
  It never uses real candidates' accounts or passwords.

## Business rules
- BR-1 Scoring, papers, timing, proctoring rules and what candidates see do not change.
- BR-2 Any live load test needs the owner's go-ahead each time, and cleans up all its data after.

## Acceptance criteria
- AC-1 The FR-1 report names the limit with numbers.
- AC-2 A 1,000-user run meets every target above.
- AC-3 With two or more processes: the login limit still blocks the 21st try in a minute from one
  IP, a repeated proctoring event within 10 s is recorded once, and the purge runs once per hour (audit log).
- AC-4 All existing tests, type check, lint and build pass; a 50-user run shows no change in scores.

## Decisions (from the owner, 2026-12-08)
- FR-2 approach: several Node processes inside the one container (not Railway replicas). One bill; the
  container stays a single point of failure.
- Targets: as written above.
- Also in scope: check whether login rate limiting can be bypassed through `x-forwarded-for` (it reads
  the first value, which a client may set) and fix it here, since FR-4 rewrites the same code.
