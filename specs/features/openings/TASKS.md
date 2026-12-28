# TASKS: Openings

Plan: [PLAN.md](PLAN.md). Results go in TESTS.md.

## Release 10: openings

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | One rule for who is in round 1, used by all five places. Nothing changes yet | AC-A12: on a copy of live data, every drive gives the same people, ranks and counts before and after | [x] |
| 2 | Migration `9_openings`: three tables, lock, links, company name and address; undo | The database itself refuses a turned-down application without a reason, and an account link to another company; run, undone and run again | [x] |
| 3 | Openings: create, edit, states, last day; company name and address in Settings | FR-A1 to FR-A3, AC-A2; a job opens before it has rounds; a retired location is pointed out; midnight in the company's time zone; no job opens as "Our company" | [x] |
| 4 | Public pages: jobs, one job, closed job | FR-A4; a draft, a paused job and another company's job are not there | [x] |
| 5 | Applying: limits, file checks, consent, form key, encrypted resume, disk guard | FR-A5, FR-A6, BR-2, AC-A3, AC-A4 (no account), AC-A8, AC-A9; pressed twice counts once; the 21st in an hour is refused before its file is read | [x] |
| 6 | Stage, status page, withdraw, new link | FR-A7, AC-A7; an offer waiting for approval reads "In progress" | [x] |
| 7 | Applicants: list, filters, search, export, one applicant, add by hand, possible duplicates, resume download logged first | FR-A8 to FR-A11, BR-9, AC-A8; no log entry, no file; a name starting with `=` is harmless in the export | [x] |
| 8 | Matching accounts, moving in, sign-ins, turning down, undo; round 1 learns about applications | FR-A12, FR-A13, AC-A4 to AC-A6, BR-1, BR-3, BR-4 (one per person), BR-6; a test whose window has ended is pointed out first; pressed twice makes one account; a staff email is refused | [x] |
| 9 | Openings on the drive pages: no college parts, reasons when stopping, College Admins see nothing | FR-A14, D5; a test lists every page and export that shows attempts to a College Admin | [x] |
| 10 | Interviews set without Google | AC-A13, FR-A19, BR-10: the booked interviewer opens that applicant and their resume, and no other; no call leaves the server; Google bookings behave as before | [x] |
| 11 | Offer filled in from the opening; places filled; closing; the opening on the candidate page and employee record | AC-A1 from form to employee record, FR-A15 to FR-A18 | [x] |
| 12 | Clean-up: 12 months, idle jobs, accounts made only for an application | AC-A10, BR-7, BR-8; each reason to keep an account is tested alone; reopening doesn't move the date | [x] |
| 13 | Two-company test; roles; load test with applications arriving; browser check; security and code review; rehearse on a live copy; documents; then release 10 (with your OK) | AC-1, AC-2, AC-A11, section 13; every AC-A in TESTS.md; no open serious findings | [ ] |

## Release 11: referrals and numbers

| # | Task | How it's verified | Done |
|---|---|---|---|
| 14 | Migration `9a_referrals`; the employee's link, the job page that names them, Remove | FR-B2, BR-4; it runs after `9_openings`; the first referral stands; a leaver isn't named | [ ] |
| 15 | Refer someone: open jobs, my referrals, name and stage only | FR-B1, FR-B3, AC-B1 | [ ] |
| 16 | Nobody decides on themselves or someone they referred; HR corrects a referral | FR-B4, BR-5, AC-B2, by page and by direct request, for every action that decides | [ ] |
| 17 | Numbers: steps, source, days to acceptance, reasons | FR-B5, FR-B6, AC-B3, for every number | [ ] |
| 18 | Browser check, reviews, rehearse, documents, then release 11 (with your OK) | Every AC-B in TESTS.md | [ ] |
