# TESTS: Time and exit

## Release 15: rosters (live 2026-12-29)

`rosters`, `tables` = `tests/integration/rosters.test.ts`, `roster-tables.test.ts`; `overtime` = `tests/unit/attendance-overtime.test.ts`.

| Criterion | Tested by |
|---|---|
| FR-C7 fill, change, publish | `rosters` "a manager fills a week", "days are changed", "publishing makes it theirs", "a later change shows at once" |
| FR-C7 leave is counted again | `rosters` "publishing makes it theirs", "taking work off a published day" |
| FR-C7 swaps | `rosters` "two people swap a day", "a swap ends when", "someone on leave", "looked at again when it is approved", "two answers at once" |
| FR-C10 overtime | `rosters` "hours past the shift", "half a day's leave", "hours that grow", "an answer someone else gave", "a day back or overtime, not both"; `overtime` |
| FR-C10 warnings | `rosters` "HR is warned at 48 hours", "over the end of a quarter", "a day without an Out"; `overtime` |
| FR-C12, FR-C13 | `rosters` "the sheet holds approved overtime" |
| AC-C2 a shift over midnight | `rosters` "a rostered night over midnight"; `overtime` "a holiday stays one" |
| BR-1 never one's own | `rosters` "two people swap", "hours past the shift"; `isolation.test.ts` |
| BR-12 log | `rosters` "a later change shows at once", "each swap a roster change ends" |
| AC-1, AC-2 two companies, roles | `isolation.test.ts`, over every page and action in the build; `tables` |
| AC-3 phone and keyboard | Browser, below |
| AC-4 nothing else changes | Every existing test; rehearsal on a copy of live |

AC-C6, one full month beside the old sheet, is task 31: the owner and Axiom's builder do it together after the release.

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All tests, in one go, on the final build | 971 of 971 pass |
| Speed: 1,006 people, 1.5 million marks, 12 weeks of rosters | Every page under 1 s, roster pages under 0.35 s; payroll download 1.6 s |
| Load: 1,000 people opening attendance, marking, then opening their roster within 45 s, while 300 test-takers answer at the pace of 1,000 | Everyone marked once; mark p95 469 ms, slowest 815 ms; test answers p95 70 ms; no failures |
| Browser, 11 screens at 1360 and 375 px | No sideways scroll, no errors; fill, change, publish, ask, agree, approve, and the day has changed |
| Browser, after the review fixes | A day changed by someone else shows theirs and says so, and the rest saves; a link asks before unsaved changes are lost; a day with leave asks before the leave goes back |
| Browser, keyboard alone | Fill a week and choose a shift. The other buttons were pressed with the mouse |
| Rehearsal on a copy of live (backup of 2026-12-29 13:06) | 14 → 15 → 14 on the new database → undo → 14 → 15. Same rows in all 71 existing tables at each step (53,303 rows). Three new tables, empty and locked. One change came after it: how cells line up in the roster |

Not tested: a screen reader; a real phone; the limit on asking for swaps (read only).

Live, 2026-12-29 (1d49bed, Railway deploy ed0e7ca6): GitHub's run passed; same rows in all 71 existing tables before and after; three new tables, empty and locked; sign-in answered all 42 checks during the switch; roster pages, the Hours tab and the download refuse strangers. Not signed in to on live.

## Release 14: attendance (live 2026-12-29)

`day`, `queue`, `form` = `tests/unit/attendance-*.test.ts`; `att` = `tests/integration/attendance.test.ts`; `files`, `tables`, `views` = `tests/integration/attendance-*.test.ts`.

| Criterion | Tested by |
|---|---|
| AC-C1 a mark sent twice counts once | `att` "a mark sent twice"; `tables` "the same mark is kept once"; `queue` |
| AC-C2 leave and holidays come first | `day` "leave and holidays come first" |
| AC-C3 a closed month never changes | `att` "a closed month never changes"; `tables` "a closed sheet takes no change by any route" |
| AC-C4 totals are their days | `att` "its totals are its days"; `day` "every day adds up to one" |
| AC-C5 place refused | `att` "flagged, never refused"; browser |
| FR-C1, FR-C6 | `att` "HR sets up shifts", "what a started rule says stays", "a change to a group or the order"; `day` night shifts |
| FR-C2, FR-C3 | `att` "the page shows today", "a mark that waited keeps both times"; `queue`; browser |
| FR-C4 | `att` "place is kept only for a group that needs it", "gone after 90 days"; `isolation.test.ts`: location stays off everywhere else |
| FR-C5 | `files` |
| FR-C8 | `day` |
| FR-C9, FR-C11 | `att` "someone asks to correct a day", "a day worked on a holiday" |
| FR-C12, FR-C13 | `att` "a month closes in order", "of two people closing", "a day no sheet will ever compare again", "night shifts over a month end" |
| BR-1, BR-2 | `att` "never their own"; `isolation.test.ts`: HR for some places can't change rules, shifts, sites, files or a group attendance goes by |
| AC-1, AC-2 two companies, roles | `isolation.test.ts`, over every page, route and action in the build; `views` "who sees whom" |
| AC-3 phone and keyboard | Browser, below |
| AC-4 nothing else changes | Every existing test; rehearsal on a copy of live |

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All tests, in one go, on the final build | 937 of 937 pass |
| Speed: 1,006 people, three years, 1.52 million marks | Every page under 1 s; payroll download 1.3 s; closing a month for 1,006 people 4.5 s |
| Load: 1,000 people opening the page, marking and reopening within 45 s, while 300 test-takers answer at the pace of 1,000 | Everyone marked once; mark p95 285 ms, slowest 515 ms; test answers p95 76 ms; no failures. Run before the review fixes, which added one indexed count to a mark |
| Browser, 16 screens at 1360 and 375 px | No sideways scroll, no field without a label, one main heading each; marking In by keyboard alone |
| Browser, no signal (desktop Chromium) | The page opens, the mark waits and goes by itself with its location when signal returns; signed out, it goes after signing in |
| Browser, a shared phone | The first person's mark stays unsent and unseen while another is signed in; after the sign-in page nobody can mark offline |
| Browser, location refused or ignored | The mark counts; the person and HR read "Place not sent" |
| Rehearsal on a copy of live (backup of 2026-12-29 11:05) | 13 → 14 → 13 on the new database → undo → 13 → 14. Same rows in all 63 existing tables at each step (53,302 rows). Eight new tables, empty and locked |

