# TASKS: Offer and join

Plan: [PLAN.md](PLAN.md). Results go in TESTS.md.

## Release 8: offers

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Terms, states and dates; matching the typed name | Expiry at midnight in the company's time zone; every state change not in the design is refused | [x] |
| 2 | Migration `7_offers`: four tables, lock, links, one live offer per person, frozen versions; undo | A second live offer and an edit to an approved version are refused by the database itself; run, undone and run again | [x] |
| 3 | Files: check, seal, open | AC-A8; damaged, locked, scripted and misnamed files are refused; a sealed file moved to another row won't open | [x] |
| 3a | Letter templates: blanks, filling, the PDF; the signature page | AC-A10, AC-A11; an unfilled blank and a letter the fonts can't print are refused by name | [x] |
| 4 | Access: one rule for a page and a list | AC-A7, BR-10; the two agree for every viewer and offer in the fixture | [x] |
| 5 | Make, submit, approve, send back, revise, extend, withdraw | AC-A3; BR-1, BR-2, BR-4, BR-6, BR-9; a second editor is told | [x] |
| 6 | Accept, decline, record paper | AC-A4 to AC-A6; pressed twice counts once; a password HR gave can't accept | [x] |
| 7 | Close the back doors: resets, uploads, email changes, switch off, delete, round decisions | BR-5; a test lists every place that writes a password | [x] |
| 8 | People hired outside a drive: a candidate with no college | Every page that lists candidates opens with one | [x] |
| 9 | Upload and download routes, logged first; check `SETTINGS_KEY` is set on live | BR-7, AC-B8: one entry each time; no entry, no file | [x] |
| 10 | Pages: Offers, new offer, one offer, My offer, home card, drive counts, copy message | AC-A1, AC-A2, AC-A9, AC-2; the message holds no salary | [x] |
| 11 | Clean-up job; two-company test; load test; browser check; reviews; rehearse; then release 8 (with your OK) | AC-1; every AC-A in TESTS.md; no open serious findings | [x] |

## Release 9: joining

| # | Task | How it's verified | Done |
|---|---|---|---|
| 12 | Migration `8_joining`; Before you join: details and documents, saved as they go | Half-finished work is there next time; the 16th file is refused | [x] |
| 13 | Templates for documents and tasks | A change affects new joiners only; another company's people can't be named | [x] |
| 14 | HR checks documents; background check; hold | AC-B6 | [x] |
| 15 | Tasks: owners, due dates, My tasks | AC-B4; moving the date moves every task | [x] |
| 16 | Joined, rehire, did not join | AC-B1, AC-B2, AC-B3, AC-B5, BR-3 | [x] |
| 17 | Appointment letter, acknowledgement; files on the record and My record | FR-B12, FR-B13; managers see none | [x] |
| 18 | Joining page; clean-up of details and documents | AC-B7, BR-8; late people are listed, never assumed joined | [x] |
| 19 | Browser check, reviews, rehearse, documents, then release 9 (with your OK) | Every AC-B in TESTS.md | [ ] |
