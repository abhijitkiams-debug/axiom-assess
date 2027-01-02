# Tests: Apply, or leave a profile (release 35)

Every person, company and job in the tests is made up. `two` is `tests/integration/isolation.test.ts`; the others are in `tests/integration` unless it says unit.

| Criterion | Tested by |
|---|---|
| AC-1 a fresher and an experienced person apply, HR sees every answer | `form-apply`; browser |
| AC-2 never without a resume | `form-apply`, `apply`, unit `form` |
| AC-3 a profile, then into a job with everything | `form-apply`, `prospects`; browser |
| AC-4 questions of every kind | `form-settings`, `form-apply`, unit `form`; browser |
| AC-5 earlier answers stay | `form-settings`, `form-apply` |
| AC-6 nobody else sees them | `two`, `form-apply`, unit `modules` |
| AC-7 withdrawn at once, gone after 12 months | `form-apply`, `prospects`, `openings-cleanup` |
| AC-8 old links, keyboard, 375 px, all tests | `apply`; browser, below |
| AC-9 finding a job | unit `job-search`, `job-facts`; browser |
| AC-10 the same profile on the check page and HR's page | unit `candidate-profile`; browser |
| AC-11 one look for all four kinds, nothing lost | Browser, against a list made before; `two` |
| Tables, limits, the lock, the undo | `form-tables`, `lock`, `companies` |

| Check | Result |
|---|---|
| All tests, on the final code | 1,809 of 1,809 pass (2027-01-02), the two-company test included |
| Type check, lint, build | Clean |
| Who opens what | The two lists match the code. New: the form settings (Company Admin, HR, and a role with Openings at Manage) and the public profile page |
| Speed: 200 jobs, one with 2,000 applicants | Side by side with the live release on one database: as fast, but for the page of somebody without a job (17 to 35 ms, it now looks for the same person elsewhere). Filters 39 to 50 ms, job search 22 ms, the download of 2,000 people 0.6 s |
| Browser, 1280 and 375 px, and by keyboard | Apply as both kinds; Back; HR changing the form meanwhile; search and share; settings and preview; HR's page for all four kinds. No page scrolls sideways |
| Rehearsal on a copy of live (backup of 2027-01-02 17:36, no way to the internet) | `9s_apply_form` ran in the start, which took 5 s. No value changed in 110 tables. Undo works while unused and is refused once somebody has sent a profile. The live release runs on the new database, 12 pages, and changes nothing; 35 runs again after it, the profile still there |

Not tested: a real phone, Safari, Firefox, a screen reader. After the rehearsal a label in the form ("Where you studied") and the migration's comment were corrected, nothing else.

## Live, 2027-01-02, commit 5abcde0

Backup first (20:06). `9s_apply_form` applied in the start; the sign-in page answered 200 on all 48 tries while it changed over. The same 53,347 rows as before, one new empty table, every company table locked. Only the one opening reads as changed, by its empty list of skills, as in the rehearsal. The job search opens for anyone; the one job is a draft and stays hidden; the profile page is closed until the company has its name. Nobody has looked at it signed in, and nobody has applied there.
