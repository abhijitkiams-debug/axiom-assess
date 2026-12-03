# TASKS — People (phase 2)

Each task is independently verifiable. Tick a task only after its check has passed. Details per task: [PLAN.md](PLAN.md).

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Schema, roles, pure access rules, 404 on wrong role | `access.test.ts`; container starts on existing data; College Admin → `/console/settings` 404 | [x] |
| 2 | HR runs the phase 1 hiring work | `SUPER_ONLY_PAGES` test; HR opens hiring pages, 404 on settings/colleges/admins | [x] |
| 3 | Users page (staff management) | `staffChangeAllowed` tests; create HR/Interviewer/Viewer; deactivated user can't sign in (AC-001) | [x] |
| 4 | Assessment teams + read-only team view | typecheck/build; AC-003, AC-004 in browser | [x] |
| 5 | Candidate profile (manual fields) | `profile.test.ts`; save + reload in browser (AC-006 manual part) | [x] |
| 6 | Resume upload, storage, download | `resume.test.ts`; AC-007, AC-008 | [x] |
| 7 | AI profile suggestions | `suggest-profile.test.ts`; AI-off note (AC-006); AC-005 if a key is set | [x] |
| 8 | Console candidate page | build; HR / team / College Admin views as specified | [x] |
| 9 | Comments | `comments.test.ts`, export header test; AC-009 | [x] |
| 10 | Seed, docs, full verification, reviews | test/typecheck/lint/build green; fresh docker journeys; AC-001…011 in TESTS.md; REVIEW.md, SECURITY_REVIEW.md (AC-002, AC-010, AC-011) | [x] |
