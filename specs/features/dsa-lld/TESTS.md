# TESTS: dsa-lld

Run 2026-12-07. Unit tests: `npm test` (272 pass, 0 fail). Checks: typecheck, lint, build PASS.
Stack: throwaway `copycheck` compose project on port 3210, real HTTP calls and Playwright (Chrome).

| AC | How | Result |
|---|---|---|
| AC-1 | `tests/unit/dsa-bank.test.ts` (54, 6 per pool, valid answers); seed log "54 new questions"; Question Bank badges and `/console/questions/dsa` | PASS |
| AC-2 | 10 sequential logins → `1,2,3,1,2,3,1,2,3,1`; then 10 candidates × 3 simultaneous logins (30 requests) → 20 rows for 20 users, sequence at 20, split 7/7/6 | PASS (after fix below) |
| AC-3 | HR adds WCAS candidate with Test 3 → `3 HR`; adds NIT1000 (already Test 1) with Test 2 → keeps 1, message says so; unknown login refused | PASS |
| AC-4 | Three candidates on Tests 1, 2, 3: 18 items, all from their own variant, sections in order, `Attempt.variant` matches; per-section 4 → 12 items; refresh resumes the same attempt | PASS |
| AC-5 | Answer with another variant's question id → 400 "Question not in this paper"; unknown option → 400; start/answer bodies have no variant field (zod) | PASS |
| AC-6 | All right → 35/45/20/100; 3/6 MED + 1/6 HARD → 17.5 + 7.5 = 25; named Test 3 → 35 + 0 + 6.67 = 41.67; 12-question paper all right → 100; caps and 22.5 case in `tests/unit/dsa.test.ts`; double and triple submit → one result | PASS |
| AC-7 | Results tab: Variant, three section columns, Total; CSV has section columns, Overall = total, Variant last; DSA view lists candidates per variant with status and scores; candidate result shows 25 / 100 and sections in order; certificate shows Total then sections | PASS |
| AC-8 | Aptitude "Quick Cognitive Screener" starts, 20 items with no DSA sections, scores IQ, `variant` null; existing unit tests unchanged and green | PASS |
| AC-9 | One Test 2 LLD question inactive → publish refused: "Not enough active DSA + LLD questions: Test 2 Low-Level Design has 5." Reactivated → publishes | PASS |

Other: unassigned candidate refused at start and gets no variant at login; editing a started DSA test saves with type and per-section locked.

Found and fixed during verification: concurrent logins each took a sequence number before losing the insert race, so the spread skewed (6/6/8). `ensureVariant` now takes a per-candidate advisory lock in a transaction, so a race takes one number.
