# TASKS: Run the day

Plan: [PLAN.md](PLAN.md). Results go in TESTS.md.

## Release 16: policies and letters

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Migration `9f_policies`: tables, lock, links, undo; import undo refuses politely | The database itself refuses a changed published version, an edited acceptance, a second one for the same version, and a link to another company; run, undone and run again | [x] |
| 2 | Is it theirs, and by when, pure | FR-A5, AC-A3; joins today; moves in; three months of leave; accept again or not; rehired | [x] |
| 3 | Write, upload, publish, retire; My documents; accepting | FR-A1 to FR-A5, AC-A1, AC-A2, BR-1; wrong password; a newer version; a locked, broken or too large PDF; HR for one place can't publish | [x] |
| 4 | Who has accepted, late, joined since; managers; paper copies; download | FR-A6, D3, D4, BR-5; every number equals its list | [x] |
| 5 | Letter purposes, numbers, the footer; asking and answering | FR-A7, FR-A9, FR-A10, AC-A4, BR-1, BR-3; confirmation, leaving and offer letters unchanged | [x] |
| 6 | Several letters at once | FR-A8, AC-A5; pressed twice makes none twice | [x] |
| 7 | Two-company test; roles; `/my` timed; speed with 1,000 people and 50 policies; browser check; security and code review; rehearse on a live copy; documents; then release 16 (with your OK) | AC-1 to AC-4, BR-2, BR-6; every AC-A in TESTS.md | [x] Live 2026-12-29 |

## Release 17: assets

| # | Task | How it's verified | Done |
|---|---|---|---|
| 8 | Migration `9g_assets`; desks, members, kinds; `deskFor` | FR-B1, FR-B2, AC-B4; a member who left, or has no sign-in, no longer counts; run, undone and run again | [x] |
| 9 | An item's line, pure, then saved | FR-B3, FR-B6, AC-B1, AC-B2; two at once; a day in the past; the database refuses an edited entry | [x] |
| 10 | Giving, confirming, "I don't have it", damaged, lost, found; what you hold; My desk | FR-B5 to FR-B7, FR-B10, BR-1; three working days unanswered; each action by direct request | [x] |
| 11 | Items from a file | FR-B4; the same tag twice; an unknown holder; undo refuses once an item moved | [x] |
| 12 | Exits: live lines, letters that wait; joining and exit tasks for a desk | FR-B8, FR-B9, AC-B3, D7; given after the exit began; exit cancelled; returned after the last day; the reason never shown | [x] |
| 13 | Two-company test; roles; 3,000 items; browser check; reviews; rehearse; documents; then release 17 (with your OK) | AC-1 to AC-4, BR-2, BR-5, BR-6; every AC-B in TESTS.md | [ ] Built and rehearsed 2026-12-29; waits for the owner to release |

## Release 18: helpdesk

| # | Task | How it's verified | Done |
|---|---|---|---|
| 14 | Migration `9h_helpdesk`; kinds of question | FR-C1, D9; the database refuses an edited entry; run, undone and run again | [ ] |
| 15 | The clock, pure | FR-C6, AC-C2; weekend, holiday, one added later, waiting twice, opened again | [ ] |
| 16 | Asking, who gets it, who reads it; files; policies that match | FR-C2, FR-C3, FR-C7, D8, AC-C1, AC-C3; asker on the desk; asker is the lead; answerer away or gone; Ask pressed twice | [ ] |
| 17 | Replies, desk notes, handing on, closing, opening again; counts | FR-C4 to FR-C6, AC-C4; two answers at once; private to another desk; seven days | [ ] |
| 18 | The lead's figures; clearing old ones; the harassment contact on Help | FR-C8, FR-C9, D9 | [ ] |
| 19 | Two-company test; roles; the marker word looked for everywhere; 20,000 questions; browser check; reviews; rehearse; documents; then release 18 (with your OK) | AC-1 to AC-4, BR-2, BR-6; every AC-C in TESTS.md | [ ] |

## Release 19: reports

| # | Task | How it's verified | Done |
|---|---|---|---|
| 20 | `moves` takes every filter and split; the Exits page on it | FR-D1 to FR-D4, BR-4, AC-D1, AC-D3; the Exits page's own tests unchanged; a move last month; departments inside a department | [ ] |
| 21 | Probation, leave owed, absence, policies not accepted | FR-D1, AC-D1; the kind of leave never shown | [ ] |
| 22 | Migration `9i_reports`; first page, saved and shared reports, downloads | FR-D3, FR-D5, FR-D6, AC-D2; two readers of one report; run, undone and run again | [ ] |
| 23 | Two-company test; roles; three years of history; browser check; reviews; rehearse; documents; then release 19 (with your OK) | AC-1 to AC-4, BR-2, BR-6; every AC-D in TESTS.md | [ ] |
