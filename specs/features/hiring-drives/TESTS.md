# TESTS (Part 1: roles and resumes)

| AC | Test | Result (2026-12-10) |
|---|---|---|
| AC-1.1 | tests/unit/job-roles.test.ts (parseRoleCell, parseResumeUrl, roleNameError) | pass |
| AC-1.1 | tests/unit/student-roles.test.ts (upload roles + link; College Admin ignores) | pass |
| AC-1.2 | tests/unit/groups.test.ts, tests/unit/candidate-filter.test.ts (role filter; scope wins) | pass |
| AC-1.3 | tests/unit/resume.test.ts still green after extracting readResumeUpload | pass |
| AC-1.1 | tests/unit/sheets.test.ts (Role / Resume_Link header aliases; review fix) | pass |
| AC-X | full suite 300/300, tsc, lint, `npm run build` | pass |
| AC-1.1–1.3 | Local browser check (copycheck stack) | **not run**: Docker on the Mac is unresponsive |
