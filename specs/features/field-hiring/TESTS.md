# Tests: field hiring

Every person, lender and amount in the tests is made up.

## Release 24: mandates and people (Part A, first half)

`people`, `mandates`, `stage`, `tables`, `lists`, `import`, `home` = `tests/integration/field-people.test.ts`, `mandates.test.ts`, `field-stage.test.ts`, `mandate-tables.test.ts`, `field-lists.test.ts`, `mandate-import.test.ts`, `field-home.test.ts`; `late` = `tests/unit/field-late.test.ts`.

| Criterion | Tested by |
|---|---|
| FR-A1, FR-A2 a mandate, lenders, states | `mandates` the first five; `tables` the first two; `lists` "a city needs its state", "taken off the list" |
| FR-A3, AC-2 from a sheet | `import`, all six; "1,000 rows with 20 bad ones" |
| FR-A4, AC-1 (recruiter, HR, interviewer) who sees what | `people` "only in their own mandate", "reassigned at the same moment"; `stage` "HR sees all"; `mandates` "each sees their own"; `tests/integration/isolation.test.ts`; `tests/unit/menu.test.ts`, `middleware.test.ts` |
| FR-A5, FR-A6 details, and Sourcing | `people` "half-filled it waits", "what it can't be", "HR's own page moves nobody in who lacks a detail"; `lists` "which details are required" |
| FR-A7 the same phone | `people` "the same phone", "asking about phones has a limit" |
| FR-A8 a picture before a result | `people` "a pass needs the picture" |
| FR-A11, AC-5, BR-3 exceptions | `people` "a missing detail excepted for a day", "nobody answers their own"; `tables` "nobody answers their own request" |
| FR-A12, the first lines of it | `home`, all four. The rest is release 25 |
| D8 the last salary | `people` "the last salary": sealed, read only by HR who may see the offers, each time logged |
| BR-4 a person decides, with a reason | `mandates` "cancelled with a reason", "not cancelled while an offer HR wrote is under way"; `people` "turning down needs a reason" |
| AC-4 stages and their days | `late`, all; `stage` "late people"; `mandates` "its clock stands still"; `people` "on hold nobody is added" |
| Who can sign the offer | `people` "a password a recruiter was shown opens no offer, and no later job"; `tests/unit/sign-in-writes.test.ts` |
| A mandate is no public job | `mandates` "the public pages, referral links and other jobs never show a mandate" |
| AC-10 companies, phone, keyboard | `isolation.test.ts`, `companies.test.ts`, `lock.test.ts`; browser, below |
| Going back | `tables` "going back"; `companies.test.ts` "undo restores release 1 exactly" |

AC-3, AC-8, FR-A9, FR-A10, FR-A13 and the rest of FR-A12: release 25, below; AC-6, AC-7 and AC-9 with later parts.

| Check | Result |
|---|---|
| Speed: 500 mandates with 50,000 people | The list with its stages 0.2 s, everyone who is late 0.4 s for HR and 0.08 s for a recruiter, one mandate 2 ms. The limit is 2 s |
| Speed: a sheet of 1,000 rows (AC-2) | Looked at in 12 ms, saved in 0.75 s; 2.3 s among all other tests. It took 6 s, and 32 s among the others, until the rows were saved together: the limit is 30 s |
| Browser, 1360 and 375 px | As recruiter, HR and Company Admin: the list, a new mandate, a sheet from start to finish, setup, a person half filled, refused, corrected and moved into round 1, turned down, exceptions asked and answered, hold and open again, the salary shown and hidden again after a save, the job's own page, dashboard, settings. Nothing scrolls sideways, no error in the console |
| Type check, lint, build, schema against migrations | Clean |
| All tests, on the final code | 1,423 of 1,423 pass |
| Rehearsal on a copy of live (backup of 2026-12-31 12:33, no way to the internet) | Four new tables, all locked; 53,338 rows, none changed. Old and new pages answer, for HR and a recruiter; the recruiter is turned away elsewhere. The undo works while unused and is refused once there is a mandate. The way back works: script, release 22 on the new database, script again; no mandate on the public jobs page, the recruiter switched off, the mandate on hold. Release 24 starts again after it |

Not tested: a real phone, a screen reader.

Live, release 24, 2026-12-31: backup of 95 tables first. The migration ran, the four new tables are locked and empty; 53,339 rows, none changed. The sign-in page answered 200 in all 166 tries during the deploy; every mandates page asks for a sign-in. The build sat about 13 minutes on Railway before it moved by itself. Not tried signed in on live.

