# Tests: The employee's page and papers (release 36)

Every person, company and paper in the tests is made up. `two` is `tests/integration/isolation.test.ts`; the others are in `tests/integration` unless it says unit.

| Criterion | Tested by |
|---|---|
| AC-1 everything on one page | `about`, `documents`; browser |
| AC-2 the person sees and changes what section 6 says | `two`, `staff-papers`, `about` |
| AC-3 send, asked again, accepted | `staff-papers`; browser at 375 px (not a real phone) |
| AC-4 no whole Aadhaar number anywhere | `staff-papers`, `about` (typed numbers). What a picture shows is HR's check |
| AC-5 who can't open a paper or a PAN | `two`, `staff-papers` |
| AC-6 not asked twice | `staff-papers` |
| AC-7 every action of the old page | Browser: release 35 and this one side by side on one database, 4 people (one has left), HR and Company Admin, today and "as of": 16 comparisons, nothing missing but the back link, renamed "All employees" |
| AC-8 deleted after the months | `staff-papers`, `about` |
| AC-9 1280 and 375 px, keyboard, all tests | Browser; below |
| What is missing and runs out | `glance`, unit `employee-look` |
| Tables, the lock, the undo | `profile-tables`, `lock`, `companies` |

| Check | Result |
|---|---|
| All tests, on the final code | 1,838 of 1,838 pass (2027-01-02), the two-company test included |
| Type check, lint, build | Clean |
| Who opens what | The two lists match the code |
| Speed, 1,000 employees with all their papers, release 35 and this one | Employee 32 to 40 ms and 26 to 36 ms; own page 31 to 48 ms; own documents 29 to 36 ms; dashboard and list as before; the list of papers 41 to 45 ms |
| Many at once | 24 people save their About together: all saved |
| Browser | 12 pages at 1280 and 375 px: none scrolls sideways. About saved twice, two people at once, papers sent, accepted, asked again, taken off, taken back; by keyboard |
| Rehearsal on a copy of live (backup of 2027-01-02 20:06, no way to the internet) | `9t_employee_profile` ran in the start, which took 3 s. No value changed in 111 tables, three new empty ones. Undo works while unused and is refused once used. Release 35 runs on the new database and changes nothing; 36 runs again after it, the About still there |

Two tests in `companies` failed in the first full run: its list of later tables and undos didn't have the new ones. After the rehearsal only the shared form's keyboard handling changed (REVIEW, correctness 10).

Not tested: a real phone, Safari, Firefox, a screen reader, a real PAN or Aadhaar card.

## Live, 2027-01-02, commit d74b5c2

Backup first (22:42). `9t_employee_profile` applied in the start; the sign-in page answered 200 on all 48 tries while it changed over. The same 53,348 rows as before, three new empty tables, every company table locked. Papers and further details are switched off. Nobody has looked at it signed in.
