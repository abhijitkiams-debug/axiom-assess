# TESTS: data-cleanup

| Check | Result |
|---|---|
| `tests/unit/retention.test.ts` (period choices, cutoff, exact confirm) | PASS 3/3 (failed before `src/lib/retention.ts` existed) |
| `npm test`, typecheck, lint, build | PASS 254/254; typecheck, lint, build PASS |

Throwaway `copycheck` stack (127.0.0.1:3210, demo seed), test data backdated with SQL; removed afterwards, live stack untouched.

| AC | Check | Result |
|---|---|---|
| AC-1 | 30 days; attempts ended 40 days ago (200 KB photo + 2 flags with snapshots), one 20 days ago, one in progress | 40-day ones: photo and flags gone, `proctorPurgedAt` set; 20-day one kept both; the in-progress one was untouched |
| AC-2 | Attempt page after the purge | Identity, flags and snapshots cards say "Deleted on 5 Dec 2026, 05:06 pm by the proctoring data setting."; status and scores unchanged |
| AC-3 | Off | Nothing is shown due and the daily run returns early (code path); not separately exercised on the stack |
| AC-4 | Delete now | Preview line with counts and MB, browser confirm, then deletion; settings then show "Nothing is due" |
| AC-5 | Delete "Placement Readiness — Advanced Reasoning" | Redirect to the list; 4 → 3 assessments |
| AC-6 | Delete candidate NIT-NIT1001 | User and their attempt gone; candidate NIT-NIT1000 untouched |
| AC-7 | Button before/after typing; candidate with a test in progress; HR | Disabled until the exact text; "A test is in progress. Wait until it ends, then delete."; HR: Settings 404 and no Delete card |
| AC-8 | Audit log | `purge proctoring {days, tests, flags}`, `delete candidate {attempts:1}`, `delete assessment {attempts:0}` |
| Daily run | Restarted the app with an attempt due | One minute later: purged, `lastRun` set, audit row with no actor |

Not checked: HR calling the server action directly (it calls `requireRole("SUPER_ADMIN")`, same as the other Settings actions).
