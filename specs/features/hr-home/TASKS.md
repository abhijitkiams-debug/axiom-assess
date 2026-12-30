# TASKS: HR home

Plan: [PLAN.md](PLAN.md). Results go in TESTS.md.

## Release 19: menu and dashboard

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | The menu's rules, pure, from today's layout | FR-A1, FR-A4, D1, D2, BR-1, AC-A1: links of all six console roles, HR with and without employee access, recorded before and compared after; seven pages show no sections, eight do; `/console/open…` lights one link | [x] |
| 2 | Menu on a computer and a phone; Probation's own page | FR-A2, FR-A3, D3, AC-A2: by keyboard; Escape; nothing remembered; two presses at 375 px; old probation link | [x] |
| 3 | Late or not, pure; the limits and changing them | FR-B1, FR-B2, AC-B2: weekend, holiday, one added later, midnight in another time zone, limit 0; HR can't change them | [x] |
| 4 | Hiring and joining lines, with their list page | FR-B1, FR-B6, D5, AC-B1: each filter; own offer not counted; campus interview; hold set twice; job past its last day | [x] |
| 5 | People, time and exit lines | FR-B1, FR-B7, AC-B1, AC-B3: HR with all, some and no employees; never themselves; private leave and private question by marker word; desk tasks; sign-in left open | [x] |
| 6 | Figures and funnel, with the lists behind them | FR-B4, FR-B5, AC-B1: 12 months by hand; nothing hired yet; jobs with one and four rounds; same numbers as the Exits and job pages | [x] |
| 7 | The page: late first, sections, filters, empty and failed; test figures move to Analytics; download | FR-B3, FR-B8, D4, D6, section 9: one line made to fail; no employees; no jobs; Overview unchanged for colleges, interviewers and viewers | [x] |
| 8 | Two-company test; roles; 1,000 people, 200 jobs, 20,000 applicants; browser check; reviews; rehearse on a live copy; documents; then release 19 (with your OK) | AC-1 to AC-3, section 13; every AC-A and AC-B in TESTS.md | [x] |

## Release 20: organisation chart

| # | Task | How it's verified | Done |
|---|---|---|---|
| 9 | Migration `9i_org_chart` | The database refuses a head on a location and a link to another company; run, undone and run again | [ ] |
| 10 | The chart, by manager and department, on a date | FR-C1, FR-C3, FR-C4, D7, BR-3, AC-C1, AC-C2: drawn by hand for three dates; move, exit, rehire; before the import; HR for one place | [ ] |
| 11 | Chart pages, finding someone, profiles, departments, directory | FR-C2, FR-C5 to FR-C7, D8, D10, BR-2, AC-C3: exact fields by page and direct request; an employee asking for another date; 300 under one manager; screen reader order | [ ] |
| 12 | Gaps; a new manager for several people; from an exit | FR-C8, FR-C9, BR-4, BR-5, AC-C4: loop on a later date; two at once; no manager before; HR in the list | [ ] |
| 13 | Photos | D9, section 9: a photo with a location; a PDF named .jpg; too large; cut short; removed; owner left | [ ] |
| 14 | Print and download | FR-C10, AC-C3: long chart on paper; logged first; formula in a name | [ ] |
| 15 | Two-company test; roles; 1,000 people; browser check; security and code review; rehearse; documents; then release 20 (with your OK) | AC-1 to AC-3, section 13; every AC-C in TESTS.md | [ ] |
