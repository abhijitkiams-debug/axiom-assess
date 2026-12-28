# TESTS: Time and exit

## Release 12: leave (live 2026-12-28)

Files in `tests/integration` unless said: `balance` = `tests/unit/leave-balance.test.ts`, `calendar` = `tests/unit/leave-calendar.test.ts`, `tables`, `setup`, `entries`, `requests`, `lists` = `leave-*.test.ts`.

| Criterion | Tested by |
|---|---|
| AC-A1 the right number of days | `calendar` "the same request, Thursday to Monday", "half days", "a pattern that changes midway"; `setup` "the first pattern that fits" |
| AC-A2 a balance is the sum of what it shows | `entries` "every balance equals", "the job run hourly"; `balance` "the forecast for any date"; `lists` "an opening balance is the file's number" (the download adds up too) |
| AC-A3 two entities, two policies | `setup` "two entities, two policies"; `balance` "moving on 1 April" |
| AC-A4 no own approval, no colleague's kind | `requests` "who may answer", "the team calendar says Away", "of private leave a manager"; `isolation.test.ts` by direct request |
| AC-A5 year end twice | `entries` "year end" |
| AC-A6 pressed twice, or at once | `requests` "asked twice with one form", "two requests at the same moment"; `tables` "half a day is on one leave only" |
| AC-A7 imported balances | `lists` "opening balances", "an opening balance is the file's number" |
| AC-A8 the owner's policy as settings | `setup` "the starting policy", "rules are settings". The owner's own policy hasn't been given yet |
| FR-A1, FR-A2 | `calendar`; `setup` "holidays are those of where they work"; `entries` "optional holidays", "an optional holiday inside leave" |
| FR-A3, FR-A4, FR-A5 | `setup` |
| FR-A6 joining and leaving | `balance` "joining on 17 March", "leaving on 10 June", "someone leaving can't take", "a policy that ended, or a move" |
| FR-A7 to FR-A12 | `lists` "someone sees each balance"; `requests` |
| FR-A13 team calendar | `requests` "the team calendar"; browser |
| FR-A14 year end | `entries` "year end", "nobody confirms their own year"; `balance` "year end", "days given back after a year was confirmed" |
| FR-A15, FR-A16 | `lists` |
| FR-A17 recount | `requests` "a new holiday gives the day back", "moving to a place" |
| BR-1, BR-2 | `requests` "who may answer"; `entries`; `isolation.test.ts`: HR for some places can't change setup, opening balances, a group leave goes by, or a department's place |
| BR-3, BR-4, BR-5 | `requests` "asked twice", "not enough", "asked on is the company's own day"; `entries` "the day is the company's" |
| BR-9 documents | `lists` "a document is for the person and HR"; `isolation.test.ts` |
| BR-12 log | `requests` "every decision is in the log" |
| AC-1 two companies | `isolation.test.ts`, over every page, route and action in the build |
| AC-2 roles | `isolation.test.ts`, `requests`, `lists` |
| AC-3 phone and keyboard | Browser, below |
| AC-4 nothing else changes | Every existing test; rehearsal on a copy of live |

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All tests, in one go, on the final build | 809 of 809 pass |
| Speed: 1,006 people, three years, 104,000 entries | Every page under 1.3 s, most under 0.2 s. Year end is the slowest page (1.2 s). Confirming 880 people for two years takes 17 s. Downloads of everyone take 1.3 to 5.2 s |
| Browser, 14 screens at 1360 and 375 px | No sideways scroll, no field without a label, one main heading each |
| Browser, keyboard alone at 375 px | Ask, turn down with a reason, approve two at once, give a day: all work, with visible focus |
| Browser, after the review fixes | "Confirmed for 1 person." stays after the list changes; the search stays on Year end; carried days read "(to be confirmed)" |
| Rehearsal on a copy of live (backup of 2026-12-28 19:02) | 11 → 12 → 11 on the new database → undo → 11 → 12. Same rows in all 48 existing tables at each step (53,301 rows). Eleven new tables, empty and locked |

Not tested: a file of 5,000 people for opening balances against its time limit; a screen reader; the refresh of the list after a partly refused answer (read only).

Live, 2026-12-28 (b74ee64, Railway deploy 1fb98ecc): GitHub's run passed; same rows in all 48 existing tables before and after; eleven new tables, empty and locked; sign-in answered all 51 checks during the switch and 30 after; leave pages and downloads refuse anyone not signed in. Nobody has used leave on live signed in yet.
