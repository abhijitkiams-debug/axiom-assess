# TASKS: Time and exit

Plan: [PLAN.md](PLAN.md). Results go in TESTS.md.

## Release 12: leave

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Migration `9b_leave`: tables, lock, links, undo; import undo refuses politely | The database itself refuses two leaves on one half day, the same grant twice, an edited entry and a link to another company; run, undone and run again | [x] |
| 2 | The calendar and the cost of a request, pure | AC-A1: fixed week, Saturday crew and a rotating cycle, with holidays, half days and a pattern that changes midway | [x] |
| 3 | Balances, pure: grants, shares, lapsing, a later date | AC-A2, FR-A6; joins on the 17th; leaves in June; the forecast equals what the job later writes | [x] |
| 4 | First that fits, for any date; the existing group rule reused | AC-A3; a move on 1 April; a group in use can't be deleted; group previews unchanged | [x] |
| 5 | Setup pages: patterns, holidays, types, policies, the starting policy, warnings below the legal minimum | FR-A1 to FR-A5, BR-2; HR for one place can't change them | [x] |
| 6 | Entries: hourly grants, corrections, given days, optional holidays | FR-A2, FR-A12, BR-4, BR-5 (midnight in India on a server elsewhere); run twice, and after three days off, gives the same | [x] |
| 7 | Ask, answer, cancel; My leave; Approvals; private types; documents | FR-A7 to FR-A12, AC-A4, AC-A6, BR-1, BR-3, BR-9; two answers at once; every action by direct request | [x] |
| 8 | Recount after a holiday, pattern or place changes | FR-A17; past leave stays; a recount that needs more days takes none | [x] |
| 9 | Team calendar; HR's lists and downloads; year end | FR-A13, FR-A14, FR-A16, AC-A5; the calendar never says which kind; every number equals its list | [x] |
| 10 | Opening balances from a file; the owner's own policy entered as settings | FR-A15, AC-A7, AC-A8; undo refuses once days are used | [x] |
| 11 | Two-company test; roles; speed with 1,000 people and three years; browser check; security and code review; rehearse on a live copy; documents; then release 12 (with your OK) | AC-1 to AC-4, BR-12 (every action that decides leaves one log entry; the same check in tasks 19, 27 and 30); every AC-A in TESTS.md; no open serious findings | [x] Live 2026-12-28 |

## Release 13: probation and exit

| # | Task | How it's verified | Done |
|---|---|---|---|
| 12 | Migration `9c_exit`; saving leaving inside another save | One open exit a person, by the database; every existing leaving, import and joining test passes unchanged | [x] |
| 13 | Probation: lengths, starting, the manager's view, HR's decision | FR-B1 to FR-B3, AC-B1; nobody already here is suddenly overdue | [x] |
| 14 | Resign, withdraw, open an exit, notice, confirm, cancel | FR-B4 to FR-B7, FR-B13, FR-B14, AC-B5, AC-B6, BR-6, BR-8, BR-10, BR-11; wrong password; the last Company Admin | [x] |
| 15 | Checklist, My tasks, leave left, the date wages are due | FR-B8, FR-B9, FR-B11, AC-B4, BR-7; a last day before a holiday weekend | [x] |
| 16 | Closing access | FR-B10, AC-B3, for employee, HR, admin, interviewer and candidate accounts, linked and not; a running session ends at the next click | [x] |
| 17 | Letters: purposes, blanks, review, release, download logged | FR-B3, FR-B12, AC-B2; offer templates and letters unchanged | [x] |
| 18 | Joiners, leavers and the share leaving | FR-B15; every number equals its list | [x] |
| 19 | Two-company test; roles; browser check; reviews; rehearse; documents; then release 13 (with your OK) | AC-1 to AC-4; every AC-B in TESTS.md | [x] |

## Release 14: attendance

| # | Task | How it's verified | Done |
|---|---|---|---|
| 20 | Migration `9d_attendance`; rules, shifts and sites pages | The database refuses the same mark twice and any change to a closed sheet; run, undone and run again | [x] |
| 21 | The mark route and the Attendance page | FR-C1, FR-C2, AC-C1; a mark sent twice counts once; someone whose group doesn't mark is refused | [x] |
| 22 | Offline marks; place | FR-C3, FR-C4, AC-C5; a real phone in flight mode; a shared phone; permission refused; location stays off on every other page; gone after 90 days | [ ] All but the real phone |
| 23 | A day's state, pure | FR-C6, FR-C8, AC-C2; night shifts across a month end; In without Out; half-day leave | [x] |
| 24 | Device files | FR-C5; the same file twice; unknown numbers; no In or Out column | [ ] All but a file from the real device |
| 25 | Corrections, a day in lieu | FR-C9, FR-C11, BR-1; first marks kept | [x] |
| 26 | Month end: odd days, closing, the sheet, later corrections | FR-C12, FR-C13, AC-C3, AC-C4; a backdated leave, holiday and joining date each show up next month | [x] |
| 27 | Load test with 1,000 marks in ten minutes and tests running; two-company test; roles; reviews; rehearse; documents; then release 14 (with your OK) | AC-1 to AC-4, section 14 | [x] |

## Release 15: rosters

| # | Task | How it's verified | Done |
|---|---|---|---|
| 28 | Migration `9e_rosters`; fill, change and publish a week | FR-C7; leave is recounted; unpublished weeks are seen only by whoever makes them | [x] 2026-12-29 |
| 29 | Swaps; overtime and its warnings | FR-C7, FR-C10, BR-1; 48 hours, 144 a quarter, no day off in a week | [x] 2026-12-29 |
| 30 | Browser check, reviews, rehearse, documents, then release 15 (with your OK) | AC-1 to AC-4; every AC-C in TESTS.md except AC-C6 | [ ] Built, reviewed and rehearsed 2026-12-29; waits for the owner's OK to release |
| 31 | One full month beside the old sheet | AC-C6: every difference explained, by you and me together | [ ] |
