# Tests: "Organisation" instead of "College" (release 32)

| Criterion | Tested by |
|---|---|
| AC-1 the old word is found only where the spec keeps it | `tests/unit/words.test.ts` reads every text in `src`; it failed before the change. `tests/integration/isolation.test.ts` "every role opens what it opened before" reads what every page shows, for every role |
| AC-2 old links for one college still work | `tests/unit/test-link.test.ts`, unchanged; `isolation.test.ts` opens pages with `?college=`; browser: `?tab=colleges` opens the Organisations tab |
| AC-3 everything else as before | All tests, below |

| Check | Result (2027-01-02, final code) |
|---|---|
| All tests | 1,713: 1,711 passed in the full run; 2 in `plans.test.ts` still expected the old sentence, were updated, and that file passes. Code unchanged in between |
| Other tests changed for the new word | `export-columns`, `menu` |
| Type check, lint, build | Clean |
| Browser, 1280 and 375 px, made-up data | Organisations, Drives, a drive and its round, Candidates, Results, Analytics, New assessment: nothing wider than the screen |

Not looked at in a browser: pages with a long list of scored candidates, a student's own result, the certificate page with a certificate. The demo copy has none; the tests read their words.

Live, 2027-01-02: 47359b7, Railway deploy 3ab1fc2e. 45 of 45 sign-in checks answered 200 during the deploy, every table has the rows it had before, no error after the start. The sign-in and certificate pages no longer say the old word; the front page still says "Colleges". Nobody has looked at it signed in on live.
