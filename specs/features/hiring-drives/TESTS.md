# TESTS (Part 1: roles and resumes)

| AC | Test | Result (2026-12-10) |
|---|---|---|
| AC-1.1 | tests/unit/job-roles.test.ts (parseRoleCell, parseResumeUrl, roleNameError) | pass |
| AC-1.1 | tests/unit/student-roles.test.ts (upload roles + link; College Admin ignores) | pass |
| AC-1.2 | tests/unit/groups.test.ts, tests/unit/candidate-filter.test.ts (role filter; scope wins) | pass |
| AC-1.3 | tests/unit/resume.test.ts still green after extracting readResumeUpload | pass |
| AC-1.1 | tests/unit/sheets.test.ts (Role / Resume_Link header aliases; review fix) | pass |
| AC-X | full suite 300/300, tsc, lint, `npm run build` | pass |
| AC-1.1–1.3 | Local browser check (copycheck stack) | pass 2026-12-23, see below |

## Browser check, all parts (2026-12-23, copycheck at localhost:3100; app code same as f621f8b except mail.ts)
Demo data plus roles QA SDE / QA Data Analyst, students QA1-QA5, drives "QA check A" and "QA check B", and one no-camera test cloned in the database for round 2.

| AC | Seen | Result |
|---|---|---|
| AC-1.1 | Sheet with two roles, one, blank and unknown: 3 created, only the unknown-role row rejected. Re-upload with blank roles kept them. College Admin upload: roles and link ignored, with the message | pass |
| AC-1.2 | Candidates and Results filter by role; College and Roles columns; CSV ends in Roles; "Select all matching" took 72 of 72 (reset cancelled at the confirm) | pass |
| AC-1.3 | HR uploaded a PDF and saved a link; both show after reload. College Admin sees no editors; another college's student is 404 | pass |
| AC-2.1 | Shortlisted student listed, started and submitted round 2. Not shortlisted and undecided: not listed, page 404, start 409. College-assigned test refused for round 2; assigning the round 2 test to a college refused | pass |
| AC-2.2 | Same test in A and B: decisions independent; second start 409 "already taken" | pass |
| AC-2.3 | Trail shows score and decision per round for each drive | pass |
| AC-2.4 | Signed-out link lists exactly the 3 shortlisted (name, college, roll no); noindex. Last round's link lists the 1 selected | pass |
| AC-3.1 | Single and bulk Pass / Fail with a note; pass becomes Selected | pass |
| AC-4.1 | Order Selected, round 3, 2, 1, then not shortlisted; college filter and CSV match | pass |
| AC-4.2 | Cleared counts match the round pages (A: 3 / 2 / 1) | pass |
| §8 | Shortlisting someone with no finished attempt refused; changing round 1 after a round 2 decision refused | pass |

Not walked: branch and batch filters, column sorting, "Result changed after decision" (unit tests only).
Interview notes (owner, 2026-12-23: "Hide the notes"): `noteFor` in tests/unit/drive-extras.test.ts. Browser: a College Admin gets no Note column and no note text in the round page source, the CSV or the student page; HR still sees it on the round page and in the CSV.
