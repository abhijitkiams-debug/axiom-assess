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

AC-3, AC-8, FR-A9, FR-A10, FR-A13 and the rest of FR-A12 come with release 25; AC-6, AC-7 and AC-9 with later parts.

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
