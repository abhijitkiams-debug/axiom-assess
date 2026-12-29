# TESTS: Run the day

## Release 16: company policies and letters (live 2026-12-29)

`policies`, `acceptances`, `tables`, `letters` = `tests/integration/policies.test.ts`, `policy-acceptances.test.ts`, `policy-tables.test.ts`, `letter-requests.test.ts`; `due` = `tests/unit/policy-due.test.ts`.

| Criterion | Tested by |
|---|---|
| FR-A1 write, upload, publish | `policies` "a policy is a draft until", "only whoever looks after everyone", "what can't be right", "a PDF is sealed", "a PDF without words" |
| FR-A2 how many it reaches | `policies` "a policy is a draft until" |
| FR-A3 read and search | `policies` "a PDF is sealed", "a long PDF"; browser |
| FR-A4, AC-A1 what was accepted stays as it was | `policies` "a newer version is shown"; `tables` "a published version can't be changed", "an acceptance is of a published version" |
| AC-A2, BR-1 nobody accepts for another | `policies` "accepting takes the person's own password"; `acceptances` "HR records a signed paper copy"; `isolation.test.ts` |
| FR-A5, AC-A3 whose, and by when | `due`, all; `policies` "who comes into the group today", "a wider group", "a department that moves", "leave stops the days", "someone who comes back" |
| FR-A6 who accepted, late, joined since | `acceptances` "accepted, waiting, late", "each viewer sees", "the download holds" |
| BR-5 proof stays | `acceptances` "a yes names the version"; `policies` "retiring ends the asking" |
| FR-A7 asking for a letter | `letters` "someone asks", "HR reads the letter", "turned down", "who a letter is for", "answering one request", "a letter made elsewhere" |
| FR-A8, AC-A5 several at once | `letters` "several at once", "what isn't released yet" |
| FR-A9 My documents | `letters` "HR reads the letter before"; browser |
| FR-A10 numbers | `letters` "numbers run by year"; `tables` "one open request" |
| AC-A4, BR-3 only what is on the record | `letters` "a letter made before the record changed", "a letter that says someone works here", "HR never answers" |
| AC-1, AC-2, BR-2 companies and roles | `isolation.test.ts`, over every page, route and action in the build; `tables` "links stay inside" |
| AC-3 phone and keyboard | Browser, below |
| AC-4 nothing else changes | Every existing test; rehearsal on a copy of live |

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All tests, on the final build | 1,024 of 1,024 pass, run in three parts side by side |
| Speed: 1,006 people, 50 policies in 99 versions, 74,403 acceptances | `/my` 51 ms and `/my/documents` 36 ms (the first request after a start 0.3 s); one policy for HR under 0.5 s; all policies 1.0 to 1.4 s; a manager over 1,000 people 1.2 s; the download of everything 4.7 s |
| Load: 1,000 people read a new policy and accept it with their password within 2 minutes, while 300 test-takers answer at the pace of 1,000 | All 1,000 accepted once; accepting p95 89 ms; test answers p95 46 ms; no failures |
| The same within 45 seconds | **Too much for this Mac**, which also ran the database and the load: 11 of 1,000 got an error and had to press again, nothing was stored wrong; test answers p95 3.7 s, all saved. Each password check costs 54 ms of processor time, as a sign-in does. The limit is about 20 a second |
| Browser, 27 screens at 1360 and 375 px | No sideways scroll, no errors; write, publish, accept, ask, make, release, and the letter arrives as a PDF; 30 letters at once; every acceptance, also of a retired policy |
| Browser, keyboard alone | Accept a policy. The other buttons were pressed with the mouse |
| Rehearsal on a copy of live (backup of 2026-12-29 14:25) | 15 → 16 → 15 on the new database → undo → 15 → 16. Same rows in all 74 existing tables at each step (53,303 rows). Five new tables, empty and locked |

Not tested: a screen reader; a real phone; the limit on uploads (read only); a PDF accepted while a newer one comes out (read only).

Live, 2026-12-29 (b17cb66, Railway deploy 901b690f): GitHub's run passed; same row counts in all 74 existing tables before and after; five new tables, empty and locked; sign-in answered all 36 checks during the switch; the new pages and downloads refuse strangers. Not signed in to on live.
