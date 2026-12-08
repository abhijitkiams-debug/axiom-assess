# Review

- Scope: every new server path resolves `collegeScope(u)` itself; client ids are only a request, filtered by scope,
  active and role. Verified by tamper test (TESTS AC-3).
- Reuse: reset logic moved into `resettable` + `applyResets`, shared with "Reset passwords and send" (no behaviour
  change there; its tests and checks still pass). Filter moved into `candidateWhere`, shared with the page.
- Limits: 5,000 per export (MAX_SEND), 5 exports per 10 minutes, per-admin in-flight lock.
- Known limit: the in-flight lock is per process (existing shortcut, TECH_DEBT); the rate limit is shared via Postgres.
- Deviation: disabled students are skipped rather than exported (matches the existing download rule).
