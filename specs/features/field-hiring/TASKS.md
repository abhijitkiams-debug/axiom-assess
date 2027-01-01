# TASKS: Field hiring

Status: Approved (owner, 2026-12-31)
Plan: [PLAN.md](PLAN.md). Results go in TESTS.md.

## Release 24: mandates and people

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Migration `9l_mandates`; the script for going back | Run, undone and run again; links to another company refused; openings of today untouched, row by row; script run, then release 22 on it | [x] |
| 2 | The stage, days allowed and late; 500 mandates and 50,000 people | Section 5, D1, AC-4: every stage of this release entered and left; weekend, holiday, holds, midnight; list and funnel under 2 seconds | [x] |
| 3 | The recruiter role and the gate | FR-A4, AC-1: every page, action, export and file of today shut; `/my` open; home, menu; role taken away while signed in | [x] |
| 4 | Lists, required fields, days; switching field hiring on, with its two roles | FR-A2, D2, section 5: 36 states and union territories to begin with; an item in use taken off; days by Company Admin alone; off means today's Axiom | [x] |
| 5 | A mandate: make, change, assign, hold, cancel; the list | FR-A1, FR-A4, D1: own ID with two made at once; hold and lift; reassigned; not on the public page or in referral links; cancelled with people in it | [x] |
| 6 | People: details, last salary, same phone, moving in, the picture | FR-A5 to FR-A8, BR-7, AC-1, AC-4, AC-7: half-filled; the last field; phone of an employee, of another recruiter's person, of a family; email that has an account; two saves at once; salary not readable back; a pass without a picture | [x] |
| 7 | Exceptions | FR-A11, BR-3, AC-5: each rule; one not on the list; own request; the last day and the day after; another person, another rule | [x] |
| 8 | Mandates from a sheet | FR-A3, AC-2: 1,000 rows with 20 bad ones; unknown city added; recruiter unknown or switched off; pressed twice; undone, also with people in some | [x] |
| 9 | Screens; four dashboard lines; a recruiter's first page | FR-A12 in part, FR-A4: loading, empty, error, done; nobody counted twice; a filter keeps in the address | [x] |
| 10 | Role test and two-company test over all of it; browser at 375 px and keyboard; security and code review; rehearse on a live copy; documents; then release 24 (with your OK) | AC-1, AC-10; every criterion of this release in TESTS.md | [x] live 2026-12-31 |

## Release 25: offers and the end

| # | Task | How it's verified | Done |
|---|---|---|---|
| 11 | Migration `9m_field_offers` | Run, undone and run again; everyone of today reads as employed by us; release 24 runs on it | [x] |
| 12 | Salary beside the offer, and the letter | FR-A9, FR-A10, D7, D8, AC-8: made from a template and uploaded; second version; made-up amounts searched for in every letter, page, export and log; who may read; each opening logged | [x] |
| 13 | Off-role people | D10, section 9: leave, attendance, policies, letters, headcount and chart, before and after for the same people; off-role to on-role on one record | [x] |
| 14 | First visit, filled, backed out, replace | FR-A13, BR-1, AC-3: day 29, 30 and 31; before the first visit; never joined; replaced twice; filled mandate opens again; a sheet worked out by hand for a made-up year | [x] |
| 15 | Figures | FR-A12: each number against its list; by recruiter, agency, lender and state; a recruiter sees only their own | [x] |
| 16 | Screens for all of it | Loading, empty, error, done; HR finds the rest of the offer from the mandate | [x] |
| 17 | Role and two-company tests; speed again with a year of data; browser and keyboard; security and code review; rehearse on a live copy; documents; then release 25 (with your OK) | AC-1, AC-3, AC-8, AC-10; every criterion of Part A in TESTS.md | [x] |

## Release 26: papers and the audit pack

Status: Approved (owner, 2026-12-31). Design: [DESIGN-PART-B.md](DESIGN-PART-B.md). Released switched off; switching it on waits for the lawyer.

| # | Task | How it's verified | Done |
|---|---|---|---|
| 18 | Migration `9n_papers`: three tables, one column, the lock | Run, undone and run again; undo refused once used; a paper without a yes and a link to another company refused; release 25 runs on it, used | [x] |
| 19 | The switch, consent words, months, and the list of papers | FR-B2, D6: not on without words and months; verification asked for by one mandate and not the next; each rule for who must send what, by kind of mandate, DRA and verification; off means release 25, compared page by page | [x] |
| 20 | The yes, uploading, opening, accepting, asking again | FR-B1, FR-B3, BR-6, AC-1, AC-7: every role by direct request; upload before the yes; yes taken back; HR can't say yes for them; a recruiter can't open what they added; logged before it is sent; the resume taken over; two uploads at once | [x] |
| 21 | Aadhaar and PAN | D8, D9, FR-A7, AC-7: covers by finger, mouse and keys; a JPEG with a small copy, a comment and text inside; PDF and PNG refused; "Not covered" deletes at once; a made-up number searched for in every table, log and download; the same PAN twice at the same moment; same person in two mandates | [x] |
| 22 | The stage, draft offers, exceptions; the joining list left out | Section 5, AC-4, AC-5, BR-7: entered and left by hand and by the plan; weekend, hold, midnight; a paper asked for again after the offer; switched on with people at every stage, nobody moves back; 50,000 people with 400,000 papers under 2 seconds | [x] |
| 23 | Verification due, expiring, no new cases | FR-B4, FR-B5: day 7 and 8; 31, 30, 8, 7, 1 days, the day itself and after; replaced; more time until one day; people without an offer | [x] |
| 24 | When papers go | BR-5, DESIGN-PART-B section 9: each row of the table; the last day of the months and the day before; hired again; a mandate cancelled; account and offer kept; run twice | [x] |
| 25 | The audit pack | FR-B6, AC-6: measured first, 500 people while others work; what is in it against what was picked, file by file; parts; a file that can't be opened; papers changed since; HR with one place; no log line, no pack; pressed twice | [x] |
| 26 | Screens; role and two-company tests; browser at 375 px and by keyboard, on a slow line; security and code review; rehearse on a live copy; documents; then release 26, switched off (with your OK) | AC-1, AC-6, AC-7, AC-10; every criterion of Part B in TESTS.md | [x] |

## Later releases
Each gets its numbered tasks here before it begins. What must hold for each:

| Release | Covers | Must hold |
|---|---|---|
| 27. Access, training, first visit | FR-C1 to FR-C4, D3 to D5, BR-2, BR-3 | AC-1 for trainer and State Manager; AC-4 for all ten stages; AC-9 by hand |
| 28. Agencies, plans, exits | FR-D1 to FR-D7, D11, D12, BR-4 | AC-1 for agencies; shut out at the next click; 90 days; nothing ends by itself |
| 29. Access by itself | FR-E1 to FR-E5 | Own design first; AC-9 also when a system can't be reached |
| Next phase | 6F, messages | Its own spec |
