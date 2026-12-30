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

## Release 17: assets (live 2026-12-29)

`desks`, `assets`, `tables`, `import`, `tasks` = `tests/integration/desks.test.ts`, `assets.test.ts`, `asset-tables.test.ts`, `asset-import.test.ts`, `desk-tasks.test.ts`; `line` = `tests/unit/asset-line.test.ts`.

| Criterion | Tested by |
|---|---|
| FR-B1 desks and members | `desks` "HR for everyone sets up a desk", "only someone who works here", "a member who left", "only HR for everyone sets desks up"; `tables` "a desk has one lead" |
| FR-B2 kinds | `desks` "kinds of item belong to a desk" |
| FR-B3 an item and its state | `line` "the steps an item can take"; `assets` "an item is added"; `tables` "a tag is one item's" |
| FR-B4 from a file, and undo | `import`, all; browser as far as the preview |
| FR-B5 giving and confirming | `assets` "given, confirmed", "I don't have it", "unanswered for three working days" |
| FR-B6 returning | `assets` "given, confirmed"; `line` "the steps an item can take" |
| FR-B7 damaged and lost | `assets` "given, confirmed", "lost by who has it"; browser |
| FR-B8, D7 on an exit | `tasks` "everything a leaver has", "letters wait for a desk", "items come back after they left", "a last day entered late", "a cancelled exit", "an exit task for a desk" |
| FR-B9 on a joining | `tasks` "a joining task for a desk" |
| FR-B10 who holds what, download | `assets` "the download holds", "the download of every employee" |
| AC-B1 one person at most | `assets` "two at once"; `tables` "an item's line" |
| AC-B2 who had it on a past date | `line` "who had it"; `assets` "a day in the past" |
| AC-B3 all of it on the exit | `tasks` "an item given after it began" |
| AC-B4, BR-2 names and assets only | `assets` "a desk sees its own kinds", "whoever is leaving shows with the day"; `isolation.test.ts` "a desk sees its own items" |
| BR-1 not to oneself, nor settling one's own | `assets` "nobody gives an item to themself", "nobody on a desk settles" |
| BR-5 the history stays | `tables` "who has or had an item", "an item's line" |
| BR-6 logged | `assets` "every step is logged"; `desks` "only HR for everyone" |
| AC-1, AC-2 companies and roles | `isolation.test.ts`, over every page, route and action in the build; `tables` "links stay inside" |
| AC-3 phone and keyboard | Browser, below |
| AC-4 nothing else changes | Every existing test; rehearsal on a copy of live |

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All tests, on the final build | 1,072 of 1,072 pass, run in five parts side by side |
| Speed: 1,006 people, 3,000 items | Item pages 0.1 to 0.35 s; the download of all items 0.4 to 1.3 s. *My team* for a manager over 1,000 people 0.9 s on a quiet machine, up to 4.3 s on a busy one; the time goes into release 16's policy check |
| Load: 1,000 people open two pages each within 30 s | No failures; middle 25 ms, 95% within 204 ms, slowest 380 ms. Release 16 on the same machine: 24, 119 and 441 ms |
| The same while the Mac was busy with other work | **Failed**: 653 errors, waiting for a database connection; the middle page took 40 s. At 600 people release 17 took 23 s and gave 29 errors, release 16 took 14 s and none. After that, what someone holds is asked once a page instead of twice. Not repeated on a busy machine |
| Browser, 1360 and 375 px | No sideways scroll. Confirm, report damage, give, take back, the desk's lists, an import to the end and its undo, an exit with items of two desks, what the leaver and the desk see of it, desks and kinds, joining and exit setup |
| Browser, keyboard | The focus shows on every control of the item pages |
| Rehearsal on a copy of live (backup of 2026-12-29 16:27) | 16 → 17 → 16 on the new database → undo → 16 → 17. Same rows in all existing tables at each step (53,305 rows). Five new tables, empty and locked |

Not tested: a screen reader; a real phone; a real asset sheet.

