# TASKS: Roles and users

Plan: [PLAN.md](PLAN.md). Results go in TESTS.md.

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Record of today: every page, route and action, as each of the eight roles | The run on release 31, twice, gives the same record (AC-2) | [x] |
| 2 | Migration `9q_roles`, undo, script for going back | Run, undone, run again; a link to another company refused; unknown level refused; a used role can't be removed; release 31 runs on it | [x] |
| 3 | Modules, levels, ticks, pure; `requireAccess`, `apiAccess`, `tick`; the session reads the role | Each level; missing role; unknown module; level taken away between two clicks (AC-4); the record matches | [x] |
| 4 | Every page, route and action names its module, or a reason | The test fails for a place without one (AC-1) | [x] |
| 5 | Reach of organisations, as a list; of openings, with "Given to" | None, one, two, all; retired organisation; candidate in both, one and neither; counts and search (AC-3) | [x] |
| 6 | Reach of mandates and employees' places for company-made roles | Given and not given; chosen place; `/my` opens nothing more; own record never theirs to manage | [x] |
| 7 | Open hiring: Campus drives, Openings, Field hiring, Candidates, Interviews | Three levels each; review focus 1, 2 and 4; who can be picked as interviewer; not approving exceptions | [x] |
| 8 | Open Tests and results, Question bank | Three levels; attempts, proctoring pictures and live monitor within reach; downloads tick | [x] |
| 9 | Open Offers and Joining; salary and papers ticks | Three levels; no amount on any page, download or log without the tick; can't approve (D2); papers and packs refused without the tick | [x] |
| 10 | Open Employees, Time and leave, Letters and policies, Assets and desks, Probation, Exits | Three levels; can't answer leave, corrections or resignations; harassment cases shut (BR-7) | [x] |
| 11 | Menu, dashboard lines and their lists | Number and list agree; no figures (D3) | [x] |
| 12 | See without buttons | On every page of a See role: no form or button that changes something, filters work | [x] |
| 13 | Roles: list, copy, change, remove | In use; same name; two admins at once; needed modules; how many it touches; log | [x] |
| 14 | Users: list, add, edit | Each kind of change in design 8; employee's and candidate's email; own account; last Company Admin; the preview is what the server allows | [x] |
| 15 | Two companies; 1,000 users, 50 roles, 20,000 applicants; browser at 375 px and by keyboard | Nothing of the other company; no page more than 10% slower (AC-5) | [x] |
| 16 | Security and code review, fixes; rehearsal on a live copy; documents; then release 33 (with your OK) | AC-6; row comparison; both ways | [ ] |