## Release 25: offers and the end (Part A, second half)

`pay`, `visits`, `offrole`, `figures`, `tables25` = `tests/integration/field-pay.test.ts`, `visits.test.ts`, `off-role.test.ts`, `field-figures.test.ts`, `field-offer-tables.test.ts`; `terms` = `tests/unit/offer-terms.test.ts`.

| Criterion | Tested by |
|---|---|
| FR-A9, D7 the salary offered, in two parts | `pay` "whole rupees and a sensible percentage", "whoever records the salary prepared the offer"; `tables25` "what was approved stays" |
| D8 who reads it, each time logged | `pay` "only whoever may see the offer reads it"; "30 days after an offer ended its salary is cleared" |
| FR-A10 the letter, from a template or uploaded | `pay` "the letter is made from the salary", "HR can't type the amounts", "an uploaded letter stays as it is"; `terms` "what still stops an offer from being submitted" |
| AC-8 TDS and the agency's fee stay apart | `pay` "never the two that stay apart", "give nothing away that stays apart", "opened in one file only" |
| D10 off-role people | `offrole`, all; `tables25` "everyone of before reads as employed by us" |
| Who fills a place, BR-1 | `visits` "joining fills nothing, a first visit does", "one person never fills two places", "with every place filled" |
| FR-A13 backed out and replace | `visits` "backed out", "the reason and Replace", "Replace: once each", "a yes that was followed by a new version" |
| AC-3 the sheet worked out by hand; day 29, 30, 31 | `visits` "a sheet worked out by hand", "day 29 is on the list and day 30 isn't" |
| FR-A12 the figures | `figures`, all: each number against its list, for HR and each recruiter |
| AC-1 who sees and does what | `visits` "nobody records, takes back or replaces for someone they referred", "a recruiter sees their own"; `figures` "nobody else"; `tests/integration/isolation.test.ts` |
| AC-4 the days, with the new last stage | `tests/integration/field-stage.test.ts`, `field-people.test.ts` |
| AC-10 companies, phone, keyboard | `isolation.test.ts`, `companies.test.ts`, `lock.test.ts`; browser, below |

Tests of before that had to change, each by design: a mandate offer now needs a salary before it is submitted (`field-people` setup); "accepted" is no longer the last stage and the new one has days (`field-stage`, `field-lists`, `mandates`, `isolation`); in a mandate a first visit fills the place, not the acceptance.

| Check | Result |
|---|---|
| Speed: 500 mandates, 50,000 people, 5,000 offers | Figures 0.19 s for HR and 0.15 s for a recruiter, the dashboard's stages 0.18 s, the list of mandates 0.04 to 0.19 s, 500 people who backed out 0.12 s, everyone who is late 0.29 s. The limit is 2 s |
| Each rule broken on purpose | 43 rules, all caught. Three were missed at first and got a test |
| Browser, 1360 and 375 px | As HR, recruiter and an off-role person: every figure against its list (24), backed out and Replace, a first visit too early and then by keyboard, a filled mandate closed, a draft offer with its salary, the letter from a template, agency payroll, a new offer in and outside a mandate, the employee's page, templates, dashboard, documents. No card or page wider than the screen, no error in the console |
| Type check, lint, build | Clean |
| All tests, on the final code | 1,467 of 1,467 pass, none skipped |
| Rehearsal on a copy of live (backup of 2026-12-31 15:50, no way to the internet) | Three new tables, all locked; 53,339 rows, none changed. Undone and run again while unused; the undo is refused once used. Old and new pages answer for HR and a recruiter, who is turned away from offers. Release 24 runs on the new database, used. At start-up it gave the three made-up candidates a login ID, as every start does; nothing else changed |

Not tested: a real phone, a screen reader.

Live, release 25, 2026-12-31: backup of 99 tables first. The migration ran, the three new tables are locked and empty; 53,339 rows, none changed. The sign-in page answered 200 in all 45 tries during the deploy; every page tried asks for a sign-in. Not tried signed in on live.

## Release 26: papers and the audit pack (Part B)

`papers`, `dates`, `stage`, `packs`, `tables26` = `tests/integration/papers.test.ts`, `paper-dates.test.ts`, `paper-stage.test.ts`, `packs.test.ts`, `paper-tables.test.ts`; `list` = `tests/unit/field-papers.test.ts`.