Live, 2026-12-29 (fa657c6, Railway deploy 28922499): GitHub's run passed; the same rows in all existing tables before and after (53,305); five new tables, empty and locked; sign-in answered all 9 checks during the switch; the new pages and the download refuse strangers. Not signed in to on live.

## Release 18: helpdesk (live 2026-12-30)

`clock` = `tests/unit/help-clock.test.ts`; `tables`, `setup`, `questions` = `tests/integration/help-tables.test.ts`, `help-setup.test.ts`, `help-questions.test.ts`.

| Criterion | Tested by |
|---|---|
| FR-C1 kinds of question | `setup` "a kind has a time to answer", "one nobody has used goes"; `tables` "a kind of question belongs to a desk" |
| FR-C2 asking | `questions` "asking: it goes to who is named", "Ask pressed twice", "what can't be asked"; policies: `policies.test.ts`, browser |
| FR-C3 who has it, when, every reply | `questions` "answering: a reply is new to them", "handing on"; browser |
| FR-C4 reply, note, hand on, close | `questions` "answering", "two answers at once", "handing on", "a note stays with the desk" |
| FR-C5 open again | `questions` "closed by the person"; browser |
| FR-C6, FR-C7 late, away or gone | `questions` "late shows to who answers", "the desk may go on without the person's answer" |
| FR-C8 the lead's figures | `questions` "the lead sees how many came" |
| FR-C9 clearing | `questions` "closed questions and their files go", "the hourly clean-up"; `tables` "only a closed question goes" |
| D9 harassment | `setup` "no kind carries the name of harassment", "who to contact"; browser |
| AC-C1 private | `questions` "a private question is for who answers it"; `isolation.test.ts` "a private question is nowhere but with who answers it": every page and download in the build, opened by every role, searched for its words |
| AC-C2 due day | `clock`, all |
| AC-C3 only their desk's | `questions` "an ordinary question is for the desk" |
| AC-C4 notes | `questions` "a note stays with the desk"; the same `isolation.test.ts` search |
| BR-6 logged, no words | `questions` "no log holds a word", "the log shows no name"; `isolation.test.ts` |
| AC-1, AC-2 companies and roles | `isolation.test.ts`, over every page, route and action in the build |
| AC-3 phone and keyboard | Browser, below |
| AC-4 nothing else changes | Every existing test; rehearsal on a copy of live |

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All tests, on the final build | 1,123 of 1,123 pass, run in five parts side by side |
| Speed: 1,006 people, 20,000 questions, 600 of them open | Every help and desk page 40 to 60 ms, 0.3 s for the first request after a start |
| Load: 1,000 people open two pages each within 30 s, twice for each release in turn | No failures. Middle 25 ms for both; 95% within 355 and 334 ms, release 17 within 391 and 301 ms |
| Browser, 1360 and 375 px | Ask with a file and a policy that may answer it, ask privately, note, ask back, answer, hand on, close, open again, figures, the contact, a kind of question. No sideways scroll on any new page. Settings scrolled sideways at 375 px because of its log table; fixed, see specs/bugs/settings-log-scroll |
| Browser, somebody else writes first | What was typed stays, the new line shows, and it can be sent |
| Browser, keyboard | Opening a question again. Everything else was done with the mouse |
| Rehearsal on a copy of live (backup of 2026-12-29 18:25) | 17 → 18 → 17 on the new database → undo → 17 → 18. Same rows in all 84 existing tables at each step (53,305 rows). Four new tables, empty and locked |

Not tested: a screen reader; a real phone; several thousand open questions (TECH_DEBT 19).

Live, 2026-12-30 (bb5daee, Railway deploy 55496840): GitHub's run passed; the same rows in all 84 existing tables before and after (53,306), apart from one person's sign-in during the deploy (a log line and their last sign-in time); four new tables, empty and locked; sign-in answered all 42 checks during the switch; the new pages and downloads refuse strangers. Not signed in to on live.
