# TESTS: Openings

## Release 10: openings (live 2026-12-28)

| Criterion | Tested by |
|---|---|
| AC-A1 nothing retyped | Browser: from the public form to the employee record. HR typed only dates, the employee number and work email; `applicants.test.ts` "offer is filled in from the job" |
| AC-A2 draft, paused, closed take nothing | `openings.test.ts` "draft, open, paused, closed"; `apply.test.ts` "a job that isn't open", "closing while an application is on its way" |
| AC-A3 known and unknown email alike | `apply.test.ts` "a known email and an unknown one" |
| AC-A4 no account until moved, then exactly one | `apply.test.ts` "applying saves"; `applicants.test.ts` "moving in makes exactly one account" |
| AC-A5 no test before being moved in | `applicants.test.ts` "moving in makes exactly one account" |
| AC-A6 `_` and `%` match only themselves | `applicants.test.ts` "who has that email" |
| AC-A7 status page: job, date, stage | `apply.test.ts` "the status page says", "each stage"; browser: an offer waiting for approval reads "In progress" |
| AC-A8 resume unreadable, opens logged | `apply.test.ts` "applying saves"; `applicants.test.ts` "a resume opens for HR and is logged first" |
| AC-A9 bad files refused | `apply.test.ts` "files are known by what they hold", "too much, or without a size" |
| AC-A10 deletion | `openings-cleanup.test.ts`: each reason to keep an account alone |
| AC-A11 roles | `isolation.test.ts`, `college-view.test.ts`; browser: an interviewer and a College Admin don't get the job's page |
| AC-A12 nothing else changes | Every existing test; rehearsal on live data |
| AC-A13 interviews without Google | `interviews.test.ts`; browser: booked by hand, resume opened, scorecard sent, shown on the employee record |
| AC-1 two companies | `isolation.test.ts`, over every page, route and action in the build |
| AC-2 phone and keyboard | Browser at 375 px: no sideways scroll on any page of a job, public or HR's; applying by keyboard alone |

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All tests | 705 of 705 pass |
| Speed with 2,000 applicants in one job | Every page 0.02 to 1.7 s (limit 2 s). The spreadsheet of all 2,000 takes 1.6 to 2.1 s |
| Load: 1,000 taking a test while 280 people apply, 1 MB each | All finished, all 280 saved, no failed request. p95: saving an answer 7 ms, applying 205 ms |

An earlier load run on the same day missed the speed targets on release 9 and release 10 alike, while this Mac was busy with builds. No request failed in it.

**Rehearsal** with the real images, on the live backup of 2026-12-28 09:34, with no internet access: 41 tables, 53,301 rows. Every table's checksum was identical after each step, and the sign-in page answered 200:
1. Release 9, then release 10: three empty tables added, each locked per company, started in 8 s.
2. Release 9 again on the new database.
3. Undo, then release 9.
4. Release 10 again.

## Not covered
- Nothing has been opened on live.
- A finger on a real phone; Safari and Firefox.
- HR's own pages by keyboard alone, end to end. Only booking an interview was opened that way.
- Resumes made by Word or a scanner.
- Whether Railway limits uploads or keeps status addresses in its logs.
- A lawyer's read of the consent wording.

### Release to live (2026-12-28)
- Commit 58b6ac0, Railway deploy 04e88a6b. The wrong-person fix went first: 1198c7a, deploy 63a2a308.
- With the fix included: 710/710 tests on this Mac, types, lint and build clean; CI passed on both commits.
- Backup taken before the change: `axiom-live-20261228-1721.dump`.
- `/login` answered 200 on all 39 requests during the switch. Migration `9_openings` applied. All 53,301 rows unchanged; three new empty tables, each with its company lock on.
- Signed out: HR pages go to login, exports and resumes 401, unknown company or job 404.
- Not checked on live: the signed-in pages.
- gstack's test lane guesses the `bun` runner and fails on uploads, server-only imports and its 5-second limit. `npm test` (Node) is the authority.