| Criterion | Tested by |
|---|---|
| The switch: off to begin with, on only with words and months | `papers` "off to begin with"; `stage` "switched on with people at every stage"; `dates` "switched off, nothing is due"; `packs` "switched off, there is no pack" |
| FR-B1 the yes comes first, and only they give it | `papers` "only they say yes", "the yes can be taken back until an offer is accepted"; `tables26` "no paper without a yes" |
| FR-B2, D6 which paper from whom | `list` "each paper is owed by whom the list says"; `papers` "one mandate asks for a verification, the next doesn't"; `stage` "the code and the database agree on who owes what" |
| FR-B3 accepted, or asked for again | `papers` "accepted, asked again with a reason, replaced", "nobody accepts the papers of someone they referred", "asking again" |
| D8, BR-6 who opens, each time logged | `papers` "who adds, who opens, who sees", "after joining it is theirs", "whoever could give them a new password" |
| D9, AC-7 Aadhaar | `papers` "a covered JPEG and nothing else in it", "no reason or note keeps a whole Aadhaar number", "the made-up Aadhaar number that was tried everywhere"; `list` "a whole Aadhaar number is found"; covers: browser |
| FR-A7 one PAN, one person | `papers` "a PAN belongs to one person", "a PAN somebody else has stays with HR", "a number HR has checked"; `list` "a PAN of a person" |
| BR-7, AC-4 the stage and its days | `stage` "left once the yes and the last required paper are there", "the time doesn't run from before", "late after three working days" |
| AC-5 no offer before the papers | `stage` "no draft from the plan and none from HR", "an exception lets one named paper go" |
| FR-B4 verification due, days 7 and 8 | `dates` "a verification is owed from the day the offer was accepted" |
| FR-B5 expiring, no new cases | `dates` "papers show 30 and 7 days before they expire" |
| BR-5 when papers go | `dates` "whoever withdraws", "not hired", "worked here"; `tables26` "whoever is cleared away takes the papers along" |
| FR-B6, AC-6 the pack | `packs`, all; `tables26` "a pack that was made can't be changed afterwards" |
| AC-1 roles and companies | `papers` "who adds, who opens, who sees"; `packs` "only HR who may see the offers there"; `isolation.test.ts`, `companies.test.ts`, `lock.test.ts` |
| AC-10 phone, keyboard | Browser, below |

| Check | Result |
|---|---|
| Speed: 50,000 people, 400,000 papers | Papers to check 0.03 s, expiring 0.15 s, verification due 0.05 s, a pack's list for 10,000 people 0.6 s, the figures 1.5 s, everyone late 1.8 s. The limit is 2 s. Measuring found one query that took over a minute; rewritten |
| Pack of 500 people, 4,000 files, 1.1 GB | Made in 0.24 s, 8 parts in 16 s, the slowest 2.9 s; the server's memory stays level. Someone else's saving and list: 0.02 s (95 of 100) before and during, worst 0.28 s |
| Each rule broken on purpose | 56 rules, all caught. Ten were missed at first and got a test |
| Browser, 1360 and 375 px, with made-up people | The yes by keyboard; an Aadhaar's covers by mouse, keys and finger, and what was kept is black there; no connection, a slow one; a wrong PAN and somebody else's; HR accepts, asks again, "Not covered", shows the numbers, sees whose PAN it is; an expired verification; the offer that waits; a pack looked at, made and opened; setup as HR and Company Admin; a recruiter; the dashboard; switching off. No error on the server |
| Type check, lint, build | Clean |
| All tests, on the final code | 1,525 of 1,525 pass, none skipped |
| Rehearsal on a copy of live (backup of 2026-12-31 19:27, no way to the internet) | Three new tables, all locked and empty; 53,339 rows, none changed. Undone and run again while unused; the undo is refused once used. Old and new pages answer for Company Admin, a recruiter and the person. Release 25 runs on the new database, used, and changed nothing but the login IDs of three made-up candidates, which every start gives |

Not tested: a real phone, a screen reader, a real Aadhaar card.

Live, release 26, 2027-01-01: backup of 102 tables first. The migration ran, the three new tables are locked and empty; 53,339 rows, none changed. The sign-in page answered 200 in all 48 tries during the deploy; every page tried asks for a sign-in. Papers are switched off. Not tried signed in on live.
