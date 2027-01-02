# Tests: Candidates with experience (release 34)

Every person, organisation and job in the tests is made up. `two` is `tests/integration/isolation.test.ts`; the others are in `tests/integration` unless it says unit.

| Criterion | Tested by |
|---|---|
| AC-1 added with and without a job, found on Candidates | `prospects`, `candidate-list`; browser |
| AC-2 one student is a file with one row | `two` "one student from the form" |
| AC-3 from no job into a job and round 1 | `prospects`; browser |
| AC-4 500 from a file, twice | `candidate-import` |
| AC-5 nobody else sees them | `two`, `candidate-list`, unit `candidate-filter` |
| AC-6 gone after 12 months, with the resume | `prospects`; the hourly job: `openings-cleanup` |
| AC-7 keyboard, 375 px, all tests | Browser, below |
| The five facts, odd values | unit `candidate-facts` |
| Tables, limits, the lock, the undo | `prospect-tables`, `lock`, `companies` |

| Check | Result |
|---|---|
| All tests, on the final code | 1,760 of 1,760 pass (2027-01-02), the two-company test included |
| Type check, lint, build | Clean |
| Who opens what | The two lists match the code. They changed for the new pages and actions, the one they replace (`addApplicant`), and the template file, which now asks Openings for the experienced one |
| Speed: 20,000 students, 5,000 others | The list 0.02 to 0.06 s, search included. Pages that were there before: as fast as on the live release, side by side on one database. A file of 500: checked in 0.05 s, saved in 0.1 s |
| Browser, 1280 and 375 px, and by keyboard | Add, find, correct, into a job, upload, check, save; the errors; a role with Candidates only. No page scrolls sideways |
| Rehearsal on a copy of live (backup of 2027-01-02 15:30, no way to the internet) | `9r_prospects` ran in the start, which took 5 s. No difference in 106 tables. Undo works while unused and is refused once there is somebody. The live release runs on the new database, 14 pages, and changes nothing; 34 runs again after it |

Not tested: a real phone, Safari, Firefox, a screen reader. Nobody has used it signed in on live. The rehearsal was on the code before the review's fixes, which don't touch the migration.

## Live, 2027-01-02, commit b909646

Backup first (17:46). `9r_prospects` applied in the start; the sign-in page answered 200 on all 48 tries while it changed over. The same 53,345 rows as before, two new empty tables, every company table locked. Pages that need a sign-in send you to it. Nobody has looked at it signed in.