Not tested: **a real phone in flight mode**; **a real file from an attendance device** (made-up files in four layouts); a screen reader.

Live, 2026-12-29 (e88c6dc, Railway deploy 20795f78): GitHub's run passed; same rows in all 63 existing tables before and after; eight new tables, empty and locked; sign-in answered all 39 checks during the switch; attendance pages, the download and the mark route refuse strangers; location allowed on the attendance page and the page without signal, not on the sign-in page. Not signed in to on live.

## Release 13: probation and exit (live 2026-12-29)

Files in `tests/integration` unless said: `dates` = `tests/unit/exit-dates.test.ts`, `exits` = `exits.test.ts`, `probation`, `access`, `letters`, `leave`, `numbers`, `tables` = `exit-*.test.ts`.

| Criterion | Tested by |
|---|---|
| AC-B1 a date never decides | `probation` "a date that passes decides nothing" |
| AC-B2 nothing typed twice | `letters` "fills in from the record"; browser journey |
| AC-B3 a leaver can't sign in | `access` "linked, closed at once", for each role; `isolation.test.ts`; browser: a running session ends at the next click |
| AC-B4 the date wages are due | `dates` "the second working day"; `exits` "past a weekend and a holiday" |
| AC-B5 a resignation is out of sight | `exits` "nobody else does, by page, list or count"; `leave` "or it would show"; `isolation.test.ts` by page, route and action |
| AC-B6 cancelling puts the record back | `exits` "cancelling puts the record back" |
| FR-B1 to FR-B3 | `probation`; `dates` "the entry that names the most"; `letters` "confirming probation"; `exits` "ending probation opens the exit" |
| FR-B4, FR-B5 | `exits` "resigning needs the password", "changes the kind", "a death" |
| FR-B6, FR-B7 | `dates` "notice counts from"; `exits` "Axiom works out the last day", "the dates can move" |
| FR-B8, FR-B9 | `exits` "the checklist starts", "tasks chosen for a kind" |
| FR-B10 | `access` |
| FR-B11 | `exits` "leave left by type", "leave booked past the last day" |
| FR-B12 | `letters` |
| FR-B13, FR-B14 | `exits` "cancelling"; `leave` "on notice", "HR may answer first" |
| FR-B15 | `numbers` "every number equals the list it opens" |
| BR-1, BR-2, BR-8 | `probation` "nobody confirms themself"; `access` "HR for another place"; `isolation.test.ts` |
| BR-6 | `exits` "someone with people under them" |
| BR-10, BR-11, BR-12 | `exits`, `probation` (history and log in each) |
| Someone rehired | `exits` "someone who comes back starts anew"; `probation` "a probation of their own" |
| AC-1 two companies | `isolation.test.ts`, over every page, route and action in the build; `tables` "links stay inside the company" |
| AC-2 roles | `isolation.test.ts`, `access`, `exits` |
| AC-3 phone and keyboard | Browser, below |
| AC-4 nothing else changes | Every existing test; rehearsal on a copy of live |

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All tests, in one go, on the final build | 875 of 875 pass |
| Speed: 1,006 people, 200 exits, 60 probations | Every page under 0.25 s. My tasks with 1,000 open tasks is 1.5 MB |
| Browser, 21 screens at 1360 and 375 px | No sideways scroll, no field without a label, one main heading each |
| Browser, a whole exit, resigning by keyboard alone | Wrong password refused and the fields kept; the manager gives a view and ticks a task; another last day refused without a reason; letter made, released early with a reason, downloaded; sign-in closed and the next click lands on login |
| Browser, after the review fixes | A rehired person's old exit offers no way to change dates, cancel or close a sign-in; an unlinked account shows HR "ask a Company Admin" and a Company Admin the button; a form opened from further down gets the focus, with its title in view, at 1360 and 375 px |
| Rehearsal on a copy of live (backup of 2026-12-28 22:17) | 12 → 13 → 12 on the new database → undo → 12 → 13. Same rows in all 59 existing tables at each step (53,302 rows). Four new tables, empty and locked. One change came after it: how a form scrolls into view |

Not tested: a screen reader; two in HR changing one last day in two browsers (read only); a real phone.

Live, 2026-12-29 (d21cfc7, Railway deploy 80a498c7): GitHub's run passed; same rows in all 59 existing tables before and after; four new tables, empty and locked; sign-in answered all 39 checks during the switch and 20 after; exit pages and downloads refuse strangers. Not signed in to on live.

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
