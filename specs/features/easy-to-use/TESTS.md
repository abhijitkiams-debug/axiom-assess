# Tests: Easy to use (release 37, the frame)

Every person, company and job in the tests is made up. `two` is `tests/integration/isolation.test.ts`; the others are in `tests/integration` unless it says unit.

| Criterion | Tested by |
|---|---|
| AC-1 six things in two presses | Browser at 1280 and 375 px. By people who don't know Axiom: AC-9, release 38 |
| AC-2 every page is reached | Unit `pages`: every `page.tsx` is in the table or named as no entry, for every role; `two` opens what each role is offered |
| AC-3 search shows only one's own | `search`, `two`: every role, made roles, two companies |
| AC-4 the Agent in Settings only | Unit `pages`; `two`; browser |
| AC-5 the Inbox holds what the counts held | `inbox`. Browser: the numbers release 36 showed in its menus and the Inbox of 37, on one database, equal for six people |
| AC-6 speed | Below |
| AC-7 1280 and 375 px, keyboard | Browser. Names for a screen reader were read in the page, not heard |
| AC-8 all tests | Below |
| AC-9 three people | Release 38; the owner names them |
| Location asked only on attendance | Unit `middleware`; browser: Attendance loads afresh from every link |

| Check | Result |
|---|---|
| All tests, on the final code | 1,859 of 1,860 passed (2027-01-03), the two-company test included. The one that failed keeps the list of places that decide what an Organisation Admin sees; search was missing from it. It gives names only, no attempts, and is listed now; that file then passed, 3 of 3. The app didn't change after the run |
| Type check, lint, build | Clean |
| Who opens what | The two lists were recorded from the running site again; only what REVIEW.md names is different |
| Browser | Every page of the frame and Settings at 1280 and 375 px: no sideways scroll, no error in a page, nothing to press under 44 px on a phone |
| Rehearsal on a copy of live | Backup of 2027-01-02 22:42, no way to the internet, 53,348 rows. Starting 37 changed no value in 114 tables. 25 pages and search answered. Then release 36 on the same database, its 15 pages, then 37 again. The only rows added: the two starting roles and their line in the log, which Users makes when first opened (release 33) |

## Speed

Search on 1,000 employees, 10,000 candidates, 6,000 applicants and 300 mandates, the middle of the answers: HR 20 to 44 ms (slowest 91), a recruiter 4 to 10 ms, an employee 7 ms. The limit is 500, so no index was added.

Release 36 and this one side by side, 1,000 employees, milliseconds:

| Page | 36 | 37 |
|---|---|---|
| Dashboard | 168 | 154 |
| Employees; one employee | 31; 43 | 32; 43 |
| Openings | 34 | 34 |
| Leave, HR, 100 requests | 95 | 72 |
| An ordinary employee: profile, documents, leave, directory | 44, 34, 24, 28 | 43, 33, 25, 28 |
| A manager of 999 with 100 requests waiting: the same four | 56, 50, 51, 51 | 58, 53, 53, 54 |
| New: Inbox of HR, with everything open; of that manager; Settings | | 29, 62; 51; 31 |

The first measurement had that manager's pages 20 ms slower. The signed-in person was looked up twice, each date made its own formatter, and workplaces were read twice. All three are gone; the formatter also made the Leave page faster than before.

Not tested: a real phone, Safari, Firefox, a screen reader, signed in on live.
